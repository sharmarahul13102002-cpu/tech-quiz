import LiveClass from "../model/LiveClass.js";
import Attendance from "../model/Attendance.js";
import Enrollment from "../model/Enrollment.js";
import { CURRICULUM } from "../utils/curriculum.js";
import { attendanceCsv, attendanceRows, classLengthMin, endsAt, startsAt, stayedEnough } from "../utils/classEngine.js";

// ==========================================
// ADMIN: live classes and attendance
// (every route in routes/liveAdmin.js is behind the admin login)
// ==========================================

const GROUPS = ["1-2", "3-4", "5-7"];
const clean = (v, max = 300) => String(v ?? "").trim().slice(0, max);
const isUrl = (v) => v === "" || /^https?:\/\/[^\s]+$/i.test(v);
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v));

// Reads and checks the form fields. Returns { error } or { data }.
const readClass = (body, partial = false) => {
  const data = {};
  if (!partial || body.classGroup !== undefined) {
    data.classGroup = clean(body.classGroup, 10);
    if (!GROUPS.includes(data.classGroup)) return { error: "Please choose a batch (1-2, 3-4 or 5-7)." };
  }
  if (!partial || body.classNo !== undefined) {
    data.classNo = Number(body.classNo);
    if (!Number.isInteger(data.classNo) || data.classNo < 1) return { error: "Class number must be a whole number, 1 or more." };
  }
  if (!partial || body.date !== undefined) {
    data.date = clean(body.date, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date) || Number.isNaN(new Date(`${data.date}T00:00:00Z`).getTime())) return { error: "Please enter a valid class date." };
  }
  for (const [k, label] of [["startTime", "start"], ["endTime", "end"]]) {
    if (!partial || body[k] !== undefined) {
      data[k] = clean(body[k], 5);
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(data[k])) return { error: `Please enter a valid ${label} time.` };
    }
  }
  if (body.topic !== undefined) data.topic = clean(body.topic, 200);
  for (const [k, label] of [["liveUrl", "live class link"], ["recordingUrl", "recording link"]]) {
    if (body[k] !== undefined) {
      data[k] = clean(body[k], 1000);
      if (!isUrl(data[k])) return { error: `The ${label} must start with http:// or https://` };
    }
  }
  return { data };
};

const withTimes = (data, current = {}) => {
  const st = data.startTime ?? current.startTime;
  const en = data.endTime ?? current.endTime;
  return st && en && en <= st ? "The end time must be after the start time." : null;
};

// GET /api/admin/live/classes?group=3-4
export const listClasses = async (req, res) => {
  try {
    const group = clean(req.query.group, 10);
    const filter = GROUPS.includes(group) ? { classGroup: group } : {};
    const classes = await LiveClass.find(filter).sort({ classGroup: 1, date: 1, startTime: 1 }).lean();

    const [rows, enrolled] = await Promise.all([
      Attendance.find({ liveClassId: { $in: classes.map((c) => c._id) } }).lean(),
      Enrollment.aggregate([{ $group: { _id: "$classGroup", n: { $sum: 1 } } }]),
    ]);
    // present = marked AND stayed long enough (40 of 60 minutes), see classEngine.js
    const cById = new Map(classes.map((c) => [String(c._id), c]));
    const att = [];
    const tally = new Map();
    for (const r of rows) {
      const t = tally.get(String(r.liveClassId)) || { _id: r.liveClassId, joined: 0, present: 0 };
      if (r.joinedAt) t.joined += 1;
      const c = cById.get(String(r.liveClassId));
      if (c && r.markedAt && (new Date() <= endsAt(c) || stayedEnough(c, r))) t.present += 1;
      tally.set(String(r.liveClassId), t);
    }
    tally.forEach((t) => att.push(t));
    const attBy = new Map(att.map((a) => [String(a._id), a]));
    const enBy = new Map(enrolled.map((e) => [e._id, e.n]));
    const now = new Date();

    res.json({
      classes: classes.map((c) => ({
        ...c,
        length: classLengthMin(c),
        ended: now > endsAt(c),
        joined: attBy.get(String(c._id))?.joined || 0,
        present: attBy.get(String(c._id))?.present || 0,
        enrolled: enBy.get(c.classGroup) || 0,
      })),
      // the curriculum topics, so the admin form can fill the topic from the class number
      curriculum: Object.fromEntries(Object.entries(CURRICULUM).map(([g, c]) => [g, c.topics])),
    });
  } catch (err) {
    console.error("live classes list error:", err);
    res.status(500).json({ message: "Could not load the classes." });
  }
};

// POST /api/admin/live/classes
export const createClass = async (req, res) => {
  try {
    const { error, data } = readClass(req.body);
    if (error) return res.status(400).json({ message: error });
    const timeErr = withTimes(data);
    if (timeErr) return res.status(400).json({ message: timeErr });
    if (!data.topic) data.topic = CURRICULUM[data.classGroup]?.topics?.[data.classNo - 1] || "";

    const created = await LiveClass.create(data);
    res.status(201).json(created);
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ message: "This class number is already added for this batch. Please edit it instead." });
    console.error("live class create error:", err);
    res.status(500).json({ message: "Could not save the class." });
  }
};

