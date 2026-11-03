import Enrollment from "../model/Enrollment.js";
import LiveClass from "../model/LiveClass.js";
import Attendance from "../model/Attendance.js";
import ActivityDay from "../model/ActivityDay.js";
import Certificate from "../model/Certificate.js";
import Result from "../model/Result.js";
import ModuleScore from "../model/ModuleScore.js";
import ReportLog from "../model/ReportLog.js";
import { buildClasses } from "../utils/classEngine.js";
import { computeStreak, istDay } from "../utils/streaks.js";
import { moduleListFor, moduleReport, reportEmail } from "../utils/parentReport.js";
import { sendMail } from "../utils/mailer.js";
import WorksheetSubmission from "../model/WorksheetSubmission.js";
import { moduleWorksheetCounts } from "../utils/worksheets.js";
import { CURRICULUM } from "../utils/curriculum.js";
import { findLevelResult, normName } from "../utils/levelResult.js";

const GROUPS = ["1-2", "3-4", "5-7"];
const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pctOf = (r) => {
  const total = Number(r?.totalQuestions) || 0;
  return total ? Math.round(((Number(r.correct) || 0) / total) * 100) : Number.isFinite(Number(r?.accuracy)) ? Number(r.accuracy) : null;
};

// ------------------------------------------
// Everything about one child for the PARENT dashboard (also used by the e-mail).
// ------------------------------------------
export const loadChild = async (enrollment) => {
  const email = enrollment.email;
  const [liveClasses, attendances, test, scores, days, certs, wsSubs] = await Promise.all([
    LiveClass.find({ classGroup: enrollment.classGroup }).lean(),
    Attendance.find({ email }).lean(),
    findLevelResult(enrollment),
    ModuleScore.find({ email }).lean(),
    ActivityDay.find({ email }).select("day").lean(),
    Certificate.find({ email }).sort({ issuedAt: -1 }).lean(),
    WorksheetSubmission.find({ email }).select("worksheetId").lean(),
  ]);
  const wsCounts = moduleWorksheetCounts(enrollment.classGroup, new Set(wsSubs.map((x) => x.worksheetId)), CURRICULUM);
  const classes = buildClasses(enrollment.classGroup, liveClasses, attendances);
  const dayset = new Set(days.map((d) => d.day));
  attendances.forEach((a) => { if (a.joinedAt) dayset.add(istDay(a.joinedAt)); if (a.markedAt) dayset.add(istDay(a.markedAt)); });
  const streak = computeStreak([...dayset], istDay());
  const before = test ? pctOf(test) : null;
  const afterBy = new Map(scores.map((s) => [s.module, s.percent]));
  const student = { name: enrollment.name, email, classGroup: enrollment.classGroup };
  const modules = classes
    ? classes.modules
        .map((m) => moduleReport({ student, classes, moduleNum: m.num, before, after: afterBy.has(m.num) ? afterBy.get(m.num) : null, worksheets: wsCounts.get(m.num) || null, streak }))
        .filter((r) => r && r.attendance.held > 0) // modules that have started
    : [];
  return {
    id: String(enrollment._id),
    name: enrollment.name,
    email,
    classGroup: enrollment.classGroup,
    attendancePercent: classes?.attendancePercent ?? 0,
    attended: classes?.attended ?? 0,
    held: classes?.heldSessions ?? 0,
    totalSessions: classes?.totalSessions ?? 0,
    streak: { current: streak.current, best: streak.best },
    before,
    modules,
    certificates: certs.map((c) => ({ id: String(c._id), kind: c.kind, title: c.title, name: c.name, number: c.number, issuedAt: c.issuedAt, classGroup: c.classGroup })),
    recent: classes ? classes.sessions.filter((s) => s.scheduled && s.ended).slice(-5).reverse().map((s) => ({ n: s.n, topic: s.topic, date: s.date, status: s.status, minutes: s.minutes || 0, tooShort: !!s.tooShort })) : [],
  };
};

// All the data the report needs for one student + module (admin side)
const reportFor = async (enrollment, moduleNum) => {
  const child = await loadChild(enrollment);
  return { child, report: child.modules.find((m) => m.module.num === moduleNum) || null };
};

