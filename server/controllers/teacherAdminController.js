import Teacher from "../model/Teacher.js";
import { TeacherSession } from "../model/TeacherAuth.js";
import TeacherBatch from "../model/TeacherBatch.js";
import { TeacherRemark, TeacherFile } from "../model/TeacherNote.js";

// ==========================================
// ADMIN: teachers, batches and the class link of every batch class
//   GET/POST          /api/admin/teachers
//   PUT/DELETE        /api/admin/teachers/:id
//   GET/POST          /api/admin/teachers/batches
//   PUT/DELETE        /api/admin/teachers/batches/:id
//   POST              /api/admin/teachers/batches/:id/classes
//   PUT/DELETE        /api/admin/teachers/batches/:id/classes/:classId
//   GET               /api/admin/teachers/batches/:id/notes   (remarks + files of the batch)
// ==========================================

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const GROUPS = ["1-2", "3-4", "5-7"];
const clean = (v, max = 150) => String(v ?? "").trim().slice(0, max);
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ""));
const okUrl = (u) => !u || /^https?:\/\/\S+$/i.test(u);

// ---------------- teachers ----------------
export const listTeachers = async (req, res) => {
  try {
    const [teachers, batches] = await Promise.all([Teacher.find().sort({ name: 1 }).lean(), TeacherBatch.find().select("name teacherIds").lean()]);
    res.json({
      teachers: teachers.map((t) => ({
        id: String(t._id),
        name: t.name,
        email: t.email,
        active: t.active,
        batches: batches.filter((b) => (b.teacherIds || []).some((x) => String(x) === String(t._id))).map((b) => ({ id: String(b._id), name: b.name })),
      })),
    });
  } catch (err) {
    console.error("list teachers error:", err);
    res.status(500).json({ message: "Could not load the teachers" });
  }
};

export const createTeacher = async (req, res) => {
  try {
    const name = clean(req.body?.name, 80);
    const email = clean(req.body?.email).toLowerCase();
    if (name.length < 2) return res.status(400).json({ message: "Please enter the teacher's name" });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "Please enter a valid e-mail" });
    if (await Teacher.findOne({ email }).lean()) return res.status(409).json({ message: "A teacher with this e-mail already exists" });
    const t = await Teacher.create({ name, email });
    res.json({ teacher: { id: String(t._id), name: t.name, email: t.email, active: t.active, batches: [] } });
  } catch (err) {
    console.error("create teacher error:", err);
    res.status(500).json({ message: "Could not add the teacher" });
  }
};

export const updateTeacher = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Teacher not found" });
    const set = {};
    if (req.body?.name !== undefined) {
      const name = clean(req.body.name, 80);
      if (name.length < 2) return res.status(400).json({ message: "Please enter the teacher's name" });
      set.name = name;
    }
    if (req.body?.active !== undefined) set.active = !!req.body.active;
    const t = await Teacher.findByIdAndUpdate(req.params.id, { $set: set }, { new: true });
    if (!t) return res.status(404).json({ message: "Teacher not found" });
    if (set.active === false) await TeacherSession.deleteMany({ teacherId: t._id }); // sign them out
    res.json({ ok: true });
  } catch (err) {
    console.error("update teacher error:", err);
    res.status(500).json({ message: "Could not update the teacher" });
  }
};

export const deleteTeacher = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Teacher not found" });
    await Teacher.deleteOne({ _id: req.params.id });
    await TeacherSession.deleteMany({ teacherId: req.params.id });
    await TeacherBatch.updateMany({ teacherIds: req.params.id }, { $pull: { teacherIds: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    console.error("delete teacher error:", err);
    res.status(500).json({ message: "Could not delete the teacher" });
  }
};

// ---------------- batches ----------------
const batchView = (b, teacherMap) => ({
  id: String(b._id),
  name: b.name,
  classGroup: b.classGroup,
  teacherIds: (b.teacherIds || []).map(String),
  teachers: (b.teacherIds || []).map((id) => teacherMap.get(String(id))).filter(Boolean),
  classes: [...(b.classes || [])]
    .sort((x, y) => `${x.date}${x.startTime}`.localeCompare(`${y.date}${y.startTime}`))
    .map((c) => ({
      id: String(c._id),
      classNo: c.classNo,
      topic: c.topic || "",
      date: c.date,
      startTime: c.startTime,
      endTime: c.endTime,
      liveUrl: c.liveUrl || "",
      recordingUrl: c.recordingUrl || "",
    })),
});

const teacherMapOf = async () => {
  const all = await Teacher.find().select("name email").lean();
  return new Map(all.map((t) => [String(t._id), { id: String(t._id), name: t.name, email: t.email }]));
};

// keep only real teacher ids
const validTeacherIds = async (ids) => {
  const list = (Array.isArray(ids) ? ids : []).filter(isId);
  if (!list.length) return [];
  const found = await Teacher.find({ _id: { $in: list } }).select("_id").lean();
  return found.map((t) => t._id);
};

export const listBatches = async (req, res) => {
  try {
    const [rows, map] = await Promise.all([TeacherBatch.find().sort({ name: 1 }).lean(), teacherMapOf()]);
    res.json({ batches: rows.map((b) => batchView(b, map)) });
  } catch (err) {
    console.error("list batches error:", err);
    res.status(500).json({ message: "Could not load the batches" });
  }
};

export const createBatch = async (req, res) => {
  try {
    const name = clean(req.body?.name, 60);
    const classGroup = clean(req.body?.classGroup, 10);
    if (name.length < 2) return res.status(400).json({ message: "Please enter the batch name" });
    if (!GROUPS.includes(classGroup)) return res.status(400).json({ message: "Please choose the class group" });
    const teacherIds = await validTeacherIds(req.body?.teacherIds);
    const b = await TeacherBatch.create({ name, classGroup, teacherIds });
    res.json({ id: String(b._id) });
  } catch (err) {
    console.error("create batch error:", err);
    res.status(500).json({ message: "Could not create the batch" });
  }
};

export const updateBatch = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Batch not found" });
    const set = {};
    if (req.body?.name !== undefined) {
      const name = clean(req.body.name, 60);
      if (name.length < 2) return res.status(400).json({ message: "Please enter the batch name" });
      set.name = name;
    }
    if (req.body?.classGroup !== undefined) {
      if (!GROUPS.includes(req.body.classGroup)) return res.status(400).json({ message: "Please choose the class group" });
      set.classGroup = req.body.classGroup;
    }
    if (req.body?.teacherIds !== undefined) set.teacherIds = await validTeacherIds(req.body.teacherIds);
    const b = await TeacherBatch.findByIdAndUpdate(req.params.id, { $set: set }, { new: true });
    if (!b) return res.status(404).json({ message: "Batch not found" });
    res.json({ ok: true });
  } catch (err) {
    console.error("update batch error:", err);
    res.status(500).json({ message: "Could not update the batch" });
  }
};

