import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, RefreshCw, Send, X } from "lucide-react";
import { useApi } from "../../services/api/api.js";

/* =========================================================
   SEND TEST (admin only)
   1. Fill in name + e-mail (add more people with "Add person", or paste a list from Excel).
   2. "See / edit the e-mail" shows the mail exactly as the candidate gets it, and lets you rewrite it.
   3. "Attach test & send": each person gets a PERSONAL link that works for the hours chosen,
      or "Open access (no expiry)" which works until the admin presses Disable.
   ========================================================= */

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_PEOPLE = 50;
const SAVED_KEY = "sendTestMail";
const BLANK = { name: "", email: "" };

// Common spelling mistakes in the part after the @ (we offer the correct one)
const TYPO_DOMAINS = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.cm": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "hotmial.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outlook.con": "outlook.com",
};
const firstLetter = (s) => (String(s || "?").trim().charAt(0) || "?").toUpperCase();
// A steady colour for each e-mail, so the same person always gets the same circle
const circleColor = (s) => {
  let h = 0;
  for (const ch of String(s || "")) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 40%)`;
};

const fmtDate = (d) => {
  const x = new Date(d);
  return Number.isNaN(x.getTime())
    ? ""
    : x.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
};

const fmtIST = (d) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(d))
    .replace(/\bam\b/i, "AM")
    .replace(/\bpm\b/i, "PM") + " IST";

const fmtLeft = (ms) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m left` : `${m}m left`;
};

const fmtTime = (sec) => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};

// "Ankit, ankit@gmail.com" / "ankit@gmail.com Ankit" / tab or ; separated -> { name, email }
const parseLines = (text) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/[,;\t]+/).map((p) => p.trim()).filter(Boolean);
      let email = parts.find((p) => p.includes("@")) || "";
      let name = parts.filter((p) => p !== email).join(" ");
      if (!email) {
        const m = line.match(/\S+@\S+/);
        if (m) {
          email = m[0];
          name = line.replace(m[0], "").replace(/[,;]/g, " ").trim();
        }
      }
      return { name: name.trim(), email: email.trim().toLowerCase() };
    });

// Same swap the server does for an open access link
const TIMED_LINE = "This link is valid for {validity}. It was sent on {sent_at} and expires on {expires_at}. If you open it after that, the test will not start.";
const OPEN_LINE = "This link has no expiry. It was sent on {sent_at} and you can open it whenever you are ready.";

// What the candidate will see: the words {name} {link} ... are replaced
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

const STATUS = {
  active: { label: "Active", cls: "bg-green-100 text-green-800" },
  completed: { label: "Completed", cls: "bg-blue-100 text-blue-800" },
  late: { label: "Opened after expiry", cls: "bg-orange-100 text-orange-800" },
  expired: { label: "Expired, never opened", cls: "bg-red-100 text-red-700" },
  open: { label: "Open access", cls: "bg-indigo-100 text-indigo-800" },
  disabled: { label: "Disabled by admin", cls: "bg-gray-200 text-gray-700" },
};

const inputCls = "w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500";
const labelCls = "block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1.5";