// PUT /api/admin/live/classes/:id   (also used to add or change the recording link later)
export const updateClass = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Class not found" });
    const current = await LiveClass.findById(req.params.id).lean();
    if (!current) return res.status(404).json({ message: "Class not found" });

    const { error, data } = readClass(req.body, true);
    if (error) return res.status(400).json({ message: error });
    const timeErr = withTimes(data, current);
    if (timeErr) return res.status(400).json({ message: timeErr });

    const updated = await LiveClass.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true });
    res.json(updated);
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ message: "This class number is already added for this batch." });
    console.error("live class update error:", err);
    res.status(500).json({ message: "Could not update the class." });
  }
};

// DELETE /api/admin/live/classes/:id  (only a class nobody has joined yet)
export const deleteClass = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Class not found" });
    const used = await Attendance.exists({ liveClassId: req.params.id });
    if (used) return res.status(409).json({ message: "Students have already joined this class, so it cannot be deleted." });
    await LiveClass.deleteOne({ _id: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    console.error("live class delete error:", err);
    res.status(500).json({ message: "Could not delete the class." });
  }
};

// GET /api/admin/live/classes/:id/attendance
export const classAttendance = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Class not found" });
    const lc = await LiveClass.findById(req.params.id).lean();
    if (!lc) return res.status(404).json({ message: "Class not found" });

    const [enrollments, attendances] = await Promise.all([
      Enrollment.find({ classGroup: lc.classGroup }).select("name email").lean(),
      Attendance.find({ liveClassId: lc._id }).lean(),
    ]);
    const rows = attendanceRows(lc, enrollments, attendances);
    const present = rows.filter((r) => r.status === "Present").length;
    const absent = rows.filter((r) => r.status === "Absent").length;
    const stayed = rows.filter((r) => r.minutes > 0);
    res.json({
      class: { ...lc, length: classLengthMin(lc), starts: startsAt(lc), ends: endsAt(lc) },
      rows,
      summary: {
        enrolled: rows.length,
        present,
        absent,
        notYet: rows.length - present - absent,
        percent: rows.length ? Math.round((present / rows.length) * 100) : 0,
        avgMinutes: stayed.length ? Math.round(stayed.reduce((a, r) => a + r.minutes, 0) / stayed.length) : 0,
      },
    });
  } catch (err) {
    console.error("class attendance error:", err);
    res.status(500).json({ message: "Could not load the attendance." });
  }
};

// GET /api/admin/live/overview?group=3-4   (attendance % per class)
export const overview = async (req, res) => {
  try {
    const group = clean(req.query.group, 10);
    if (!GROUPS.includes(group)) return res.status(400).json({ message: "Please choose a batch." });
    const [classes, enrolled] = await Promise.all([
      LiveClass.find({ classGroup: group }).sort({ classNo: 1 }).lean(),
      Enrollment.countDocuments({ classGroup: group }),
    ]);
    const rows = await Attendance.find({ liveClassId: { $in: classes.map((c) => c._id) }, markedAt: { $ne: null } }).lean();
    const cById = new Map(classes.map((c) => [String(c._id), c]));
    const tally = new Map();
    for (const r of rows) {
      const c = cById.get(String(r.liveClassId));
      if (c && (new Date() <= endsAt(c) || stayedEnough(c, r))) tally.set(String(r.liveClassId), (tally.get(String(r.liveClassId)) || 0) + 1);
    }
    const att = [...tally].map(([id, present]) => ({ _id: id, present }));
    const by = new Map(att.map((a) => [String(a._id), a.present]));
    const now = new Date();
    res.json({
      enrolled,
      classes: classes.map((c) => {
        const present = by.get(String(c._id)) || 0;
        return { id: c._id, classNo: c.classNo, topic: c.topic, date: c.date, ended: now > endsAt(c), present, percent: enrolled ? Math.round((present / enrolled) * 100) : 0 };
      }),
    });
  } catch (err) {
    console.error("overview error:", err);
    res.status(500).json({ message: "Could not load the overview." });
  }
};

// GET /api/admin/live/export.csv?group=3-4   (every class of the batch)
// GET /api/admin/live/export.csv?classId=...  (one class)
// Opens directly in Excel.
export const exportCsv = async (req, res) => {
  try {
    const { classId } = req.query;
    let classes;
    if (classId) {
      if (!isId(classId)) return res.status(404).json({ message: "Class not found" });
      classes = await LiveClass.find({ _id: classId }).lean();
    } else {
      const group = clean(req.query.group, 10);
      if (!GROUPS.includes(group)) return res.status(400).json({ message: "Please choose a batch." });
      classes = await LiveClass.find({ classGroup: group }).sort({ classNo: 1 }).lean();
    }
    if (!classes.length) return res.status(404).json({ message: "There are no classes to export yet." });

    const groups = [...new Set(classes.map((c) => c.classGroup))];
    const [enrollments, attendances] = await Promise.all([
      Enrollment.find({ classGroup: { $in: groups } }).select("name email classGroup").lean(),
      Attendance.find({ liveClassId: { $in: classes.map((c) => c._id) } }).lean(),
    ]);
    const items = classes.map((lc) => ({
      lc,
      enrollments: enrollments.filter((e) => e.classGroup === lc.classGroup),
      attendances: attendances.filter((a) => String(a.liveClassId) === String(lc._id)),
    }));

    const name = classId ? `attendance-grade-${classes[0].classGroup}-class-${classes[0].classNo}` : `attendance-grade-${classes[0].classGroup}`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${name}.csv"`);
    res.send(attendanceCsv(items));
  } catch (err) {
    console.error("attendance export error:", err);
    res.status(500).json({ message: "Could not create the file." });
  }
};