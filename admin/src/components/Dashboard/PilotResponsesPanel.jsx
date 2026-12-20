import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, RefreshCw, Search, Send, X } from "lucide-react";
import * as XLSX from "xlsx";
import { useApi } from "../../services/api/api.js";

/* =========================================================
   PILOT RESPONSES (admin only)
   Every child who filled the registration form (the page /register-interest on the Speed Math website) is listed here.
   1. Tick the children, press "Send test link to selected".
   2. Choose the test and how long the link works, read / edit the e-mail if you want, press Send.
   3. Each parent gets the child's PERSONAL test link by e-mail. The table then shows
      who sent it, when, and which test.
   ========================================================= */

const MAX_PEOPLE = 50;
const MAX_INVITES = 100;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SAVED_KEY = "pilotSendMail";
const INVITE_KEY = "registrationInviteMail";

const inputCls = "w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500";
const labelCls = "block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1.5";

const fmtDate = (d) => {
  const x = new Date(d);
  return Number.isNaN(x.getTime())
    ? ""
    : x.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
};

const fmtIST = (d) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(d))
    .replace(/\bam\b/i, "AM")
    .replace(/\bpm\b/i, "PM") + " IST";

// Same swap the server does for an open access link
const TIMED_LINE = "This link is valid for {validity}. It was sent on {sent_at} and expires on {expires_at}. If you open it after that, the test will not start.";
const OPEN_LINE = "This link has no expiry. It was sent on {sent_at} and you can open it whenever you are ready.";

// What the parent will see: the words {name} {link} ... are replaced
const fillText = (tpl, { name, hours, quizUrl }) => {
  const sent = new Date();
  const exp = new Date(sent.getTime() + hours * 3600000);
  const open = !hours; // 0 = open access, no expiry
  if (open) tpl = String(tpl).split(TIMED_LINE).join(OPEN_LINE);
  return String(tpl)
    .split("{name}").join(name || "Candidate")
    .split("{link}").join(`${quizUrl}/?t=k7Q2x9mPaR4tY8wZ…`)
    .split("{validity}").join(open ? "no expiry" : hours === 1 ? "1 hour" : `${hours} hours`)
    .split("{sent_at}").join(fmtIST(sent))
    .split("{expires_at}").join(open ? "never" : fmtIST(exp));
};