// ==========================================
// ADMIN: GET /api/admin/live/parent-reports?group=3-4&module=2
// ==========================================
export const listParentReports = async (req, res) => {
  try {
    const group = clean(req.query.group, 10);
    const moduleNum = Number(req.query.module);
    if (!GROUPS.includes(group)) return res.status(400).json({ message: "Please choose a batch." });
    const modules = moduleListFor(group);
    if (!modules.some((m) => m.num === moduleNum)) return res.json({ modules, rows: [] });

    const enrollments = await Enrollment.find({ classGroup: group }).sort({ name: 1 }).lean();
    const emails = enrollments.map((e) => e.email);
    const [liveClasses, attendances, scores, logs, results, wsAll] = await Promise.all([
      LiveClass.find({ classGroup: group }).lean(),
      Attendance.find({ email: { $in: emails } }).lean(),
      ModuleScore.find({ email: { $in: emails }, module: moduleNum }).lean(),
      ReportLog.find({ email: { $in: emails }, module: moduleNum, ok: true }).sort({ createdAt: -1 }).lean(),
      Result.find({ email: { $regex: new RegExp(`^(${[...new Set(enrollments.flatMap((e) => [e.email, e.parentEmail]).filter(Boolean))].map(escapeRegex).join("|")})$`, "i") } }).sort({ createdAt: -1 }).lean(),
      WorksheetSubmission.find({ email: { $in: emails } }).select("email worksheetId").lean(),
    ]);
    const wsBy = new Map();
    wsAll.forEach((x) => (wsBy.get(x.email) || wsBy.set(x.email, new Set()).get(x.email)).add(x.worksheetId));
    const attBy = new Map();
    attendances.forEach((a) => (attBy.get(a.email) || attBy.set(a.email, []).get(a.email)).push(a));
    const scoreBy = new Map(scores.map((s) => [s.email, s.percent]));
    const sentBy = new Map();
    logs.forEach((l) => !sentBy.has(l.email) && sentBy.set(l.email, l.createdAt));
    // the level test of each child: parent's e-mail (or the old student e-mail) AND the same child name
    const testBy = new Map();
    enrollments.forEach((e) => {
      const mails = [e.parentEmail, e.email].filter(Boolean).map((m) => m.toLowerCase());
      const mine = results.filter((r) => mails.includes(String(r.email).toLowerCase()));
      const hit = mine.find((r) => normName(r.studentName) === normName(e.name)) || mine.find((r) => String(r.email).toLowerCase() === e.email) || null;
      if (hit) testBy.set(e.email, hit);
    });

    const rows = enrollments.map((e) => {
      const classes = buildClasses(group, liveClasses, attBy.get(e.email) || []);
      const before = testBy.has(e.email) ? pctOf(testBy.get(e.email)) : null;
      const after = scoreBy.has(e.email) ? scoreBy.get(e.email) : null;
      const wsc = moduleWorksheetCounts(group, wsBy.get(e.email) || new Set(), CURRICULUM).get(moduleNum) || null;
      const rep = classes ? moduleReport({ student: e, classes, moduleNum, before, after, worksheets: wsc }) : null;
      return {
        id: String(e._id),
        name: e.name,
        email: e.email,
        parentEmail: e.parentEmail || "",
        present: rep?.attendance.present ?? 0,
        held: rep?.attendance.held ?? 0,
        total: rep?.attendance.total ?? 0,
        worksheets: wsc,
        before,
        after,
        delta: rep?.delta ?? null,
        sentAt: sentBy.get(e.email) || null,
        ready: !!(e.parentEmail && rep && rep.attendance.held > 0 && after !== null),
        reason: !e.parentEmail ? "No parent email" : !rep || rep.attendance.held === 0 ? "No class held yet" : after === null ? "Enter the module score" : "",
      };
    });
    res.json({ modules, rows });
  } catch (err) {
    console.error("parent reports list error:", err);
    res.status(500).json({ message: "Could not load the parent reports." });
  }
};

