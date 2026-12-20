import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, Send } from "lucide-react";
import { useApi } from "../../services/api/api.js";

/* =========================================================
   ENROLLMENTS (admin only)
   Who enrolled and in which plan (Starter or Accelerator).
   Everything comes from the server (/admin/enrollments).
   ========================================================= */

const PLAN_STYLE = {
  starter: "bg-blue-100 text-blue-800",
  accelerator: "bg-orange-100 text-orange-800",
};

const PLAN_BAR = {
  starter: "#24479C",
  accelerator: "#E5622A",
};

const CLASSES = ["1-2", "3-4", "5-7"];

const fmtDate = (d) => {
  const x = new Date(d);
  return Number.isNaN(x.getTime())
    ? ""
    : x.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
};

const PAGE = 50;
const MAIL_KEY = "enrollmentMail";

// Same replacement the server does, only for the preview
const fillMail = (text, r, plans) =>
  String(text || "").replace(/\{(\w+)\}/g, (m, k) => {
    const v = {
      name: r?.name || "",
      enrollment_no: r?.enrollmentNo || "",
      plan: plans?.[r?.plan]?.label || r?.plan || "",
      grade: r?.grade ? (r.grade === "7+" ? "7 and above" : r.grade) : String(r?.classGroup || "").replace("-", "–"),
    };
    return k in v ? v[k] : m;
  });