const SendTestPanel = () => {
  const { request } = useApi();

  const [people, setPeople] = useState([{ ...BLANK }]);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [hours, setHours] = useState(24);
  // The test the link is for: the tests uploaded in Quiz Creation (name = class name)
  const [classGroup, setClassGroup] = useState("");
  const [testNames, setTestNames] = useState([]);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState(null); // { type: "ok" | "err" | "warn", text }

  // The e-mail text
  const [tpl, setTpl] = useState(null); // standard text from the server { subject, body, words, quizUrl }
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [showMail, setShowMail] = useState(false);
  const bodyRef = useRef(null);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  // E-mail suggestions: which row has the list open, and which suggestion is highlighted
  const [sugFor, setSugFor] = useState(null);
  const [sugIdx, setSugIdx] = useState(0);

  const filled = useMemo(() => people.filter((p) => p.name.trim() || p.email.trim()), [people]);
  const badRows = filled.filter((p) => p.name.trim().length < 2 || !EMAIL_RE.test(p.email.trim()));
  const hasLink = body.includes("{link}");
  const canSend = filled.length > 0 && filled.length <= MAX_PEOPLE && badRows.length === 0 && hasLink && !sending && !!tpl && !!classGroup;

  // People we already sent a test to (for the e-mail suggestions)
  const known = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const i of data?.invites || []) {
      const name = String(i.name || "").trim();
      const email = String(i.email || "").trim();
      if (!email) continue;
      const key = `${name.toLowerCase()}|${email.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name, email });
    }
    return out;
  }, [data]);

  const suggestionsFor = (i) => {
    const p = people[i];
    const q = String(p?.email || "").trim().toLowerCase();
    if (!q) return [];
    const myName = String(p?.name || "").trim().toLowerCase();
    return known
      .filter(
        (k) =>
          (k.email.toLowerCase().includes(q) || k.name.toLowerCase().includes(q)) &&
          !(k.email.toLowerCase() === q && k.name.toLowerCase() === myName)
      )
      .slice(0, 5);
  };

  const pickSuggestion = (i, k) => {
    setPeople((ps) => ps.map((p, j) => (j === i ? { name: k.name, email: k.email } : p)));
    setSugFor(null);
  };

  // Tests that are uploaded in the admin panel (Quiz Creation)
  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const list = await request("/admin/quizzes");
        const names = (Array.isArray(list) ? list : [])
          .map((q) => String(q.grade || "").trim())
          .filter(Boolean);
        if (stop) return;
        setTestNames(names);
        setClassGroup((cur) => cur || names[0] || "");
      } catch {
        if (!stop) setTestNames([]);
      }
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = async () => {
    try {
      setLoading(true);
      setError("");
      setData(await request("/test-invites/admin/list"));
    } catch (e) {
      setError(e?.message || "Could not load the sent tests");
    } finally {
      setLoading(false);
    }
  };

  // Standard e-mail text (and the admin's own wording from last time, kept in this browser)
  useEffect(() => {
    load();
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
      .catch((e) => setError(e?.message || "Could not load the e-mail text"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changed = tpl && (subject !== tpl.subject || body !== tpl.body);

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

  const setPerson = (i, k, v) => setPeople((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const addPerson = () => setPeople((ps) => (ps.length >= MAX_PEOPLE ? ps : [...ps, { ...BLANK }]));
  const removePerson = (i) => setPeople((ps) => (ps.length === 1 ? [{ ...BLANK }] : ps.filter((_, j) => j !== i)));
  const addPasted = () => {
    const rows = parseLines(pasteText).slice(0, MAX_PEOPLE);
    if (!rows.length) return;
    setPeople((ps) => [...ps.filter((p) => p.name.trim() || p.email.trim()), ...rows].slice(0, MAX_PEOPLE));
    setPasteText("");
    setShowPaste(false);
  };

  const send = async () => {
    if (!canSend) return;
    try {
      setSending(true);
      setMsg(null);
      const r = await request("/test-invites/admin/send", "POST", {
        people: filled.map((x) => ({ name: x.name.trim(), email: x.email.trim().toLowerCase() })),
        hours: Number(hours),
        classGroup,
        subject,
        body,
      });
      if (r.failed) {
        const first = r.invites.find((i) => i.mailStatus === "failed");
        setMsg({ type: "warn", text: `${r.sent} sent, ${r.failed} could not be e-mailed (${first?.mailError || "mail service error"}). Use "Send again" on those rows.` });
      } else if (r.local) {
        setMsg({ type: "warn", text: `${r.sent} link(s) created, but NO real e-mail was sent because the mail service is not set on this server (the mails were printed in the server window).` });
      } else {
        setMsg({ type: "ok", text: Number(hours) === 0 ? `${r.sent} test link(s) sent. They have no expiry until you disable them.` : `${r.sent} test link(s) sent. Each is valid for ${hours} hours.` });
        setPeople([{ ...BLANK }]);
      }
      await load();
    } catch (e) {
      setMsg({ type: "err", text: e?.message || "Could not send the test links" });
    } finally {
      setSending(false);
    }
  };

  const again = async (id) => {
    try {
      setBusyId(id);
      setMsg(null);
      const r = await request(`/test-invites/admin/${id}/resend`, "POST");
      setMsg(
        r.invite?.mailStatus === "failed"
          ? { type: "warn", text: `New link made, but the e-mail failed (${r.invite.mailError || "mail service error"}).` }
          : { type: "ok", text: "A new link was sent. The old link is closed." }
      );
      await load();
    } catch (e) {
      setMsg({ type: "err", text: e?.message || "Could not send again" });
    } finally {
      setBusyId(null);
    }
  };

  const toggle = async (i) => {
    try {
      setBusyId(i.id);
      setMsg(null);
      await request(`/test-invites/admin/${i.id}/${i.status === "disabled" ? "enable" : "disable"}`, "POST");
      setMsg({ type: "ok", text: i.status === "disabled" ? "The link works again." : "The link is closed. Whoever opens it sees that it is closed." });
      await load();
    } catch (e) {
      setMsg({ type: "err", text: e?.message || "Could not change the link" });
    } finally {
      setBusyId(null);
    }
  };

  const msgCls = { ok: "bg-green-50 text-green-700", warn: "bg-yellow-50 text-yellow-800", err: "bg-red-50 text-red-600" };
  const first = filled[0] || people[0];

  return (
    <div className="mt-6 bg-white rounded-2xl shadow-xl overflow-hidden">
      <div className="p-5 border-b border-gray-100">
        <h2 className="text-xl font-bold text-gray-800">Send test</h2>
        <p className="text-sm text-gray-500 mt-1">
          {Number(hours) === 0
            ? "Each person gets a personal test link by e-mail. With open access the link has no expiry; press Disable in the table to close it."
            : `Each person gets a personal test link by e-mail. The ${hours} hours start the moment you press the button, and each person's clock is separate.`}
        </p>
      </div>

      <div className="p-5 space-y-5">
        {/* PEOPLE */}
        <div className="space-y-3">
          {people.map((p, i) => {
            const sg = sugFor === i ? suggestionsFor(i) : [];
            const em = p.email.trim();
            const emailOk = EMAIL_RE.test(em);
            const typoFix = emailOk ? TYPO_DOMAINS[em.split("@")[1].toLowerCase()] : "";
            const chipName = p.name.trim() || em.split("@")[0];
            return (
            <div key={i} className="space-y-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div>
                <label htmlFor={`invName${i}`} className={labelCls}>Candidate name</label>
                <input id={`invName${i}`} value={p.name} onChange={(e) => setPerson(i, "name", e.target.value)} placeholder="Ankit Sharma" className={inputCls} />
              </div>
              <div className="relative">
                <label htmlFor={`invEmail${i}`} className={labelCls}>Candidate e-mail</label>
                <input
                  id={`invEmail${i}`}
                  type="email"
                  value={p.email}
                  autoComplete="off"
                  onChange={(e) => {
                    setPerson(i, "email", e.target.value);
                    setSugFor(i);
                    setSugIdx(0);
                  }}
                  onFocus={() => {
                    setSugFor(i);
                    setSugIdx(0);
                  }}
                  onBlur={() => setTimeout(() => setSugFor((cur) => (cur === i ? null : cur)), 150)}
                  onKeyDown={(e) => {
                    if (!sg.length) return;
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setSugIdx((x) => Math.min(x + 1, sg.length - 1));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setSugIdx((x) => Math.max(x - 1, 0));
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      pickSuggestion(i, sg[Math.min(sugIdx, sg.length - 1)]);
                    } else if (e.key === "Escape") {
                      setSugFor(null);
                    }
                  }}
                  placeholder="ankit@gmail.com"
                  className={inputCls}
                />
                {sg.length > 0 ? (
                  <div role="listbox" className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
                    {sg.map((k, n) => (
                      <button
                        key={`${k.name}|${k.email}`}
                        type="button"
                        role="option"
                        aria-selected={n === sugIdx}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => pickSuggestion(i, k)}
                        className={`flex w-full items-center gap-3 px-3 py-2 text-left ${n === sugIdx ? "bg-indigo-50" : "hover:bg-gray-50"}`}
                      >
                        <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: circleColor(k.email) }}>
                          {firstLetter(k.name || k.email)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-gray-800">{k.name || k.email}</span>
                          <span className="block truncate text-xs text-gray-500">{k.email}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => removePerson(i)}
                aria-label="Remove this person"
                className={`h-[42px] w-[42px] items-center justify-center rounded-xl border border-gray-300 text-gray-500 hover:bg-gray-50 ${people.length === 1 && !p.name && !p.email ? "hidden sm:invisible sm:flex" : "flex"}`}
              >
                <X size={16} />
              </button>
            </div>
            {typoFix ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-800">
                <span>
                  Did you mean <b>{em.split("@")[0]}@{typoFix}</b>?
                </span>
                <button type="button" onClick={() => setPerson(i, "email", `${em.split("@")[0]}@${typoFix}`)} className="font-semibold underline">
                  Fix it
                </button>
              </div>
            ) : emailOk ? (
              <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-gray-200 bg-indigo-50 py-1 pl-1 pr-3 text-sm text-gray-700">
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: circleColor(em) }}>
                  {firstLetter(chipName)}
                </span>
                <span className="min-w-0 truncate">
                  <b className="font-semibold text-gray-800">{chipName}</b> <span className="text-gray-500">{em}</span>
                </span>
                <Check size={15} className="flex-none text-green-700" aria-label="E-mail looks right" />
              </span>
            ) : null}
            </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={addPerson} disabled={people.length >= MAX_PEOPLE} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
              <Plus size={15} /> Add person
            </button>
            <button type="button" onClick={() => setShowPaste((v) => !v)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              Paste many from Excel
            </button>
            <span className="self-center text-xs text-gray-500">Up to {MAX_PEOPLE} people at one time</span>
          </div>
          {showPaste ? (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2">
              <label htmlFor="invPaste" className={labelCls}>One person per line: name and e-mail</label>
              <textarea id="invPaste" value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={5} placeholder={"Ankit Sharma, ankit@gmail.com\nRhythm Shukla, rhythm@gmail.com"} className={inputCls} />
              <button type="button" onClick={addPasted} className="rounded-lg bg-gray-800 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-900">Add these people</button>
            </div>
          ) : null}
          {badRows.length > 0 ? <p className="text-xs text-red-600">{badRows.length} row(s) need a name and a valid e-mail.</p> : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
          <div>
            <label htmlFor="inviteHours" className={labelCls}>Link valid for</label>
            <select id="inviteHours" value={hours} onChange={(e) => setHours(Number(e.target.value))} className={inputCls}>
              <option value={12}>12 hours</option>
              <option value={24}>24 hours</option>
              <option value={48}>48 hours</option>
              <option value={0}>Open access (no expiry)</option>
            </select>
          </div>
          <div>
            <label htmlFor="inviteClass" className={labelCls}>Test</label>
            <select id="inviteClass" value={classGroup} onChange={(e) => setClassGroup(e.target.value)} className={inputCls}>
              {testNames.length === 0 ? <option value="">No test uploaded yet</option> : null}
              {testNames.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            className="inline-flex items-center gap-2 rounded-lg bg-[#e5672b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#cf5a22] disabled:opacity-50"
          >
            <Send size={16} />
            {sending ? "Sending…" : "Attach test & send"}
          </button>
          <button
            type="button"
            onClick={() => setShowMail((v) => !v)}
            className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            {showMail ? "Hide the e-mail" : "See / edit the e-mail"}
          </button>
          {changed ? <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">Your own wording is used</span> : null}
          {msg ? <p className={`rounded-lg px-4 py-2.5 text-sm ${msgCls[msg.type]}`}>{msg.text}</p> : null}
        </div>

        {/* E-MAIL: read, rewrite, see how it looks */}
        {showMail && tpl ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-gray-700">Write the e-mail</h3>
              <div>
                <label htmlFor="mailSubject" className={labelCls}>Subject</label>
                <input id="mailSubject" value={subject} onChange={(e) => editSubject(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label htmlFor="mailBody" className={labelCls}>Message</label>
                <textarea id="mailBody" ref={bodyRef} value={body} onChange={(e) => editBody(e.target.value)} rows={18} className={`${inputCls} font-mono text-[13px] leading-relaxed`} />
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-1.5">Tap a word to put it in the message. It is replaced for every person:</p>
                <div className="flex flex-wrap gap-1.5">
                  {tpl.words.map((w) => (
                    <button key={w} type="button" onClick={() => addWord(w)} className="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-200">
                      {w}
                    </button>
                  ))}
                </div>
                {!hasLink ? <p className="mt-2 text-xs font-semibold text-red-600">The message must contain {"{link}"}, otherwise the candidate gets no test link.</p> : null}
              </div>
              <button type="button" onClick={resetMail} disabled={!changed} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                Back to the standard text
              </button>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-gray-700">How it looks to {first?.name?.trim() || "the candidate"}</h3>
              <div className="overflow-hidden rounded-xl border border-gray-200">
                <div className="bg-gray-50 px-4 py-3 text-sm space-y-0.5">
                  <p><span className="text-gray-500">To:</span> <b>{first?.email?.trim() || "candidate@example.com"}</b></p>
                  <p><span className="text-gray-500">Subject:</span> {fillText(subject, { name: first?.name?.trim(), hours, quizUrl: tpl.quizUrl })}</p>
                </div>
                <pre className="whitespace-pre-wrap break-words px-4 py-4 font-sans text-sm leading-relaxed text-gray-800 max-h-[460px] overflow-y-auto">
                  {fillText(body, { name: first?.name?.trim(), hours, quizUrl: tpl.quizUrl })}
                </pre>
              </div>
              <p className="text-xs text-gray-500">The link above is a sample. Every person gets their own.</p>
            </div>
          </div>
        ) : null}

        {/* TESTS SENT */}
        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-gray-700">Tests sent ({data?.invites?.length || 0})</h3>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>

          {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}
          {!data && loading ? <p className="text-sm text-gray-500">Loading…</p> : null}
          {data && data.invites.length === 0 ? <p className="text-sm text-gray-500">No test has been sent yet.</p> : null}

          {data && data.invites.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-gray-200">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Candidate</th>
                    <th className="px-4 py-3">Sent</th>
                    <th className="px-4 py-3">Link valid until</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Result</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.invites.map((i) => {
                    const st = STATUS[i.status] || STATUS.expired;
                    return (
                      <tr key={i.id} className="align-top">
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-800">{i.name}</p>
                          <p className="text-xs text-gray-500">{i.email}</p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-600">{fmtDate(i.sentAt)}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-600">{i.expiresAt ? fmtDate(i.expiresAt) : <b>No expiry</b>}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>
                            {i.status === "active" ? `Active, ${fmtLeft(i.msLeft)}` : st.label}
                          </span>
                          {(i.status === "active" || i.status === "open") && i.openedAt ? <p className="mt-1 text-xs text-gray-500">Opened {fmtDate(i.openedAt)}</p> : null}
                          {i.mailStatus === "failed" ? <p className="mt-1 text-xs text-red-600">E-mail not sent: {i.mailError || "error"}</p> : null}
                          {i.mailStatus === "local" ? <p className="mt-1 text-xs text-yellow-700">No real e-mail (mail service not set)</p> : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                          {i.result ? `${i.result.correct}/${i.result.total} · ${Math.round(i.result.accuracy)}% · ${fmtTime(i.result.timeTaken)}` : i.status === "active" || i.status === "open" ? "Not started" : "Not taken"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {i.status === "open" || i.status === "disabled" ? (
                            <button
                              type="button"
                              onClick={() => toggle(i)}
                              disabled={busyId === i.id}
                              className="mr-2 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            >
                              {i.status === "disabled" ? "Enable again" : "Disable"}
                            </button>
                          ) : null}
                          {i.status !== "completed" ? (
                            <button
                              type="button"
                              onClick={() => again(i.id)}
                              disabled={busyId === i.id}
                              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            >
                              {busyId === i.id ? "Sending…" : "Send again"}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default SendTestPanel;