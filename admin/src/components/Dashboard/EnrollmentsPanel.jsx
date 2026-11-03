import React, { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Search } from "lucide-react";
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

const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

const PAGE = 50;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const EMPTY = { name: "", parentEmail: "", parentName: "", parentMobile: "", classGroup: "3-4", plan: "starter" };

const EnrollmentsPanel = () => {
  const { request } = useApi();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [visible, setVisible] = useState(PAGE);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState("");
  const [editId, setEditId] = useState(null);
  const [editVal, setEditVal] = useState("");
  const [rowMsg, setRowMsg] = useState("");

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

  const addStudent = async (e) => {
    e.preventDefault();
    const n = form.name.trim();
    const pe = form.parentEmail.trim().toLowerCase();
    if (n.length < 2) return setFormMsg("Please enter the student's name");
    if (!EMAIL_RE.test(pe)) return setFormMsg("Parent email is required");
    try {
      setSaving(true);
      setFormMsg("");
      await request("/admin/enrollments", "POST", { ...form, name: n, parentEmail: pe });
      setForm(EMPTY);
      setShowForm(false);
      await load();
    } catch (err) {
      setFormMsg(err?.message || "Could not save the student");
    } finally {
      setSaving(false);
    }
  };

  const saveParent = async (id) => {
    const pe = editVal.trim().toLowerCase();
    if (!EMAIL_RE.test(pe)) return setRowMsg("Please enter a valid parent email");
    try {
      setRowMsg("");
      await request(`/admin/live/enrollments/${id}/parent-email`, "PUT", { parentEmail: pe });
      setEditId(null);
      await load();
    } catch (err) {
      setRowMsg(err?.message || "Could not save the parent email");
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const plans = data?.plans || {
    starter: { label: "Starter", pricePerMonth: 2200 },
    accelerator: { label: "Accelerator", pricePerMonth: 3000 },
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
      return [r.name, r.email, r.parentEmail, r.enrollmentNo, r.parentMobile, r.parentName].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [data, search, planFilter]);

  useEffect(() => setVisible(PAGE), [search, planFilter]);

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
                      <b>{plans[k].label}</b> · {totals.byPlan[k] || 0} students ({pct(totals.byPlan[k] || 0)}%) ·{" "}
                      {money(plans[k].pricePerMonth)}/month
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
                    placeholder="Search name, email or enrollment no."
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
                <button
                  type="button"
                  onClick={() => { setShowForm((v) => !v); setFormMsg(""); }}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1B2540] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
                >
                  <Plus size={16} />
                  Add student
                </button>
              </div>
            </div>

            {showForm ? (
              <form onSubmit={addStudent} className="grid grid-cols-1 gap-3 border-b border-gray-100 bg-gray-50 p-5 md:grid-cols-2">
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Student name" aria-label="Student name" className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500" />
                <input value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} placeholder="Parent name" aria-label="Parent name" className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500" />
                <input value={form.parentEmail} onChange={(e) => setForm({ ...form, parentEmail: e.target.value })} placeholder="Parent email (required)" aria-label="Parent email" className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500" />
                <input value={form.parentMobile} onChange={(e) => setForm({ ...form, parentMobile: e.target.value })} placeholder="Parent mobile" aria-label="Parent mobile" className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500" />
                <div className="flex gap-2">
                  <select value={form.classGroup} onChange={(e) => setForm({ ...form, classGroup: e.target.value })} aria-label="Class" className="flex-1 rounded-lg border border-gray-300 px-3 py-2.5 text-sm">
                    {CLASSES.map((c) => <option key={c} value={c}>Class {c}</option>)}
                  </select>
                  <select value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })} aria-label="Plan" className="flex-1 rounded-lg border border-gray-300 px-3 py-2.5 text-sm">
                    {planKeys.map((k) => <option key={k} value={k}>{plans[k].label}</option>)}
                  </select>
                </div>
                <div className="flex items-center gap-3 md:col-span-2">
                  <button type="submit" disabled={saving} className="rounded-lg bg-[#1B2540] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                    {saving ? "Saving…" : "Save student"}
                  </button>
                  {formMsg ? <span className="text-sm text-red-600">{formMsg}</span> : null}
                </div>
              </form>
            ) : null}

            <div className="p-5">
              {totals.missingParentEmail > 0 ? (
                <p className="mb-3 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                  {totals.missingParentEmail} {totals.missingParentEmail === 1 ? "student has" : "students have"} no parent email yet. Click "Add" in the Parent email column. Reports cannot be sent without it.
                </p>
              ) : null}
              {rowMsg ? <p className="mb-3 text-sm text-red-600">{rowMsg}</p> : null}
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

              {filtered.length === 0 ? (
                <p className="text-sm text-gray-500">
                  {data.enrollments.length === 0 ? "Nobody has enrolled yet." : "No one matches."}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 text-left text-sm font-bold text-gray-600">
                      <tr>
                        <th className="px-4 py-3">Enrollment no.</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Parent email</th>
                        <th className="px-4 py-3">Parent mobile</th>
                        <th className="px-4 py-3">Class</th>
                        <th className="px-4 py-3">Plan</th>
                        <th className="px-4 py-3">Enrolled on</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filtered.slice(0, visible).map((r) => (
                        <tr key={r.id}>
                          <td className="whitespace-nowrap px-4 py-4 font-mono text-xs font-bold text-[#1B2540]">{r.enrollmentNo || "—"}</td>
                          <td className="px-4 py-4">
                            <div className="font-bold text-[#1B2540]">{r.name}</div>
                            {r.email && !r.email.endsWith("@students.bhanzu.internal") ? <div className="text-xs text-gray-500">{r.email}</div> : null}
                          </td>
                          <td className="px-4 py-4 text-xs">
                            {editId === r.id ? (
                              <div className="flex gap-1">
                                <input value={editVal} onChange={(e) => setEditVal(e.target.value)} aria-label="Parent email" className="w-48 rounded border border-gray-300 px-2 py-1 text-xs outline-none focus:border-indigo-500" />
                                <button type="button" onClick={() => saveParent(r.id)} className="rounded bg-[#1B2540] px-2 py-1 font-bold text-white">Save</button>
                                <button type="button" onClick={() => setEditId(null)} className="px-1 text-gray-500">Cancel</button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className={r.parentEmail ? "text-gray-800" : "font-bold text-amber-700"}>{r.parentEmail || "Missing"}</span>
                                <button type="button" onClick={() => { setEditId(r.id); setEditVal(r.parentEmail || ""); setRowMsg(""); }} className="font-semibold text-indigo-600 hover:underline">
                                  {r.parentEmail ? "Edit" : "Add"}
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 text-xs text-gray-800">
                            {r.parentMobile || "—"}
                            {r.parentName ? <div className="text-gray-500">{r.parentName}</div> : null}
                          </td>
                          <td className="px-4 py-4 text-gray-800">{r.grade ? `Grade ${r.grade}` : r.classGroup}</td>
                          <td className="px-4 py-4">
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-bold ${PLAN_STYLE[r.plan] || "bg-gray-100 text-gray-700"}`}
                            >
                              {plans[r.plan]?.label || r.plan}
                            </span>
                            <span className="ml-2 text-xs text-gray-500">
                              {plans[r.plan] ? `${money(plans[r.plan].pricePerMonth)}/mo` : ""}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 text-gray-800">{fmtDate(r.enrolledAt)}</td>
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
    </div>
  );
};

export default EnrollmentsPanel;