// PUT /api/admin/live/parent-reports/score   { email, module, percent }
export const saveModuleScore = async (req, res) => {
  try {
    const email = clean(req.body?.email, 150).toLowerCase();
    const moduleNum = Number(req.body?.module);
    const percent = Number(req.body?.percent);
    if (!EMAIL_RE.test(email) || !Number.isInteger(moduleNum)) return res.status(400).json({ message: "Student or module missing." });
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return res.status(400).json({ message: "Score must be between 0 and 100." });
    if (!(await Enrollment.exists({ email }))) return res.status(404).json({ message: "Student not found." });
    await ModuleScore.updateOne({ email, module: moduleNum }, { $set: { percent: Math.round(percent) } }, { upsert: true });
    res.json({ ok: true });
  } catch (err) {
    console.error("save module score error:", err);
    res.status(500).json({ message: "Could not save the score." });
  }
};

const findFor = async (emailRaw, moduleRaw) => {
  const email = clean(emailRaw, 150).toLowerCase();
  const moduleNum = Number(moduleRaw);
  const enrollment = EMAIL_RE.test(email) ? await Enrollment.findOne({ email }).lean() : null;
  return { enrollment, moduleNum };
};

// GET /api/admin/live/parent-reports/preview?email=&module=
export const previewReport = async (req, res) => {
  try {
    const { enrollment, moduleNum } = await findFor(req.query.email, req.query.module);
    if (!enrollment) return res.status(404).json({ message: "Student not found." });
    const { report } = await reportFor(enrollment, moduleNum);
    if (!report) return res.status(400).json({ message: "No class has been held in this module yet." });
    const mail = reportEmail(report);
    res.json({ to: enrollment.parentEmail || "", ...mail, report });
  } catch (err) {
    console.error("preview report error:", err);
    res.status(500).json({ message: "Could not build the report." });
  }
};

const sendOne = async (enrollment, moduleNum) => {
  if (!enrollment.parentEmail) return { ok: false, error: "No parent email" };
  const { report } = await reportFor(enrollment, moduleNum);
  if (!report || report.attendance.held === 0) return { ok: false, error: "No class held yet" };
  if (report.after === null) return { ok: false, error: "Module score not entered" };
  const mail = reportEmail(report);
  try {
    await sendMail({ to: enrollment.parentEmail, ...mail });
    await ReportLog.create({ email: enrollment.email, parentEmail: enrollment.parentEmail, module: moduleNum, ok: true });
    return { ok: true };
  } catch (e) {
    await ReportLog.create({ email: enrollment.email, parentEmail: enrollment.parentEmail, module: moduleNum, ok: false, error: String(e?.message || e).slice(0, 200) });
    return { ok: false, error: "The e-mail could not be sent" };
  }
};

// POST /api/admin/live/parent-reports/send   { email, module }
export const sendReport = async (req, res) => {
  try {
    const { enrollment, moduleNum } = await findFor(req.body?.email, req.body?.module);
    if (!enrollment) return res.status(404).json({ message: "Student not found." });
    const r = await sendOne(enrollment, moduleNum);
    if (!r.ok) return res.status(400).json({ message: r.error });
    res.json({ ok: true });
  } catch (err) {
    console.error("send report error:", err);
    res.status(500).json({ message: "Could not send the report." });
  }
};

// POST /api/admin/live/parent-reports/send-all   { group, module }
// Sends to every student who is ready and has not been sent this module's report yet.
export const sendAllReports = async (req, res) => {
  try {
    const group = clean(req.body?.group, 10);
    const moduleNum = Number(req.body?.module);
    if (!GROUPS.includes(group) || !Number.isInteger(moduleNum)) return res.status(400).json({ message: "Please choose a batch and a module." });
    const enrollments = await Enrollment.find({ classGroup: group, parentEmail: { $ne: "" } }).lean();
    const already = new Set((await ReportLog.find({ email: { $in: enrollments.map((e) => e.email) }, module: moduleNum, ok: true }).select("email").lean()).map((l) => l.email));
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (const e of enrollments) {
      if (already.has(e.email)) { skipped += 1; continue; }
      const r = await sendOne(e, moduleNum);
      if (r.ok) sent += 1;
      else if (r.error === "The e-mail could not be sent") failed += 1;
      else skipped += 1;
    }
    res.json({ sent, skipped, failed });
  } catch (err) {
    console.error("send all reports error:", err);
    res.status(500).json({ message: "Could not send the reports." });
  }
};