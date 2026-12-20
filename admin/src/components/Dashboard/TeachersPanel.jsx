import React, { useCallback, useEffect, useState } from "react";
import { useApi } from "../../services/api/api.js";

const GROUPS = ["1-2", "3-4", "5-7"];
const EMPTY_CLASS = { classNo: "", topic: "", date: "", startTime: "", endTime: "", liveUrl: "", recordingUrl: "" };

const field = "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 focus:border-[#e5672b] focus:outline-none";
const label = "mb-1 block text-xs font-bold text-gray-600";
const orangeBtn = "rounded-xl bg-[#e5672b] px-5 py-2.5 text-sm font-bold text-white shadow-[0_3px_0_#b44e1f] disabled:opacity-60";
const greyBtn = "rounded-xl bg-gray-100 px-5 py-2.5 text-sm font-bold text-gray-700";

const prettyDate = (d) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const to12 = (t) => {
  const [h, m] = String(t || "00:00").split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

const prettySize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const prettyStamp = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const TeachersPanel = () => {
  const { request } = useApi();
  const [teachers, setTeachers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null); // { type, text }

  // add a teacher
  const [tName, setTName] = useState("");
  const [tEmail, setTEmail] = useState("");
  const [savingTeacher, setSavingTeacher] = useState(false);

  // add a batch
  const [bName, setBName] = useState("");
  const [bGroup, setBGroup] = useState("3-4");
  const [savingBatch, setSavingBatch] = useState(false);

  // classes of the chosen batch
  const [form, setForm] = useState(EMPTY_CLASS);
  const [editingId, setEditingId] = useState(null);
  const [savingClass, setSavingClass] = useState(false);
  const [linkDraft, setLinkDraft] = useState({}); // classId -> link being typed

  // remarks + files written by the teachers
  const [notes, setNotes] = useState(null);
  const [loadingNotes, setLoadingNotes] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, b] = await Promise.all([request("/admin/teachers"), request("/admin/teachers/batches")]);
      setTeachers(Array.isArray(t?.teachers) ? t.teachers : []);
      setBatches(Array.isArray(b?.batches) ? b.batches : []);
    } catch (e) {
      setMsg({ type: "error", text: e.message || "Could not load the teachers" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // keep a batch chosen
  useEffect(() => {
    if (batches.length && !batches.some((b) => b.id === selectedId)) setSelectedId(batches[0].id);
    if (!batches.length) setSelectedId("");
  }, [batches, selectedId]);

  const batch = batches.find((b) => b.id === selectedId) || null;

  const say = (type, text) => setMsg({ type, text });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  /* ---------------- teachers ---------------- */
  const addTeacher = async () => {
    setMsg(null);
    if (tName.trim().length < 2 || !tEmail.trim()) {
      say("error", "Please enter the teacher's name and e-mail.");
      return;
    }
    setSavingTeacher(true);
    try {
      await request("/admin/teachers", "POST", { name: tName.trim(), email: tEmail.trim() });
      say("success", "Teacher added. They can now sign in with this e-mail on the Teacher Panel.");
      setTName("");
      setTEmail("");
      await load();
    } catch (e) {
      say("error", e.message || "Could not add the teacher");
    } finally {
      setSavingTeacher(false);
    }
  };

  const toggleActive = async (t) => {
    setMsg(null);
    try {
      await request(`/admin/teachers/${t.id}`, "PUT", { active: !t.active });
      say("success", t.active ? `${t.name} is switched off (signed out, cannot sign in).` : `${t.name} is switched on.`);
      await load();
    } catch (e) {
      say("error", e.message || "Could not update the teacher");
    }
  };

  const removeTeacher = async (t) => {
    if (!window.confirm(`Delete teacher ${t.name}? They will also be removed from their batches.`)) return;
    setMsg(null);
    try {
      await request(`/admin/teachers/${t.id}`, "DELETE");
      say("success", "Teacher deleted.");
      await load();
    } catch (e) {
      say("error", e.message || "Could not delete the teacher");
    }
  };

  /* ---------------- batches ---------------- */
  const addBatch = async () => {
    setMsg(null);
    if (bName.trim().length < 2) {
      say("error", "Please enter the batch name (for example Explorers).");
      return;
    }
    setSavingBatch(true);
    try {
      const d = await request("/admin/teachers/batches", "POST", { name: bName.trim(), classGroup: bGroup, teacherIds: [] });
      say("success", "Batch created. Now choose its teachers and add its classes below.");
      setBName("");
      await load();
      if (d?.id) setSelectedId(d.id);
    } catch (e) {
      say("error", e.message || "Could not create the batch");
    } finally {
      setSavingBatch(false);
    }
  };

  const removeBatch = async () => {
    if (!batch || !window.confirm(`Delete batch "${batch.name}" with all its classes, remarks and files?`)) return;
    setMsg(null);
    try {
      await request(`/admin/teachers/batches/${batch.id}`, "DELETE");
      say("success", "Batch deleted.");
      setNotes(null);
      await load();
    } catch (e) {
      say("error", e.message || "Could not delete the batch");
    }
  };

  const toggleTeacherInBatch = async (teacherId) => {
    if (!batch) return;
    const has = batch.teacherIds.includes(teacherId);
    const next = has ? batch.teacherIds.filter((x) => x !== teacherId) : [...batch.teacherIds, teacherId];
    setMsg(null);
    try {
      await request(`/admin/teachers/batches/${batch.id}`, "PUT", { teacherIds: next });
      await load();
    } catch (e) {
      say("error", e.message || "Could not update the teachers of this batch");
    }
  };

  /* ---------------- classes (with the batch's own link) ---------------- */
  const resetClass = () => {
    setForm(EMPTY_CLASS);
    setEditingId(null);
  };

  const saveClass = async () => {
    setMsg(null);
    if (!form.classNo || !form.date || !form.startTime || !form.endTime) {
      say("error", "Please fill class number, date, start time and end time.");
      return;
    }
    setSavingClass(true);
    try {
      const body = { ...form, classNo: Number(form.classNo) };
      if (editingId) await request(`/admin/teachers/batches/${batch.id}/classes/${editingId}`, "PUT", body);
      else await request(`/admin/teachers/batches/${batch.id}/classes`, "POST", body);
      say("success", editingId ? "Class updated." : "Class added.");
      resetClass();
      await load();
    } catch (e) {
      say("error", e.message || "Could not save the class");
    } finally {
      setSavingClass(false);
    }
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setForm({
      classNo: String(c.classNo),
      topic: c.topic || "",
      date: c.date,
      startTime: c.startTime,
      endTime: c.endTime,
      liveUrl: c.liveUrl || "",
      recordingUrl: c.recordingUrl || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveLink = async (c) => {
    setMsg(null);
    try {
      await request(`/admin/teachers/batches/${batch.id}/classes/${c.id}`, "PUT", { liveUrl: (linkDraft[c.id] ?? c.liveUrl ?? "").trim() });
      setLinkDraft((d) => {
        const n = { ...d };
        delete n[c.id];
        return n;
      });
      say("success", `Class link saved for class ${c.classNo} of ${batch.name}.`);
      await load();
    } catch (e) {
      say("error", e.message || "Could not save the class link");
    }
  };

  const removeClass = async (c) => {
    if (!window.confirm(`Delete class ${c.classNo} (${prettyDate(c.date)}) from ${batch.name}?`)) return;
    setMsg(null);
    try {
      await request(`/admin/teachers/batches/${batch.id}/classes/${c.id}`, "DELETE");
      say("success", "Class deleted.");
      await load();
    } catch (e) {
      say("error", e.message || "Could not delete the class");
    }
  };

  /* ---------------- what the teachers wrote ---------------- */
  const loadNotes = async () => {
    if (!batch) return;
    setLoadingNotes(true);
    try {
      setNotes(await request(`/admin/teachers/batches/${batch.id}/notes`));
    } catch (e) {
      say("error", e.message || "Could not load the remarks and files");
    } finally {
      setLoadingNotes(false);
    }
  };

  useEffect(() => {
    setNotes(null);
    resetClass();
  }, [selectedId]);

  const activeTeachers = teachers.filter((t) => t.active || (batch && batch.teacherIds.includes(t.id)));

  return (
    <div className="space-y-5">
      {msg && (
        <div className={`rounded-xl px-4 py-3 text-sm font-bold ${msg.type === "error" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{msg.text}</div>
      )}

      {/* ---------- teachers ---------- */}
      <div className="rounded-2xl bg-white p-5 shadow-lg">
        <h2 className="mb-1 text-lg font-bold text-gray-800">Teachers</h2>
        <p className="mb-4 text-xs text-gray-500">A teacher signs in on the Speed Math website (Teacher Panel) with the e-mail added here. A code is sent to that e-mail.</p>
        <div className="grid gap-3 md:grid-cols-5">
          <div className="md:col-span-2">
            <label className={label}>Teacher name *</label>
            <input className={field} value={tName} onChange={(e) => setTName(e.target.value)} placeholder="e.g. Priya Sharma" />
          </div>
          <div className="md:col-span-2">
            <label className={label}>Teacher e-mail *</label>
            <input className={field} value={tEmail} onChange={(e) => setTEmail(e.target.value)} placeholder="teacher@example.com" />
          </div>
          <div className="flex items-end">
            <button type="button" onClick={addTeacher} disabled={savingTeacher} className={`${orangeBtn} w-full`}>
              {savingTeacher ? "Adding…" : "Add teacher"}
            </button>
          </div>
        </div>

        <div className="mt-5">
          {loading && teachers.length === 0 ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : teachers.length === 0 ? (
            <p className="text-sm text-gray-500">No teachers added yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-gray-200 text-xs text-gray-500">
                    <th className="py-2 pr-3">Name</th>
                    <th className="pr-3">E-mail</th>
                    <th className="pr-3">Batches</th>
                    <th className="pr-3">Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {teachers.map((t) => (
                    <tr key={t.id} className="border-b border-gray-100 align-top">
                      <td className="py-3 pr-3 font-bold">{t.name}</td>
                      <td className="pr-3">{t.email}</td>
                      <td className="pr-3">
                        {t.batches.length ? (
                          <div className="flex flex-wrap gap-1">
                            {t.batches.map((b) => (
                              <span key={b.id} className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-bold text-[#e5672b]">
                                {b.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">No batch yet</span>
                        )}
                      </td>
                      <td className="pr-3">{t.active ? <span className="font-bold text-emerald-600">Active</span> : <span className="font-bold text-gray-400">Switched off</span>}</td>
                      <td className="whitespace-nowrap text-right">
                        <button type="button" onClick={() => toggleActive(t)} className="mr-3 text-xs font-bold text-[#e5672b] underline">
                          {t.active ? "Switch off" : "Switch on"}
                        </button>
                        <button type="button" onClick={() => removeTeacher(t)} className="text-xs font-bold text-rose-600 underline">
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ---------- batches ---------- */}
      <div className="rounded-2xl bg-white p-5 shadow-lg">
        <h2 className="mb-1 text-lg font-bold text-gray-800">Batches</h2>
        <p className="mb-4 text-xs text-gray-500">Every batch (for example Explorers, Builders, Tier A) has its own teachers, its own classes and its own class link.</p>
        <div className="grid gap-3 md:grid-cols-5">
          <div className="md:col-span-2">
            <label className={label}>Batch name *</label>
            <input className={field} value={bName} onChange={(e) => setBName(e.target.value)} placeholder="e.g. Explorers" />
          </div>
          <div className="md:col-span-2">
            <label className={label}>Class group *</label>
            <select className={field} value={bGroup} onChange={(e) => setBGroup(e.target.value)}>
              {GROUPS.map((g) => (
                <option key={g} value={g}>
                  Grade {g}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button type="button" onClick={addBatch} disabled={savingBatch} className={`${orangeBtn} w-full`}>
              {savingBatch ? "Creating…" : "Create batch"}
            </button>
          </div>
        </div>

        {batches.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="mr-2 text-sm font-bold text-gray-700">Choose a batch:</span>
            {batches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedId(b.id)}
                className={`rounded-full px-4 py-1.5 text-sm font-bold ${selectedId === b.id ? "bg-[#e5672b] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
              >
                {b.name} · Grade {b.classGroup}
              </button>
            ))}
          </div>
        )}
      </div>

      {batch && (
        <>
          {/* ---------- teachers of this batch ---------- */}
          <div className="rounded-2xl bg-white p-5 shadow-lg">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-800">
                {batch.name} · Grade {batch.classGroup}: teachers
              </h2>
              <button type="button" onClick={removeBatch} className="text-xs font-bold text-rose-600 underline">
                Delete this batch
              </button>
            </div>
            {activeTeachers.length === 0 ? (
              <p className="text-sm text-gray-500">Add a teacher above first, then tick the teachers of this batch here.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activeTeachers.map((t) => {
                  const on = batch.teacherIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-full border-2 px-4 py-1.5 text-sm font-bold ${on ? "border-[#e5672b] bg-orange-50 text-[#e5672b]" : "border-gray-200 text-gray-600"}`}
                    >
                      <input type="checkbox" checked={on} onChange={() => toggleTeacherInBatch(t.id)} className="accent-[#e5672b]" />
                      {t.name}
                    </label>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-xs text-gray-500">A ticked teacher sees this batch and its class links on their Teacher Panel. A teacher can have many batches.</p>
          </div>

          {/* ---------- add a class ---------- */}
          <div className="rounded-2xl bg-white p-5 shadow-lg">
            <h2 className="mb-4 text-lg font-bold text-gray-800">
              {editingId ? "Edit class" : "Add a class"} · {batch.name}
            </h2>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className={label}>Class number *</label>
                <input className={field} inputMode="numeric" value={form.classNo} onChange={(e) => setForm((f) => ({ ...f, classNo: e.target.value.replace(/\D/g, "") }))} placeholder="e.g. 18" />
              </div>
              <div className="md:col-span-3">
                <label className={label}>Topic</label>
                <input className={field} value={form.topic} onChange={set("topic")} placeholder="Class topic" />
              </div>
              <div>
                <label className={label}>Date *</label>
                <input type="date" className={field} value={form.date} onChange={set("date")} />
              </div>
              <div>
                <label className={label}>Start time *</label>
                <input type="time" className={field} value={form.startTime} onChange={set("startTime")} />
              </div>
              <div>
                <label className={label}>End time *</label>
                <input type="time" className={field} value={form.endTime} onChange={set("endTime")} />
              </div>
              <div />
              <div className="md:col-span-2">
                <label className={label}>Class link of this batch (Zoom / Meet)</label>
                <input className={field} value={form.liveUrl} onChange={set("liveUrl")} placeholder="https://..." />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Recording link (add after the class)</label>
                <input className={field} value={form.recordingUrl} onChange={set("recordingUrl")} placeholder="https://..." />
              </div>
            </div>
            <p className="mt-2 text-xs text-gray-500">Times are Indian time (IST). The teacher sees the class link 15 minutes before the class starts.</p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={saveClass} disabled={savingClass} className={orangeBtn}>
                {savingClass ? "Saving…" : editingId ? "Save changes" : "Add class"}
              </button>
              {editingId && (
                <button type="button" onClick={resetClass} className={greyBtn}>
                  Cancel
                </button>
              )}
            </div>
          </div>

          {/* ---------- classes of this batch ---------- */}
          <div className="rounded-2xl bg-white p-5 shadow-lg">
            <h2 className="mb-3 text-lg font-bold text-gray-800">Classes · {batch.name}</h2>
            {batch.classes.length === 0 ? (
              <p className="text-sm text-gray-500">No classes added for this batch yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead>
                    <tr className="border-b-2 border-gray-200 text-xs text-gray-500">
                      <th className="py-2 pr-3">Class</th>
                      <th className="pr-3">Topic</th>
                      <th className="pr-3">Date and time</th>
                      <th className="pr-3">Class link</th>
                      <th className="pr-3">Recording</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {batch.classes.map((c) => {
                      const draft = linkDraft[c.id] ?? c.liveUrl ?? "";
                      const changed = draft.trim() !== (c.liveUrl || "");
                      return (
                        <tr key={c.id} className="border-b border-gray-100 align-top">
                          <td className="py-3 pr-3 font-bold">#{c.classNo}</td>
                          <td className="pr-3">{c.topic || "—"}</td>
                          <td className="pr-3 whitespace-nowrap">
                            {prettyDate(c.date)}
                            <div className="text-xs text-gray-500">
                              {to12(c.startTime)} – {to12(c.endTime)}
                            </div>
                          </td>
                          <td className="pr-3">
                            <div className="flex gap-1">
                              <input
                                className="w-52 rounded-lg border border-gray-300 px-2 py-1 text-xs"
                                value={draft}
                                placeholder="Paste class link"
                                onChange={(e) => setLinkDraft((d) => ({ ...d, [c.id]: e.target.value }))}
                              />
                              {changed && (
                                <button type="button" onClick={() => saveLink(c)} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
                                  Save
                                </button>
                              )}
                            </div>
                            <div className="mt-1 text-xs">{c.liveUrl ? <span className="font-bold text-emerald-600">✓ Added</span> : <span className="text-rose-600">Missing</span>}</div>
                          </td>
                          <td className="pr-3">{c.recordingUrl ? <span className="font-bold text-emerald-600">✓ Added</span> : <span className="text-gray-400">—</span>}</td>
                          <td className="whitespace-nowrap text-right">
                            <button type="button" onClick={() => startEdit(c)} className="mr-2 text-xs font-bold text-[#e5672b] underline">
                              Edit
                            </button>
                            <button type="button" onClick={() => removeClass(c)} className="text-xs font-bold text-rose-600 underline">
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ---------- remarks and files from the teachers ---------- */}
          <div className="rounded-2xl bg-white p-5 shadow-lg">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-800">Remarks and lesson files · {batch.name}</h2>
              <button type="button" onClick={loadNotes} disabled={loadingNotes} className={greyBtn}>
                {loadingNotes ? "Loading…" : notes ? "Refresh" : "Show what the teachers added"}
              </button>
            </div>
            {!notes ? (
              <p className="text-sm text-gray-500">Remarks and lesson files uploaded by the teachers of this batch appear here.</p>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-sm font-bold text-gray-700">Remarks ({notes.remarks.length})</h3>
                  {notes.remarks.length === 0 ? (
                    <p className="text-sm text-gray-500">No remarks yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {notes.remarks.map((r) => (
                        <div key={r.id} className="rounded-xl bg-gray-50 p-3 text-sm">
                          <div className="mb-1 text-xs text-gray-500">
                            {r.teacher}
                            {r.classNo ? ` · Class ${r.classNo}` : " · Whole batch"} · {prettyStamp(r.createdAt)}
                          </div>
                          {r.options.length > 0 && (
                            <div className="mb-1 flex flex-wrap gap-1">
                              {r.options.map((o) => (
                                <span key={o} className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-bold text-[#e5672b]">
                                  {o}
                                </span>
                              ))}
                            </div>
                          )}
                          {r.text && <div className="text-gray-800">{r.text}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-bold text-gray-700">Lesson files ({notes.files.length})</h3>
                  {notes.files.length === 0 ? (
                    <p className="text-sm text-gray-500">No files uploaded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {notes.files.map((f) => (
                        <div key={f.id} className="rounded-xl bg-gray-50 p-3 text-sm">
                          <div className="font-bold text-gray-800">{f.name}</div>
                          <div className="text-xs text-gray-500">
                            {f.teacher} · {prettySize(f.size)} · {prettyStamp(f.createdAt)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default TeachersPanel;
