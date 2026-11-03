import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { useApi } from "../../services/api/api.js";

const GROUPS = ["1-2", "3-4", "5-7"];
const API_ORIGIN = import.meta.env.VITE_API_URL || "http://localhost:8080";

const prettyDate = (d) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const pill = {
  Present: "bg-emerald-100 text-emerald-700",
  Absent: "bg-rose-100 text-rose-700",
};

const Card = ({ title, value, tone }) => (
  <div className={`rounded-xl p-4 text-center ${tone}`}>
    <div className="text-2xl font-bold">{value}</div>
    <div className="text-xs font-bold opacity-80">{title}</div>
  </div>
);

const AttendanceBody = () => {
  const { request } = useApi();
  const { getToken } = useAuth();
  const [group, setGroup] = useState("3-4");
  const [classes, setClasses] = useState([]);
  const [overview, setOverview] = useState(null);
  const [classId, setClassId] = useState("");
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [downloading, setDownloading] = useState("");
  const [msg, setMsg] = useState(null);

  const loadBatch = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    setDetail(null);
    setClassId("");
    try {
      const [c, o] = await Promise.all([request(`/admin/live/classes?group=${group}`), request(`/admin/live/overview?group=${group}`)]);
      const list = Array.isArray(c?.classes) ? c.classes : [];
      setClasses(list);
      setOverview(o);
      // open the most recent class that has already started
      const today = new Date().toISOString().slice(0, 10);
      const past = [...list].filter((x) => x.date <= today).pop();
      if (past) setClassId(past._id);
    } catch (e) {
      setMsg(e.message || "Could not load the attendance");
    } finally {
      setLoading(false);
    }
  }, [group]);

  useEffect(() => {
    loadBatch();
  }, [loadBatch]);

  const loadDetail = useCallback(async () => {
    if (!classId) return;
    setLoadingDetail(true);
    try {
      setDetail(await request(`/admin/live/classes/${classId}/attendance`));
    } catch (e) {
      setMsg(e.message || "Could not load this class");
    } finally {
      setLoadingDetail(false);
    }
  }, [classId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  // The file needs the admin login, so it is fetched here and saved as a download
  const download = async (kind) => {
    setMsg(null);
    setDownloading(kind);
    try {
      const token = await getToken();
      const qs = kind === "class" ? `classId=${classId}` : `group=${group}`;
      const res = await fetch(`${API_ORIGIN}/api/admin/live/export.csv?${qs}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "Could not create the file");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/)?.[1] || "attendance.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setMsg(e.message || "Download failed");
    } finally {
      setDownloading("");
    }
  };

  const s = detail?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-4 shadow-lg">
        <span className="mr-2 text-sm font-bold text-gray-700">Batch (class group):</span>
        {GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroup(g)}
            className={`rounded-full px-4 py-1.5 text-sm font-bold ${group === g ? "bg-[#e5672b] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
          >
            Grade {g}
          </button>
        ))}
        <button
          type="button"
          onClick={() => download("batch")}
          disabled={!!downloading || classes.length === 0}
          className="ml-auto rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          {downloading === "batch" ? "Preparing…" : "⬇ Export Excel (whole batch)"}
        </button>
      </div>

      {msg && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{msg}</div>}

      {loading ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-gray-500 shadow-lg">Loading…</p>
      ) : classes.length === 0 ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-gray-500 shadow-lg">No classes added for this batch yet. Add one in the Live Classes tab.</p>
      ) : (
        <>
          {/* overview */}
          <div className="rounded-2xl bg-white p-5 shadow-lg">
            <h2 className="mb-1 text-lg font-bold text-gray-800">Overview · Grade {group}</h2>
            <p className="mb-3 text-sm text-gray-500">{overview?.enrolled ?? 0} students enrolled in this batch. Click a class to see who attended.</p>
            <div className="space-y-1.5">
              {(overview?.classes || []).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setClassId(c.id)}
                  className={`grid w-full grid-cols-[48px_1fr_110px_90px] items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${classId === c.id ? "bg-orange-50 ring-2 ring-[#e5672b]" : "hover:bg-gray-50"}`}
                >
                  <span className="font-bold">#{c.classNo}</span>
                  <span className="truncate">{c.topic || "—"}</span>
                  <span className="text-xs text-gray-500">{prettyDate(c.date)}</span>
                  <span className="flex items-center gap-2">
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200">
                      <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${c.ended ? c.percent : 0}%` }} />
                    </span>
                    <span className="w-9 text-right text-xs font-bold">{c.ended ? `${c.percent}%` : "–"}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* one class */}
          <div className="rounded-2xl bg-white p-5 shadow-lg">
            {!classId ? (
              <p className="text-sm text-gray-500">Choose a class above to see its attendance.</p>
            ) : loadingDetail && !detail ? (
              <p className="text-sm text-gray-500">Loading…</p>
            ) : detail ? (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <div className="mr-auto">
                    <h2 className="text-lg font-bold text-gray-800">
                      Class {detail.class.classNo} · {detail.class.topic || "—"}
                    </h2>
                    <p className="text-sm text-gray-500">
                      {prettyDate(detail.class.date)} · {detail.class.startTime} – {detail.class.endTime} ({detail.class.length} min)
                    </p>
                  </div>
                  <button type="button" onClick={loadDetail} className="rounded-xl bg-gray-100 px-4 py-2 text-sm font-bold text-gray-700">
                    ↻ Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => download("class")}
                    disabled={!!downloading}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {downloading === "class" ? "Preparing…" : "⬇ Export this class"}
                  </button>
                </div>

                <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
                  <Card title="Enrolled" value={s.enrolled} tone="bg-gray-100 text-gray-800" />
                  <Card title="Present" value={s.present} tone="bg-emerald-50 text-emerald-700" />
                  <Card title="Absent" value={s.absent} tone="bg-rose-50 text-rose-700" />
                  <Card title="Attendance" value={`${s.percent}%`} tone="bg-orange-50 text-[#e5672b]" />
                  <Card title="Avg minutes in class" value={s.avgMinutes ? `${s.avgMinutes} min` : "–"} tone="bg-sky-50 text-sky-700" />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-gray-200 text-xs text-gray-500">
                        <th className="py-2 pr-3">Student</th>
                        <th className="pr-3">Email</th>
                        <th className="pr-3">Status</th>
                        <th className="pr-3">Joined at</th>
                        <th className="pr-3">Marked present at</th>
                        <th>Minutes in class</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.rows.map((r) => (
                        <tr key={r.email} className="border-b border-gray-100">
                          <td className="py-2.5 pr-3 font-bold">{r.name || "—"}</td>
                          <td className="pr-3 text-gray-600">{r.email}</td>
                          <td className="pr-3">
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${pill[r.status] || "bg-gray-100 text-gray-600"}`}>{r.status}</span>
                            {r.leftEarly ? <span className="ml-1 text-[11px] font-bold text-rose-600">left early</span> : null}
                          </td>
                          <td className="pr-3">{r.joinedAt || "—"}</td>
                          <td className="pr-3">{r.markedAt || "—"}</td>
                          <td>{r.minutes ? `${r.minutes} min` : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
};

/* ---------- Certificates issued (second view of this tab) ---------- */
const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const CertificatesBody = () => {
  const { request } = useApi();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");

  useEffect(() => {
    request("/admin/live/certificates")
      .then(setData)
      .catch((e) => setError(e?.message || "Could not load the certificates"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = search.trim().toLowerCase();
  const rows = (data?.certificates || []).filter(
    (r) => (kind === "all" || r.kind === kind) && (!q || [r.name, r.email, r.title, r.number].some((v) => String(v || "").toLowerCase().includes(q)))
  );

  return (
    <div className="space-y-4">
      {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}
      {!data && !error ? <p className="text-sm text-gray-500">Loading…</p> : null}
      {data ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Card title="Certificates issued" value={data.total} tone="bg-indigo-50 text-indigo-700" />
            <Card title="Module certificates" value={data.byKind.module} tone="bg-emerald-50 text-emerald-700" />
            <Card title="Streak certificates" value={data.byKind.streak} tone="bg-amber-50 text-amber-700" />
            <Card title="Foundation certificates" value={data.byKind.course || 0} tone="bg-sky-50 text-sky-700" />
          </div>
          <div className="flex flex-wrap gap-2">
            {[["all", "All"], ["module", "Module"], ["course", "Foundation"], ["streak", "Streak"]].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setKind(id)} className={`rounded-full border px-4 py-2 text-sm font-bold ${kind === id ? "border-[#1B2540] bg-[#1B2540] text-white" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}>
                {label}
              </button>
            ))}
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email or certificate no." aria-label="Search certificates" className="ml-auto w-72 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500" />
          </div>
          {rows.length === 0 ? (
            <p className="text-sm text-gray-500">{data.total === 0 ? "No certificate has been issued yet." : "No one matches."}</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl bg-white shadow-xl">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left font-bold text-gray-600">
                  <tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Class</th><th className="px-4 py-3">Certificate</th><th className="px-4 py-3">Number</th><th className="px-4 py-3">Issued on</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3"><div className="font-bold text-[#1B2540]">{r.name}</div><div className="text-xs text-gray-500">{r.email}</div></td>
                      <td className="px-4 py-3">{r.classGroup}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-3 py-1 text-xs font-bold ${r.kind === "streak" ? "bg-amber-100 text-amber-800" : r.kind === "course" ? "bg-sky-100 text-sky-800" : "bg-emerald-100 text-emerald-700"}`}>{r.title}</span></td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-600">{r.number}</td>
                      <td className="whitespace-nowrap px-4 py-3">{fmt(r.issuedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};

/* ---------- Parent Reports (third view of this tab) ---------- */
const ParentReportsBody = () => {
  const { request } = useApi();
  const [group, setGroup] = useState("3-4");
  const [moduleNum, setModuleNum] = useState(1);
  const [data, setData] = useState({ modules: [], rows: [] });
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState("");
  const [preview, setPreview] = useState(null);
  const [scores, setScores] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await request(`/admin/live/parent-reports?group=${group}&module=${moduleNum}`);
      setData(d);
      setScores({});
    } catch (e) {
      setMsg({ ok: false, text: e?.message || "Could not load" });
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, moduleNum]);

  useEffect(() => { load(); }, [load]);

  const saveScore = async (r) => {
    const v = scores[r.email];
    if (v === undefined || v === "") return;
    try {
      await request("/admin/live/parent-reports/score", "PUT", { email: r.email, module: moduleNum, percent: Number(v) });
      setMsg({ ok: true, text: `Saved ${r.name}'s module score.` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e?.message || "Could not save the score" });
    }
  };

  const doPreview = async (r) => {
    try {
      setBusy(r.email);
      setPreview(await request(`/admin/live/parent-reports/preview?email=${encodeURIComponent(r.email)}&module=${moduleNum}`));
    } catch (e) {
      setMsg({ ok: false, text: e?.message || "Could not build the preview" });
    } finally {
      setBusy("");
    }
  };

  const doSend = async (r) => {
    try {
      setBusy(r.email);
      await request("/admin/live/parent-reports/send", "POST", { email: r.email, module: moduleNum });
      setMsg({ ok: true, text: `Report sent to ${r.parentEmail}.` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e?.message || "Could not send" });
    } finally {
      setBusy("");
    }
  };

  const sendAll = async () => {
    if (!window.confirm("Send the report to every parent who is ready and has not received it yet?")) return;
    try {
      setBusy("all");
      const r = await request("/admin/live/parent-reports/send-all", "POST", { group, module: moduleNum });
      setMsg({ ok: r.failed === 0, text: `Sent ${r.sent}, skipped ${r.skipped}${r.failed ? `, failed ${r.failed}` : ""}.` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e?.message || "Could not send" });
    } finally {
      setBusy("");
    }
  };

  const readyCount = data.rows.filter((r) => r.ready && !r.sentAt).length;
  const dlt = (r) => (r.delta === null ? "" : `${r.delta >= 0 ? "+" : ""}${r.delta}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select value={group} onChange={(e) => { setGroup(e.target.value); setModuleNum(1); }} aria-label="Batch" className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm">
          {GROUPS.map((g) => <option key={g} value={g}>Grade {g}</option>)}
        </select>
        <select value={moduleNum} onChange={(e) => setModuleNum(Number(e.target.value))} aria-label="Module" className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm">
          {(data.modules.length ? data.modules : [{ num: 1, tag: "Module 1", name: "" }]).map((m) => <option key={m.num} value={m.num}>{m.tag} {m.name ? `· ${m.name}` : ""}</option>)}
        </select>
        <button type="button" onClick={sendAll} disabled={busy === "all" || readyCount === 0} className="ml-auto rounded-lg bg-[#1B2540] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">
          {busy === "all" ? "Sending…" : `Send to all ready (${readyCount})`}
        </button>
      </div>
      {msg ? <p className={`rounded-lg px-4 py-2.5 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>{msg.text}</p> : null}
      <p className="text-xs text-gray-500">Before = level test score (automatic). After = module quiz score: type it here and press Save. A report is "ready" when the parent email is added, a class has been held and the After score is entered.</p>
      {loading ? <p className="text-sm text-gray-500">Loading…</p> : data.rows.length === 0 ? (
        <p className="text-sm text-gray-500">No students in this batch.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-xl">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left font-bold text-gray-600">
              <tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Attended</th><th className="px-4 py-3">Before</th><th className="px-4 py-3">After %</th><th className="px-4 py-3">Change</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3"><div className="font-bold text-[#1B2540]">{r.name}</div><div className={`text-xs ${r.parentEmail ? "text-gray-500" : "font-bold text-amber-700"}`}>{r.parentEmail || "No parent email"}</div></td>
                  <td className="px-4 py-3 whitespace-nowrap">{r.present} of {r.held}{r.held < r.total ? <span className="text-xs text-gray-400"> / {r.total}</span> : null}</td>
                  <td className="px-4 py-3">{r.before === null ? <span className="text-gray-400">–</span> : `${r.before}%`}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      <input type="number" min="0" max="100" value={scores[r.email] ?? (r.after ?? "")} onChange={(e) => setScores({ ...scores, [r.email]: e.target.value })} aria-label={`After score for ${r.name}`} className="w-20 rounded border border-gray-300 px-2 py-1 text-sm" />
                      <button type="button" onClick={() => saveScore(r)} disabled={scores[r.email] === undefined} className="rounded bg-gray-100 px-2 py-1 text-xs font-bold disabled:opacity-40">Save</button>
                    </div>
                  </td>
                  <td className={`px-4 py-3 font-bold ${r.delta === null ? "text-gray-400" : r.delta >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{dlt(r) || "–"}</td>
                  <td className="px-4 py-3 text-xs">{r.sentAt ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-700">Sent {fmt(r.sentAt)}</span> : r.ready ? <span className="rounded-full bg-indigo-100 px-2.5 py-1 font-bold text-indigo-700">Ready</span> : <span className="text-gray-500">{r.reason}</span>}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <button type="button" onClick={() => doPreview(r)} disabled={busy === r.email || r.held === 0} className="mr-2 text-xs font-bold text-indigo-600 hover:underline disabled:opacity-40">Preview</button>
                    <button type="button" onClick={() => doSend(r)} disabled={busy === r.email || !r.ready} className="rounded bg-[#E5622A] px-3 py-1 text-xs font-bold text-white disabled:opacity-40">{r.sentAt ? "Send again" : "Send"}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {preview ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setPreview(null)}>
          <div className="max-h-[85vh] w-full max-w-xl overflow-auto rounded-2xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <p className="text-xs text-gray-500">To: {preview.to || "(no parent email yet)"}</p>
            <p className="mb-3 font-bold text-[#1B2540]">{preview.subject}</p>
            <pre className="whitespace-pre-wrap font-sans text-sm text-gray-800">{preview.body}</pre>
            <button type="button" onClick={() => setPreview(null)} className="mt-4 rounded-lg bg-gray-100 px-4 py-2 text-sm font-bold">Close</button>
          </div>
        </div>
      ) : null}
    </div>
  );
};

/* ---------- Worksheets (fourth view of this tab) ---------- */
const WS_PILL = { "On time": "bg-emerald-100 text-emerald-700", Late: "bg-amber-100 text-amber-800", Missed: "bg-rose-100 text-rose-700", "Not yet": "bg-gray-100 text-gray-600", Locked: "bg-gray-100 text-gray-400" };

const WorksheetsBody = () => {
  const { request } = useApi();
  const [group, setGroup] = useState("3-4");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    setData(null);
    setError("");
    request(`/admin/live/worksheets?group=${group}`)
      .then((d) => { setData(d); setOpenId(d.worksheets[0]?.id || null); })
      .catch((e) => setError(e?.message || "Could not load the worksheets"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  const when = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  return (
    <div className="space-y-4">
      <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Batch" className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm">
        {GROUPS.map((g) => <option key={g} value={g}>Grade {g}</option>)}
      </select>
      {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null}
      {!data && !error ? <p className="text-sm text-gray-500">Loading…</p> : null}
      {data && data.worksheets.length === 0 ? <p className="text-sm text-gray-500">No worksheets for this batch yet.</p> : null}
      {data?.worksheets.map((w) => (
        <div key={w.id} className="rounded-2xl bg-white shadow-xl">
          <button type="button" onClick={() => setOpenId(openId === w.id ? null : w.id)} className="flex w-full flex-wrap items-center gap-3 p-4 text-left">
            <span className="font-bold text-[#1B2540]">{w.title} <span className="font-normal text-gray-500">· Class {w.classNo}</span></span>
            <span className="text-xs text-gray-500">{w.deadline ? `Deadline: ${when(w.deadline)} (next class start)` : "Deadline: set when the next class is scheduled"}</span>
            <span className="ml-auto flex gap-2 text-xs font-bold">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-700">On time {w.counts.onTime}</span>
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">Late {w.counts.late}</span>
              <span className="rounded-full bg-gray-100 px-2.5 py-1 text-gray-600">Not submitted {w.counts.pending}</span>
            </span>
          </button>
          {openId === w.id ? (
            <div className="overflow-x-auto border-t border-gray-100">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left font-bold text-gray-600"><tr><th className="px-4 py-2">Student</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Score</th><th className="px-4 py-2">Submitted</th></tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {w.rows.map((r) => (
                    <tr key={r.email}>
                      <td className="px-4 py-2"><div className="font-bold text-[#1B2540]">{r.name}</div><div className="text-xs text-gray-500">{r.email}</div></td>
                      <td className="px-4 py-2"><span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${WS_PILL[r.status]}`}>{r.status}</span></td>
                      <td className="px-4 py-2">{r.score === null ? "–" : `${r.score} / ${r.max}`}</td>
                      <td className="px-4 py-2 whitespace-nowrap">{r.submittedAt ? when(r.submittedAt) : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
};

const AttendancePanel = () => {
  const [view, setView] = useState("attendance");
  return (
    <div className="mt-6">
      <div className="mb-4 flex gap-2">
        {[["attendance", "Attendance"], ["worksheets", "Worksheets"], ["parents", "Parent Reports"], ["certs", "Certificates"]].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setView(id)} className={`rounded-full border px-5 py-2 text-sm font-bold ${view === id ? "border-[#1B2540] bg-[#1B2540] text-white" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}>
            {label}
          </button>
        ))}
      </div>
      {view === "attendance" ? <AttendanceBody /> : view === "worksheets" ? <WorksheetsBody /> : view === "parents" ? <ParentReportsBody /> : <CertificatesBody />}
    </div>
  );
};

export default AttendancePanel;
