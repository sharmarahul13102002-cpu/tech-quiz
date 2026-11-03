import React, { useCallback, useEffect, useState } from "react";
import { useApi } from "../../services/api/api.js";

const GROUPS = ["1-2", "3-4", "5-7"];
const EMPTY = { classNo: "", topic: "", date: "", startTime: "", endTime: "", liveUrl: "", recordingUrl: "" };

const field = "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 focus:border-[#e5672b] focus:outline-none";
const label = "mb-1 block text-xs font-bold text-gray-600";

const prettyDate = (d) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const to12 = (t) => {
  const [h, m] = String(t || "00:00").split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

const LiveClassesPanel = () => {
  const { request } = useApi();
  const [group, setGroup] = useState("3-4");
  const [classes, setClasses] = useState([]);
  const [curriculum, setCurriculum] = useState({});
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null); // { type, text }
  const [recDraft, setRecDraft] = useState({}); // classId -> text being typed

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await request(`/admin/live/classes?group=${group}`);
      setClasses(Array.isArray(d?.classes) ? d.classes : []);
      setCurriculum(d?.curriculum || {});
    } catch (e) {
      setMsg({ type: "error", text: e.message || "Could not load the classes" });
    } finally {
      setLoading(false);
    }
  }, [group]);

  useEffect(() => {
    load();
  }, [load]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // typing the class number fills the topic from the curriculum (still editable)
  const onClassNo = (e) => {
    const v = e.target.value.replace(/\D/g, "");
    setForm((f) => {
      const auto = curriculum[group]?.[Number(v) - 1] || "";
      const wasAuto = !f.topic || f.topic === curriculum[group]?.[Number(f.classNo) - 1];
      return { ...f, classNo: v, topic: wasAuto ? auto : f.topic };
    });
  };

  const reset = () => {
    setForm(EMPTY);
    setEditingId(null);
  };

  const save = async () => {
    setMsg(null);
    if (!form.classNo || !form.date || !form.startTime || !form.endTime) {
      setMsg({ type: "error", text: "Please fill class number, date, start time and end time." });
      return;
    }
    setSaving(true);
    try {
      const body = { ...form, classGroup: group, classNo: Number(form.classNo) };
      if (editingId) await request(`/admin/live/classes/${editingId}`, "PUT", body);
      else await request("/admin/live/classes", "POST", body);
      setMsg({ type: "success", text: editingId ? "Class updated." : "Class added." });
      reset();
      await load();
    } catch (e) {
      setMsg({ type: "error", text: e.message || "Could not save the class" });
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (c) => {
    setEditingId(c._id);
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

  const saveRecording = async (c) => {
    setMsg(null);
    try {
      await request(`/admin/live/classes/${c._id}`, "PUT", { recordingUrl: (recDraft[c._id] ?? c.recordingUrl ?? "").trim() });
      setRecDraft((d) => {
        const n = { ...d };
        delete n[c._id];
        return n;
      });
      setMsg({ type: "success", text: `Recording link saved for class ${c.classNo}.` });
      await load();
    } catch (e) {
      setMsg({ type: "error", text: e.message || "Could not save the recording link" });
    }
  };

  const remove = async (c) => {
    if (!window.confirm(`Delete class ${c.classNo} (${prettyDate(c.date)})?`)) return;
    setMsg(null);
    try {
      await request(`/admin/live/classes/${c._id}`, "DELETE");
      setMsg({ type: "success", text: "Class deleted." });
      await load();
    } catch (e) {
      setMsg({ type: "error", text: e.message || "Could not delete the class" });
    }
  };

  return (
    <div className="space-y-5">
      {/* batch pills */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-4 shadow-lg">
        <span className="mr-2 text-sm font-bold text-gray-700">Batch (class group):</span>
        {GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => {
              setGroup(g);
              reset();
            }}
            className={`rounded-full px-4 py-1.5 text-sm font-bold ${group === g ? "bg-[#e5672b] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
          >
            Grade {g}
          </button>
        ))}
        {!curriculum[group] && <span className="text-xs text-gray-500">No curriculum topics added for this batch yet. Type the topic yourself.</span>}
      </div>

      {msg && (
        <div className={`rounded-xl px-4 py-3 text-sm font-bold ${msg.type === "error" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{msg.text}</div>
      )}

      {/* form */}
      <div className="rounded-2xl bg-white p-5 shadow-lg">
        <h2 className="mb-4 text-lg font-bold text-gray-800">{editingId ? "Edit live class" : "Add a live class"} · Grade {group}</h2>
        <div className="grid gap-3 md:grid-cols-4">
          <div>
            <label className={label}>Class number *</label>
            <input className={field} inputMode="numeric" value={form.classNo} onChange={onClassNo} placeholder="e.g. 18" />
          </div>
          <div className="md:col-span-3">
            <label className={label}>Topic (filled from the curriculum, you can change it)</label>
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
            <label className={label}>Live class link (Zoom / Meet)</label>
            <input className={field} value={form.liveUrl} onChange={set("liveUrl")} placeholder="https://..." />
          </div>
          <div className="md:col-span-2">
            <label className={label}>Recording link (add after the class)</label>
            <input className={field} value={form.recordingUrl} onChange={set("recordingUrl")} placeholder="https://..." />
          </div>
        </div>
        <p className="mt-2 text-xs text-gray-500">Times are Indian time (IST). Students can open the class link 10 minutes before the start time.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={save} disabled={saving} className="rounded-xl bg-[#e5672b] px-5 py-2.5 text-sm font-bold text-white shadow-[0_3px_0_#b44e1f] disabled:opacity-60">
            {saving ? "Saving…" : editingId ? "Save changes" : "Add class"}
          </button>
          {editingId && (
            <button type="button" onClick={reset} className="rounded-xl bg-gray-100 px-5 py-2.5 text-sm font-bold text-gray-700">
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* list */}
      <div className="rounded-2xl bg-white p-5 shadow-lg">
        <h2 className="mb-3 text-lg font-bold text-gray-800">Classes · Grade {group}</h2>
        {loading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : classes.length === 0 ? (
          <p className="text-sm text-gray-500">No classes added for this batch yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead>
                <tr className="border-b-2 border-gray-200 text-xs text-gray-500">
                  <th className="py-2 pr-3">Class</th>
                  <th className="pr-3">Topic</th>
                  <th className="pr-3">Date and time</th>
                  <th className="pr-3">Joined / Present</th>
                  <th className="pr-3">Live link</th>
                  <th className="pr-3">Recording link</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => {
                  const draft = recDraft[c._id] ?? c.recordingUrl ?? "";
                  const changed = draft.trim() !== (c.recordingUrl || "");
                  return (
                    <tr key={c._id} className="border-b border-gray-100 align-top">
                      <td className="py-3 pr-3 font-bold">#{c.classNo}</td>
                      <td className="pr-3">{c.topic || "—"}</td>
                      <td className="pr-3 whitespace-nowrap">
                        {prettyDate(c.date)}
                        <div className="text-xs text-gray-500">
                          {to12(c.startTime)} – {to12(c.endTime)} ({c.length} min){c.ended ? " · ended" : ""}
                        </div>
                      </td>
                      <td className="pr-3 whitespace-nowrap">
                        {c.joined} / {c.present}
                        <div className="text-xs text-gray-500">of {c.enrolled} enrolled</div>
                      </td>
                      <td className="pr-3">{c.liveUrl ? <span className="font-bold text-emerald-600">✓ Added</span> : <span className="text-rose-600">Missing</span>}</td>
                      <td className="pr-3">
                        <div className="flex gap-1">
                          <input
                            className="w-44 rounded-lg border border-gray-300 px-2 py-1 text-xs"
                            value={draft}
                            placeholder="Paste recording link"
                            onChange={(e) => setRecDraft((d) => ({ ...d, [c._id]: e.target.value }))}
                          />
                          {changed && (
                            <button type="button" onClick={() => saveRecording(c)} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
                              Save
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-right">
                        <button type="button" onClick={() => startEdit(c)} className="mr-2 text-xs font-bold text-[#e5672b] underline">
                          Edit
                        </button>
                        <button type="button" onClick={() => remove(c)} className="text-xs font-bold text-rose-600 underline">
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
    </div>
  );
};

export default LiveClassesPanel;