export const deleteBatch = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Batch not found" });
    await TeacherBatch.deleteOne({ _id: req.params.id });
    await TeacherRemark.deleteMany({ batchId: req.params.id });
    await TeacherFile.deleteMany({ batchId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    console.error("delete batch error:", err);
    res.status(500).json({ message: "Could not delete the batch" });
  }
};

// ---------------- classes of a batch (with the batch's own class link) ----------------
const readClass = (body) => {
  const c = {
    classNo: Number(body?.classNo),
    topic: clean(body?.topic, 200),
    date: clean(body?.date, 10),
    startTime: clean(body?.startTime, 5),
    endTime: clean(body?.endTime, 5),
    liveUrl: clean(body?.liveUrl, 500),
    recordingUrl: clean(body?.recordingUrl, 500),
  };
  if (!Number.isInteger(c.classNo) || c.classNo < 1) return { error: "Please enter the class number" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return { error: "Please choose the date" };
  if (!/^\d{2}:\d{2}$/.test(c.startTime) || !/^\d{2}:\d{2}$/.test(c.endTime)) return { error: "Please choose the start and end time" };
  if (c.endTime <= c.startTime) return { error: "The end time must be after the start time" };
  if (!okUrl(c.liveUrl) || !okUrl(c.recordingUrl)) return { error: "Links must start with https://" };
  return { c };
};

export const addClass = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Batch not found" });
    const { c, error } = readClass(req.body);
    if (error) return res.status(400).json({ message: error });
    const b = await TeacherBatch.findById(req.params.id);
    if (!b) return res.status(404).json({ message: "Batch not found" });
    if (b.classes.some((x) => x.classNo === c.classNo)) return res.status(409).json({ message: `Class ${c.classNo} is already added to this batch` });
    b.classes.push(c);
    await b.save();
    res.json({ ok: true });
  } catch (err) {
    console.error("add batch class error:", err);
    res.status(500).json({ message: "Could not add the class" });
  }
};

export const updateClass = async (req, res) => {
  try {
    const { id, classId } = req.params;
    if (!isId(id) || !isId(classId)) return res.status(404).json({ message: "Class not found" });
    const b = await TeacherBatch.findById(id);
    const cls = b?.classes.id(classId);
    if (!cls) return res.status(404).json({ message: "Class not found" });

    // a partial change (only the links) is allowed, so merge with the old values first
    const merged = { classNo: cls.classNo, topic: cls.topic, date: cls.date, startTime: cls.startTime, endTime: cls.endTime, liveUrl: cls.liveUrl, recordingUrl: cls.recordingUrl, ...req.body };
    const { c, error } = readClass(merged);
    if (error) return res.status(400).json({ message: error });
    if (b.classes.some((x) => String(x._id) !== classId && x.classNo === c.classNo)) return res.status(409).json({ message: `Class ${c.classNo} is already added to this batch` });

    Object.assign(cls, c);
    await b.save();
    res.json({ ok: true });
  } catch (err) {
    console.error("update batch class error:", err);
    res.status(500).json({ message: "Could not update the class" });
  }
};

export const deleteClass = async (req, res) => {
  try {
    const { id, classId } = req.params;
    if (!isId(id) || !isId(classId)) return res.status(404).json({ message: "Class not found" });
    await TeacherBatch.updateOne({ _id: id }, { $pull: { classes: { _id: classId } } });
    res.json({ ok: true });
  } catch (err) {
    console.error("delete batch class error:", err);
    res.status(500).json({ message: "Could not delete the class" });
  }
};

// ---------------- what the teachers wrote / uploaded ----------------
export const batchNotes = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Batch not found" });
    const [remarks, files, map] = await Promise.all([
      TeacherRemark.find({ batchId: req.params.id }).sort({ createdAt: -1 }).limit(200).lean(),
      TeacherFile.find({ batchId: req.params.id }).select("-data").sort({ createdAt: -1 }).lean(),
      teacherMapOf(),
    ]);
    res.json({
      remarks: remarks.map((r) => ({ id: String(r._id), teacher: map.get(String(r.teacherId))?.name || "—", classNo: r.classNo, text: r.text, options: r.options, createdAt: r.createdAt })),
      files: files.map((f) => ({ id: String(f._id), teacher: map.get(String(f.teacherId))?.name || "—", name: f.name, size: f.size, createdAt: f.createdAt })),
    });
  } catch (err) {
    console.error("batch notes error:", err);
    res.status(500).json({ message: "Could not load the remarks and files" });
  }
};