const EnrollmentsPanel = () => {
  const { request } = useApi();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [visible, setVisible] = useState(PAGE);

  // e-mailing the enrollment number
  const [sel, setSel] = useState([]);
  const [mailOpen, setMailOpen] = useState(false);
  const [tpl, setTpl] = useState(null);
  const [subj, setSubj] = useState("");
  const [body, setBody] = useState("");
  const [again, setAgain] = useState(false);
  const [sending, setSending] = useState(false);
  const [mailMsg, setMailMsg] = useState(null);

  const load = async () => {
    try {
      setLoading(true);
      setError("");
      setData(await request("/admin/enrollments"));
    } catch (e) {
      setError(e?.message || "Could not load the enrollments");
    } finally {
      setLoading(false);
    }
  };

  const openMail = async () => {
    setMailMsg(null);
    setMailOpen(true);
    try {
      const t = tpl || (await request("/enrollment-mail/admin/template"));
      setTpl(t);
      let saved = null;
      try {
        saved = JSON.parse(localStorage.getItem(MAIL_KEY));
      } catch {
        /* ignore */
      }
      setSubj(saved?.subject || t.subject);
      setBody(saved?.body || t.body);
    } catch (e) {
      setMailMsg({ ok: false, t: e?.message || "Could not load the mail" });
    }
  };

  const sendMails = async () => {
    setSending(true);
    setMailMsg(null);
    try {
      const r = await request("/enrollment-mail/admin/send", "POST", { ids: sel, subject: subj, body, again });
      try {
        if (tpl && subj === tpl.subject && body === tpl.body) localStorage.removeItem(MAIL_KEY);
        else localStorage.setItem(MAIL_KEY, JSON.stringify({ subject: subj, body }));
      } catch {
        /* ignore */
      }
      const parts = [`Sent to ${r.sent} parent${r.sent === 1 ? "" : "s"}.`];
      if (r.skipped) parts.push(`${r.skipped} already had this mail (tick "send again" to send once more).`);
      if (r.failed) parts.push(`${r.failed} could not be sent${r.firstError ? `: ${r.firstError}` : "."}`);
      if (r.local) parts.push("(Test mode: the mail was only printed in the server window.)");
      setMailMsg({ ok: !r.failed, t: parts.join(" ") });
      setSel([]);
      await load();
    } catch (e) {
      setMailMsg({ ok: false, t: e?.message || "Could not send the mail" });
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const plans = data?.plans || {
    starter: { label: "Starter", pricePerMonth: 0 },
    accelerator: { label: "Accelerator", pricePerMonth: 0 },
  };
  const planKeys = Object.keys(plans);
  const totals = data?.totals;
  const total = totals?.enrolled || 0;
  const maxClass = Math.max(...CLASSES.map((c) => totals?.byClass?.[c] || 0), 1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.enrollments || []).filter((r) => {
      if (planFilter !== "all" && r.plan !== planFilter) return false;
      if (!q) return true;
      return [r.name, r.email].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [data, search, planFilter]);

  useEffect(() => setVisible(PAGE), [search, planFilter]);

  const shown = filtered.slice(0, visible);
  const allShownTicked = shown.length > 0 && shown.every((r) => sel.includes(r.id));
  const toggleOne = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const toggleAll = () =>
    setSel((s) => (allShownTicked ? s.filter((id) => !shown.some((r) => r.id === id)) : [...new Set([...s, ...shown.map((r) => r.id)])]));
  const firstSel = (data?.enrollments || []).find((r) => r.id === sel[0]);

  const pct = (n) => (total ? Math.round((n / total) * 100) : 0);

  return (
    <div className="mt-6 space-y-4">
      {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}
      {!data && loading ? <p className="text-sm text-gray-500">Loading…</p> : null}

      {data ? (
        <>
          {/* TOP CARDS */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.8fr_1.4fr_1fr]">
            <div className="rounded-2xl bg-white p-5 shadow-xl">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Total enrolled</p>
              <p className="mt-1 text-5xl font-bold text-[#1B2540]">{total}</p>
              <p className="text-xs text-gray-500">{total === 1 ? "student" : "students"}</p>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-xl">
              <p className="text-base font-bold text-[#1B2540]">Plan mix</p>
              <div className="mt-4 flex h-4 w-full overflow-hidden rounded-lg bg-gray-100">
                {planKeys.map((k) => (
                  <div
                    key={k}
                    style={{ width: `${total ? ((totals.byPlan[k] || 0) / total) * 100 : 0}%`, background: PLAN_BAR[k] || "#1B2540" }}
                  />
                ))}
              </div>
              <div className="mt-3 space-y-1.5 text-sm text-gray-700">
                {planKeys.map((k) => (
                  <div key={k} className="flex items-center gap-2">
                    <span className="inline-block h-3 w-3 rounded-sm" style={{ background: PLAN_BAR[k] || "#1B2540" }} />
                    <span>
                      <b>{plans[k].label}</b> · {totals.byPlan[k] || 0} students ({pct(totals.byPlan[k] || 0)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-xl">
              <p className="text-base font-bold text-[#1B2540]">By class</p>
              <div className="mt-4 space-y-3">
                {CLASSES.map((c) => (
                  <div key={c} className="flex items-center gap-3 text-sm">
                    <span className="w-10 shrink-0 text-gray-700">{c}</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full bg-[#1B2540]"
                        style={{ width: `${((totals.byClass[c] || 0) / maxClass) * 100}%` }}
                      />
                    </div>
                    <span className="w-6 text-right font-bold text-gray-800">{totals.byClass[c] || 0}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* TABLE */}
          <div className="overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex flex-col gap-3 border-b border-gray-100 p-5 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#1B2540]">Enrollments: who enrolled and in which plan</h2>
                <p className="mt-1 text-sm text-gray-500">One row per student, most recent first.</p>
              </div>
              <div className="flex gap-2">
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name or email"
                    aria-label="Search name or email"
                    className="w-64 rounded-lg border border-gray-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={load}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                  Refresh
                </button>
              </div>
            </div>

            <div className="p-5">
              <div className="mb-4 flex flex-wrap gap-2">
                {[{ id: "all", label: "All", n: total }, ...planKeys.map((k) => ({ id: k, label: plans[k].label, n: totals.byPlan[k] || 0 }))].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPlanFilter(f.id)}
                    className={`rounded-full border px-4 py-2 text-sm font-bold ${
                      planFilter === f.id
                        ? "border-[#1B2540] bg-[#1B2540] text-white"
                        : "border-gray-300 text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {f.label} {f.n}
                  </button>
                ))}
              </div>

              <div className="mb-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={!sel.length}
                  onClick={openMail}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#E5622A] px-4 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send size={16} />
                  Send enrollment mail to selected ({sel.length})
                </button>
                <span className="text-xs text-gray-500">Tick the students, then send them their enrollment number by e-mail.</span>
              </div>

              {filtered.length === 0 ? (
                <p className="text-sm text-gray-500">
                  {data.enrollments.length === 0 ? "Nobody has enrolled yet." : "No one matches."}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 text-left text-sm font-bold text-gray-600">
                      <tr>
                        <th className="px-4 py-3">
                          <input type="checkbox" aria-label="Select all" checked={allShownTicked} onChange={toggleAll} />
                        </th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Enrollment no.</th>
                        <th className="px-4 py-3">Class</th>
                        <th className="px-4 py-3">Plan</th>
                        <th className="px-4 py-3">Enrolled on</th>
                        <th className="px-4 py-3">Enrollment mail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {shown.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-4">
                            <input type="checkbox" aria-label={`Select ${r.name}`} checked={sel.includes(r.id)} onChange={() => toggleOne(r.id)} />
                          </td>
                          <td className="px-4 py-4">
                            <div className="font-bold text-[#1B2540]">{r.name}</div>
                            <div className="text-xs text-gray-500">{r.parentEmail || "no parent e-mail"}</div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 font-mono text-xs text-gray-800">{r.enrollmentNo || "-"}</td>
                          <td className="px-4 py-4 text-gray-800">{r.classGroup}</td>
                          <td className="px-4 py-4">
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-bold ${PLAN_STYLE[r.plan] || "bg-gray-100 text-gray-700"}`}
                            >
                              {plans[r.plan]?.label || r.plan}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 text-gray-800">{fmtDate(r.enrolledAt)}</td>
                          <td className="whitespace-nowrap px-4 py-4 text-xs">
                            {r.welcomeSentAt ? (
                              <span className="font-bold text-green-700">✓ Sent {fmtDate(r.welcomeSentAt)}</span>
                            ) : (
                              <span className="text-gray-500">Not sent</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {filtered.length > visible ? (
                <button
                  type="button"
                  onClick={() => setVisible((v) => v + PAGE)}
                  className="mt-3 text-sm font-semibold text-indigo-600 hover:underline"
                >
                  Show more ({filtered.length - visible} more)
                </button>
              ) : null}
            </div>
          </div>
        </>
      ) : null}

      {mailOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-[#1B2540]">
              Send enrollment mail to {sel.length} parent{sel.length === 1 ? "" : "s"}
            </h3>
            <p className="mt-1 text-xs text-gray-500">
              Sent from speedmathteam@gmail.com. These words are filled in for each child: <b>{"{name}"}</b> <b>{"{enrollment_no}"}</b>{" "}
              <b>{"{plan}"}</b> <b>{"{grade}"}</b>
            </p>

            <label className="mt-4 block text-sm font-bold text-gray-700">Subject</label>
            <input
              value={subj}
              onChange={(e) => setSubj(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
            />
            <label className="mt-3 block text-sm font-bold text-gray-700">Mail</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={11}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
            />
            {tpl ? (
              <button
                type="button"
                onClick={() => {
                  setSubj(tpl.subject);
                  setBody(tpl.body);
                }}
                className="mt-1 text-xs font-semibold text-indigo-600 hover:underline"
              >
                Reset to the original wording
              </button>
            ) : null}

            {firstSel ? (
              <div className="mt-4 rounded-xl bg-gray-50 p-4 text-sm text-gray-800">
                <p className="mb-1 text-xs font-bold uppercase tracking-wide text-gray-500">Preview for {firstSel.name}</p>
                <p className="font-bold">{fillMail(subj, firstSel, plans)}</p>
                <p className="mt-2 whitespace-pre-wrap">{fillMail(body, firstSel, plans)}</p>
              </div>
            ) : null}

            <label className="mt-4 flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} />
              Send again to students who already got this mail
            </label>

            {mailMsg ? (
              <p className={`mt-3 rounded-lg px-4 py-3 text-sm ${mailMsg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{mailMsg.t}</p>
            ) : null}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMailOpen(false)}
                className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={sendMails}
                disabled={sending || !sel.length || !subj.trim() || !body.trim()}
                className="rounded-lg bg-[#E5622A] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-40"
              >
                {sending ? "Sending…" : `Send to ${sel.length}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default EnrollmentsPanel;