const PilotResponsesPanel = () => {
  const { request } = useApi();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState(null); // { type: "ok" | "err" | "warn", text }

  const [gradeFilter, setGradeFilter] = useState("all");
  const [sentFilter, setSentFilter] = useState("all"); // all | notsent | sent
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState(() => new Set());

  // The "Send registration invite" popup (the announcement e-mail with the form link)
  const [showInv, setShowInv] = useState(false);
  const [invText, setInvText] = useState("");
  const [invAgain, setInvAgain] = useState(false);
  const [invTpl, setInvTpl] = useState(null);
  const [invSubject, setInvSubject] = useState("");
  const [invBody, setInvBody] = useState("");
  const [invShowMail, setInvShowMail] = useState(false);
  const [invSending, setInvSending] = useState(false);
  const [invList, setInvList] = useState([]);
  const invBodyRef = useRef(null);

  // The "Send test link" popup
  const [showSend, setShowSend] = useState(false);
  const [hours, setHours] = useState(24);
  const [classGroup, setClassGroup] = useState("");
  const [testNames, setTestNames] = useState([]);
  const [sending, setSending] = useState(false);
  const [tpl, setTpl] = useState(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [showMail, setShowMail] = useState(false);
  const bodyRef = useRef(null);

  const load = async () => {
    try {
      setLoading(true);
      setError("");
      setData(await request("/pilot/admin/list"));
      try {
        const r = await request("/pilot/admin/invites");
        setInvList(Array.isArray(r?.invites) ? r.invites : []);
      } catch {
        /* ignore */
      }
    } catch (e) {
      setError(e?.message || "Could not load the registrations");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // Tests uploaded in Quiz Creation
    request("/admin/quizzes")
      .then((list) => {
        const names = (Array.isArray(list) ? list : []).map((q) => String(q.grade || "").trim()).filter(Boolean);
        setTestNames(names);
        setClassGroup((cur) => cur || names[0] || "");
      })
      .catch(() => setTestNames([]));
    // Standard e-mail text (and the admin's own wording from last time, kept in this browser)
    request("/test-invites/admin/mail-template")
      .then((t) => {
        setTpl(t);
        let saved = null;
        try {
          saved = JSON.parse(localStorage.getItem(SAVED_KEY));
        } catch {
          /* ignore */
        }
        setSubject(saved?.subject || t.subject);
        setBody(saved?.body || t.body);
      })
      .catch(() => {});
    // Announcement e-mail (and the admin's own wording from last time, kept in this browser)
    request("/pilot/admin/invite-template")
      .then((t) => {
        setInvTpl(t);
        let saved = null;
        try {
          saved = JSON.parse(localStorage.getItem(INVITE_KEY));
        } catch {
          /* ignore */
        }
        setInvSubject(saved?.subject || t.subject);
        setInvBody(saved?.body || t.body);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const all = data?.responses || [];

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((r) => {
      if (gradeFilter !== "all" && String(r.grade) !== gradeFilter) return false;
      if (sentFilter === "sent" && r.sends.length === 0) return false;
      if (sentFilter === "notsent" && r.sends.length > 0) return false;
      if (q && !`${r.childName} ${r.parentMobile} ${r.parentEmail}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [all, gradeFilter, sentFilter, search]);

  const pickedRows = useMemo(() => all.filter((r) => picked.has(r.id)), [all, picked]);
  const allShownPicked = shown.length > 0 && shown.every((r) => picked.has(r.id));

  const toggleOne = (id) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleAllShown = () =>
    setPicked((s) => {
      const n = new Set(s);
      if (allShownPicked) shown.forEach((r) => n.delete(r.id));
      else shown.forEach((r) => n.add(r.id));
      return n;
    });

  /* ---------- e-mail wording ---------- */
  const changed = tpl && (subject !== tpl.subject || body !== tpl.body);
  const hasLink = body.includes("{link}");
  const saveMail = (s, b) => {
    try {
      if (tpl && s === tpl.subject && b === tpl.body) localStorage.removeItem(SAVED_KEY);
      else localStorage.setItem(SAVED_KEY, JSON.stringify({ subject: s, body: b }));
    } catch {
      /* ignore */
    }
  };
  const editSubject = (v) => {
    setSubject(v);
    saveMail(v, body);
  };
  const editBody = (v) => {
    setBody(v);
    saveMail(subject, v);
  };
  const resetMail = () => {
    if (!tpl) return;
    setSubject(tpl.subject);
    setBody(tpl.body);
    saveMail(tpl.subject, tpl.body);
  };
  const addWord = (w) => {
    const el = bodyRef.current;
    const at = el ? el.selectionStart : body.length;
    editBody(body.slice(0, at) + w + body.slice(at));
  };

  const alreadySent = pickedRows.filter((r) => r.sends.length > 0).length;
  const tooManyPicked = pickedRows.length > MAX_PEOPLE;
  const canSend = pickedRows.length > 0 && !tooManyPicked && !!classGroup && hasLink && !!tpl && !sending;

  const send = async () => {
    if (!canSend) return;
    try {
      setSending(true);
      setMsg(null);
      const r = await request("/pilot/admin/send", "POST", {
        ids: pickedRows.map((x) => x.id),
        hours: Number(hours),
        classGroup,
        subject,
        body,
      });
      if (r.failed) {
        const f = r.invites.find((i) => i.mailStatus === "failed");
        setMsg({ type: "warn", text: `${r.sent} sent, ${r.failed} could not be e-mailed (${f?.mailError || "mail service error"}). Tick those children again and press Send.` });
      } else if (r.local) {
        setMsg({ type: "warn", text: `${r.sent} link(s) created, but NO real e-mail was sent because the mail service is not set on this server (the mails were printed in the server window).` });
      } else {
        setMsg({ type: "ok", text: Number(hours) === 0 ? `${r.sent} test link(s) sent. They have no expiry until you disable them in Send Test.` : `${r.sent} test link(s) sent. Each is valid for ${hours} hours.` });
        setPicked(new Set());
      }
      setShowSend(false);
      await load();
    } catch (e) {
      setMsg({ type: "err", text: e?.message || "Could not send the test links" });
    } finally {
      setSending(false);
    }
  };

  /* ---------- registration invite (announcement e-mail) ---------- */
  const parsedInv = useMemo(() => {
    const found = invText.toLowerCase().match(/[^\s,;<>"']+@[^\s,;<>"']+\.[^\s,;<>"']+/g) || [];
    const uniq = [...new Set(found.map((x) => x.replace(/[.)\]]+$/, "")))];
    return { ok: uniq.filter((e) => EMAIL_RE.test(e)), bad: uniq.filter((e) => !EMAIL_RE.test(e)) };
  }, [invText]);

  const invChanged = invTpl && (invSubject !== invTpl.subject || invBody !== invTpl.body);
  const invHasLink = invBody.includes("{link}");
  const saveInv = (sub, b) => {
    try {
      if (invTpl && sub === invTpl.subject && b === invTpl.body) localStorage.removeItem(INVITE_KEY);
      else localStorage.setItem(INVITE_KEY, JSON.stringify({ subject: sub, body: b }));
    } catch {
      /* ignore */
    }
  };
  const editInvSubject = (v) => {
    setInvSubject(v);
    saveInv(v, invBody);
  };
  const editInvBody = (v) => {
    setInvBody(v);
    saveInv(invSubject, v);
  };
  const resetInv = () => {
    if (!invTpl) return;
    setInvSubject(invTpl.subject);
    setInvBody(invTpl.body);
    saveInv(invTpl.subject, invTpl.body);
  };
  const addInvWord = (w) => {
    const el = invBodyRef.current;
    const at = el ? el.selectionStart : invBody.length;
    editInvBody(invBody.slice(0, at) + w + invBody.slice(at));
  };
  const invFill = (t) => String(t).split("{link}").join(invTpl?.link || "");
  const canSendInv = parsedInv.ok.length > 0 && parsedInv.ok.length <= MAX_INVITES && invHasLink && !!invTpl && !invSending;

  const sendInvites = async () => {
    if (!canSendInv) return;
    try {
      setInvSending(true);
      setMsg(null);
      const r = await request("/pilot/admin/invite-send", "POST", { emails: parsedInv.ok, subject: invSubject, body: invBody, again: invAgain });
      const skipNote = r.skipped ? ` ${r.skipped} already had this mail, so they were skipped.` : "";
      if (r.failed) {
        setMsg({ type: "warn", text: `${r.sent} sent, ${r.failed} could not be e-mailed (${r.firstError || "mail service error"}).${skipNote}` });
      } else if (r.local) {
        setMsg({ type: "warn", text: `${r.sent} mail(s) prepared, but NO real e-mail was sent because the mail service is not set on this server (they were printed in the server window).${skipNote}` });
      } else if (!r.sent && r.skipped) {
        setMsg({ type: "warn", text: `Nothing was sent. All ${r.skipped} e-mail(s) already got this mail. Tick "Send again" if you want to send it once more.` });
      } else {
        setMsg({ type: "ok", text: `${r.sent} registration invite(s) sent.${skipNote}` });
        setInvText("");
      }
      setShowInv(false);
      await load();
    } catch (e) {
      setMsg({ type: "err", text: e?.message || "Could not send the registration invites" });
    } finally {
      setInvSending(false);
    }
  };

  /* ---------- Excel ---------- */
  const downloadExcel = () => {
    const rows = shown.map((r, n) => {
      const last = r.sends[0];
      return {
        "#": n + 1,
        "Child's name": r.childName,
        "Parent's mobile": r.parentMobile,
        "Parent's e-mail": r.parentEmail,
        Grade: `Grade ${r.grade}`,
        "Filled on": fmtDate(r.filledAt),
        "Test link": last ? "Sent" : "Not sent yet",
        "Times sent": r.sends.length,
        "Last sent by": last ? last.sentByName || last.sentByEmail || "—" : "—",
        "Last sent by (e-mail)": last ? last.sentByEmail || "—" : "—",
        "Last sent on": last ? fmtDate(last.sentAt) : "—",
        "Test sent": last ? last.testName || "—" : "—",
      };
    });
    if (!rows.length) {
      setMsg({ type: "warn", text: "There is nothing to download with the filters you have chosen." });
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [5, 24, 16, 32, 10, 24, 14, 11, 22, 32, 24, 28].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Registrations");
    XLSX.writeFile(wb, `SPEED_MATH_REGISTRATIONS_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const msgCls = { ok: "bg-green-50 text-green-700", warn: "bg-yellow-50 text-yellow-800", err: "bg-red-50 text-red-600" };
  const firstPicked = pickedRows[0];
  const grades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const sentCount = all.filter((r) => r.sends.length > 0).length;

  return (
    <div className="mt-6 bg-white rounded-2xl shadow-xl overflow-hidden">
      <div className="p-5 border-b border-gray-100">
        <h2 className="text-xl font-bold text-gray-800">Registrations</h2>
        <p className="text-sm text-gray-500 mt-1">
          Children who filled the registration form. Tick the children and press the green button to e-mail each parent the child's personal test link.
        </p>
      </div>

      <div className="p-5 space-y-4">
        {/* FILTERS */}
        <div className="flex flex-wrap items-center gap-2">
          <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} className="rounded-xl border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500" aria-label="Grade">
            <option value="all">All grades</option>
            {grades.map((g) => (
              <option key={g} value={String(g)}>Grade {g}</option>
            ))}
          </select>
          <select value={sentFilter} onChange={(e) => setSentFilter(e.target.value)} className="rounded-xl border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500" aria-label="Test link status">
            <option value="all">All</option>
            <option value="notsent">Link not sent yet</option>
            <option value="sent">Link sent</option>
          </select>
          <div className="relative min-w-[220px] flex-1 sm:flex-none">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, mobile or e-mail" className="w-full rounded-xl border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500" />
          </div>
          <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button type="button" onClick={downloadExcel} disabled={!all.length} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            <Download size={15} /> Download Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setMsg(null);
              setShowInv(true);
            }}
            className="ml-auto inline-flex items-center gap-2 rounded-lg border-2 border-[#e5672b] px-3 py-2 text-sm font-semibold text-[#e5672b] hover:bg-orange-50"
          >
            <Send size={15} /> Send registration invite
          </button>
          <button
            type="button"
            onClick={() => {
              setMsg(null);
              setShowSend(true);
            }}
            disabled={pickedRows.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            <Send size={15} /> Send test link to selected ({pickedRows.length})
          </button>
        </div>

        {msg ? <p className={`rounded-lg px-4 py-2.5 text-sm ${msgCls[msg.type]}`}>{msg.text}</p> : null}
        {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}
        {!data && loading ? <p className="text-sm text-gray-500">Loading…</p> : null}
        {data ? (
          <p className="text-xs text-gray-500">
            {all.length} response(s) · {sentCount} link sent · {all.length - sentCount} not sent yet
            {shown.length !== all.length ? ` · showing ${shown.length}` : ""}
          </p>
        ) : null}
        {data && all.length === 0 ? <p className="text-sm text-gray-500">No one has registered yet.</p> : null}

        {/* TABLE */}
        {shown.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">
                    <input type="checkbox" checked={allShownPicked} onChange={toggleAllShown} aria-label="Select all shown" className="h-4 w-4 accent-[#e5672b]" />
                  </th>
                  <th className="px-4 py-3">Child's name</th>
                  <th className="px-4 py-3">Parent's mobile</th>
                  <th className="px-4 py-3">Parent's e-mail</th>
                  <th className="px-4 py-3">Grade</th>
                  <th className="px-4 py-3">Filled on</th>
                  <th className="px-4 py-3">Test link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shown.map((r) => {
                  const last = r.sends[0];
                  const by = last ? last.sentByName || last.sentByEmail || "an admin" : "";
                  return (
                    <tr key={r.id} className={`align-top ${picked.has(r.id) ? "bg-orange-50/50" : ""}`}>
                      <td className="px-4 py-3">
                        <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggleOne(r.id)} aria-label={`Select ${r.childName}`} className="h-4 w-4 accent-[#e5672b]" />
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-800">{r.childName}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">+91 {r.parentMobile}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {r.parentEmail}
                        {r.sameEmailCount > 1 ? (
                          <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800" title="More than one response has this parent e-mail (brother / sister, or the form was filled twice)">
                            same e-mail ×{r.sameEmailCount}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">Grade {r.grade}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">{fmtDate(r.filledAt)}</td>
                      <td className="px-4 py-3">
                        {last ? (
                          <>
                            <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${last.mailStatus === "failed" ? "bg-red-100 text-red-700" : "bg-green-100 text-green-800"}`}>
                              {last.mailStatus === "failed" ? "E-mail failed" : "✓ Sent"}
                            </span>
                            <p className="mt-1 text-xs text-gray-600">
                              by <b className="font-semibold text-gray-800">{by}</b>
                            </p>
                            <p className="text-xs text-gray-500">{fmtDate(last.sentAt)}</p>
                            {last.testName ? <p className="text-xs text-gray-500">{last.testName}</p> : null}
                            {last.mailStatus === "failed" ? <p className="text-xs text-red-600">{last.mailError || "mail service error"}</p> : null}
                            {last.mailStatus === "local" ? <p className="text-xs text-yellow-700">No real e-mail (mail service not set)</p> : null}
                            {r.sends.length > 1 ? <p className="text-xs text-gray-400">sent {r.sends.length} times</p> : null}
                          </>
                        ) : (
                          <span className="inline-block whitespace-nowrap rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-600">Not sent yet</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : data && all.length > 0 ? (
          <p className="text-sm text-gray-500">No response matches these filters.</p>
        ) : null}
      </div>

      {/* INVITES SENT */}
      {invList.length > 0 ? (
        <div className="border-t border-gray-100 p-5">
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-gray-700">Registration invites sent ({invList.length})</summary>
            <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-gray-200">
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">E-mail</th>
                    <th className="px-4 py-3">Sent by</th>
                    <th className="px-4 py-3">Sent on</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invList.slice(0, 300).map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-2.5 text-gray-700">{i.email}</td>
                      <td className="px-4 py-2.5 text-gray-600">{i.sentByName || i.sentByEmail || "an admin"}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-gray-600">{fmtDate(i.sentAt)}</td>
                      <td className="px-4 py-2.5">
                        {i.mailStatus === "failed" ? (
                          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700" title={i.mailError}>E-mail failed</span>
                        ) : i.mailStatus === "local" ? (
                          <span className="rounded-full bg-yellow-100 px-2.5 py-0.5 text-xs font-semibold text-yellow-800">Not really sent</span>
                        ) : (
                          <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">✓ Sent</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      ) : null}

      {/* REGISTRATION INVITE POPUP */}
      {showInv ? (
        <div className="fixed inset-0 z-[10060] flex items-start justify-center overflow-y-auto p-4">
          <div className="fixed inset-0 bg-black/60" onClick={() => !invSending && setShowInv(false)} />
          <div className="relative my-6 w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 p-5">
              <div>
                <h3 className="text-lg font-bold text-gray-800">Send registration invite</h3>
                <p className="mt-0.5 text-sm text-gray-500">Every e-mail you add gets the announcement with the registration link.</p>
              </div>
              <button type="button" onClick={() => !invSending && setShowInv(false)} aria-label="Close" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label htmlFor="invEmails" className={labelCls}>E-mail ids (paste many, one per line or separated by commas)</label>
                <textarea id="invEmails" value={invText} onChange={(e) => setInvText(e.target.value)} rows={6} placeholder={"ankit@gmail.com\nrhythm@gmail.com"} className={inputCls} />
                <p className="mt-1.5 text-xs text-gray-500">
                  <b className="text-gray-700">{parsedInv.ok.length}</b> valid e-mail(s) found
                  {parsedInv.bad.length ? <span className="text-red-600"> · {parsedInv.bad.length} not valid: {parsedInv.bad.slice(0, 3).join(", ")}</span> : null}
                  {" "}· up to {MAX_INVITES} at one time
                </p>
                {parsedInv.ok.length > MAX_INVITES ? <p className="mt-1 text-xs font-semibold text-red-600">Please send {MAX_INVITES} at most at one time.</p> : null}
              </div>

              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={invAgain} onChange={(e) => setInvAgain(e.target.checked)} className="h-4 w-4 accent-[#e5672b]" />
                Send again even to those who already got this mail
              </label>

              <p className="text-xs text-gray-500">
                Sent from: <b className="text-gray-700">speedmathteam@gmail.com</b>. The record will show your name as the sender.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => setInvShowMail((v) => !v)} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                  {invShowMail ? "Hide the e-mail" : "See / edit the e-mail"}
                </button>
                {invChanged ? <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">Your own wording is used</span> : null}
              </div>

              {invShowMail && invTpl ? (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-gray-700">Write the e-mail</h4>
                    <div>
                      <label htmlFor="invSubject" className={labelCls}>Subject</label>
                      <input id="invSubject" value={invSubject} onChange={(e) => editInvSubject(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label htmlFor="invBody" className={labelCls}>Message</label>
                      <textarea id="invBody" ref={invBodyRef} value={invBody} onChange={(e) => editInvBody(e.target.value)} rows={18} className={`${inputCls} font-mono text-[13px] leading-relaxed`} />
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs text-gray-500">Tap the word to put the registration link in the message:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {invTpl.words.map((w) => (
                          <button key={w} type="button" onClick={() => addInvWord(w)} className="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-200">
                            {w}
                          </button>
                        ))}
                      </div>
                      {!invHasLink ? <p className="mt-2 text-xs font-semibold text-red-600">The message must contain {"{link}"}, otherwise nobody gets the registration link.</p> : null}
                    </div>
                    <button type="button" onClick={resetInv} disabled={!invChanged} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                      Back to the standard text
                    </button>
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-gray-700">How it looks</h4>
                    <div className="overflow-hidden rounded-xl border border-gray-200">
                      <div className="space-y-0.5 bg-gray-50 px-4 py-3 text-sm">
                        <p><span className="text-gray-500">To:</span> <b>{parsedInv.ok[0] || "student@example.com"}</b></p>
                        <p><span className="text-gray-500">Subject:</span> {invFill(invSubject)}</p>
                      </div>
                      <pre className="max-h-[460px] overflow-y-auto whitespace-pre-wrap break-words px-4 py-4 font-sans text-sm leading-relaxed text-gray-800">{invFill(invBody)}</pre>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-100 p-5">
              <button type="button" onClick={() => setShowInv(false)} disabled={invSending} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                Cancel
              </button>
              <button type="button" onClick={sendInvites} disabled={!canSendInv} className="inline-flex items-center gap-2 rounded-lg bg-[#e5672b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#cf5a22] disabled:opacity-50">
                <Send size={16} />
                {invSending ? "Sending…" : `Send to ${parsedInv.ok.length}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* SEND POPUP */}
      {showSend ? (
        <div className="fixed inset-0 z-[10060] flex items-start justify-center overflow-y-auto p-4">
          <div className="fixed inset-0 bg-black/60" onClick={() => !sending && setShowSend(false)} />
          <div className="relative my-6 w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 p-5">
              <div>
                <h3 className="text-lg font-bold text-gray-800">Send test link</h3>
                <p className="mt-0.5 text-sm text-gray-500">Each parent gets their child's own personal link by e-mail.</p>
              </div>
              <button type="button" onClick={() => !sending && setShowSend(false)} aria-label="Close" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <p className={labelCls}>To ({pickedRows.length})</p>
                <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-gray-200 bg-gray-50 p-2">
                  {pickedRows.map((r) => (
                    <span key={r.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-white px-3 py-1 text-xs text-gray-700 shadow-sm">
                      <b className="font-semibold text-gray-800">{r.childName}</b>
                      <span className="truncate text-gray-500">{r.parentEmail}</span>
                    </span>
                  ))}
                </div>
                {tooManyPicked ? <p className="mt-1.5 text-xs font-semibold text-red-600">Send to {MAX_PEOPLE} children at most at one time. Please untick some.</p> : null}
                {alreadySent > 0 ? <p className="mt-1.5 text-xs text-amber-700">{alreadySent} of these already got a link. They will get a new link again.</p> : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="pilotTest" className={labelCls}>Test</label>
                  <select id="pilotTest" value={classGroup} onChange={(e) => setClassGroup(e.target.value)} className={inputCls}>
                    {testNames.length === 0 ? <option value="">No test uploaded yet</option> : null}
                    {testNames.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pilotHours" className={labelCls}>Link valid for</label>
                  <select id="pilotHours" value={hours} onChange={(e) => setHours(Number(e.target.value))} className={inputCls}>
                    <option value={12}>12 hours</option>
                    <option value={24}>24 hours</option>
                    <option value={48}>48 hours</option>
                    <option value={0}>Open access (no expiry)</option>
                  </select>
                </div>
              </div>

              <p className="text-xs text-gray-500">
                Sent from: <b className="text-gray-700">speedmathteam@gmail.com</b>. The record will show your name as the sender.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => setShowMail((v) => !v)} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                  {showMail ? "Hide the e-mail" : "See / edit the e-mail"}
                </button>
                {changed ? <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">Your own wording is used</span> : null}
              </div>

              {showMail && tpl ? (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-gray-700">Write the e-mail</h4>
                    <div>
                      <label htmlFor="pilotSubject" className={labelCls}>Subject</label>
                      <input id="pilotSubject" value={subject} onChange={(e) => editSubject(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label htmlFor="pilotBody" className={labelCls}>Message</label>
                      <textarea id="pilotBody" ref={bodyRef} value={body} onChange={(e) => editBody(e.target.value)} rows={16} className={`${inputCls} font-mono text-[13px] leading-relaxed`} />
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs text-gray-500">Tap a word to put it in the message. It is replaced for every child ({"{name}"} is the child's name):</p>
                      <div className="flex flex-wrap gap-1.5">
                        {tpl.words.map((w) => (
                          <button key={w} type="button" onClick={() => addWord(w)} className="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-200">
                            {w}
                          </button>
                        ))}
                      </div>
                      {!hasLink ? <p className="mt-2 text-xs font-semibold text-red-600">The message must contain {"{link}"}, otherwise the parent gets no test link.</p> : null}
                    </div>
                    <button type="button" onClick={resetMail} disabled={!changed} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                      Back to the standard text
                    </button>
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-gray-700">How it looks to {firstPicked ? `${firstPicked.childName}'s parent` : "the parent"}</h4>
                    <div className="overflow-hidden rounded-xl border border-gray-200">
                      <div className="space-y-0.5 bg-gray-50 px-4 py-3 text-sm">
                        <p><span className="text-gray-500">To:</span> <b>{firstPicked?.parentEmail || "parent@example.com"}</b></p>
                        <p><span className="text-gray-500">Subject:</span> {fillText(subject, { name: firstPicked?.childName, hours, quizUrl: tpl.quizUrl })}</p>
                      </div>
                      <pre className="max-h-[400px] overflow-y-auto whitespace-pre-wrap break-words px-4 py-4 font-sans text-sm leading-relaxed text-gray-800">
                        {fillText(body, { name: firstPicked?.childName, hours, quizUrl: tpl.quizUrl })}
                      </pre>
                    </div>
                    <p className="text-xs text-gray-500">The link above is a sample. Every child gets their own.</p>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-100 p-5">
              <button type="button" onClick={() => setShowSend(false)} disabled={sending} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                Cancel
              </button>
              <button type="button" onClick={send} disabled={!canSend} className="inline-flex items-center gap-2 rounded-lg bg-[#e5672b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#cf5a22] disabled:opacity-50">
                <Send size={16} />
                {sending ? "Sending…" : `Send to ${pickedRows.length}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default PilotResponsesPanel;