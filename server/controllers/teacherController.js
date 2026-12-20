import crypto from "crypto";
import Teacher from "../model/Teacher.js";
import { TeacherOtp, TeacherSession } from "../model/TeacherAuth.js";
import TeacherBatch from "../model/TeacherBatch.js";
import { TeacherRemark, TeacherFile } from "../model/TeacherNote.js";

// ==========================================
// TEACHER PANEL (Speed Math website)
//
//   POST /api/teacher/otp/send      { email, panel }          -> e-mails a 6-digit code
//   POST /api/teacher/otp/verify    { email, panel, code }    -> teacher: { token, name, email }
//                                                                admin:   { ok, adminUrl }
//   GET  /api/teacher/batches       (header X-Teacher-Token)  -> my batches, classes, class links
//   POST /api/teacher/logout
//   GET/POST/DELETE  /api/teacher/batches/:id/remarks
//   GET/POST/DELETE  /api/teacher/batches/:id/files   (+ /files/:fileId/download)
//
// panel = "teacher" (the teacher must be added by the admin) or
//         "admin"   (only the e-mails in the ADMIN_EMAILS setting may pass; the code goes to that e-mail)
// ==========================================

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ""));

const OTP_MINUTES = 10;
const OTP_MAX_TRIES = 5;
const OTP_RESEND_SECONDS = 30;
const OTP_MAX_PER_HOUR = 5;
const SESSION_DAYS = 30;
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_FILES_PER_BATCH = 100;
const JOIN_MINUTES_BEFORE = 15;

// Ready-made remarks a teacher can tick
export const REMARK_OPTIONS = [
  "Good participation",
  "Very quick at mental math",
  "Great improvement",
  "Needs more practice",
  "Needs extra attention",
  "Struggling with this topic",
  "Many students joined late",
  "Homework not done",
  "Class ended early",
  "Technical problem during class",
];

// File types that are never accepted
const BLOCKED_EXT = /\.(exe|bat|cmd|com|msi|sh|js|mjs|jar|vbs|ps1|scr|dll|apk|html?|php)$/i;

const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const otpSecret = () => process.env.OTP_SECRET || process.env.MAIL_RELAY_SECRET || "bhanzu-otp";
const hashCode = (key, code) => sha(`${code}:${key}:${otpSecret()}`);
const adminEmails = () =>
  String(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

// A small guard per internet address (kept in memory; it resets when the server restarts)
const ipHits = new Map();
const tooManyFromIp = (req) => {
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const list = (ipHits.get(ip) || []).filter((t) => now - t < 3600_000);
  list.push(now);
  ipHits.set(ip, list);
  if (ipHits.size > 5000) ipHits.clear();
  return list.length > 30;
};

// ------------------------------------------
// E-mail the code through the same Google "mail helper" used for the student codes
// ------------------------------------------
const sendCodeMail = async (to, name, code, panel) => {
  const relayUrl = process.env.MAIL_RELAY_URL;
  const relaySecret = process.env.MAIL_RELAY_SECRET;
  const showInLog = process.env.OTP_LOG_CODE === "true" || !relayUrl || !relaySecret;

  // On your own computer (no mail helper set), the code is printed in the server window instead.
  if (showInLog) console.log(`${panel.toUpperCase()} PANEL code for ${to}: ${code}`);
  if (!relayUrl || !relaySecret) return;

  const first = clean(name, 60).split(/\s+/)[0] || "there";
  const where = panel === "admin" ? "the Admin Panel" : "the Teacher Panel";
  try {
    const r = await fetch(relayUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        secret: relaySecret,
        to,
        subject: `Your Bhanzu code is ${code}`,
        body:
          `Hi ${first},\n\n` +
          `Your code to open ${where} on the Bhanzu Speed Math website is:\n\n` +
          `${code}\n\n` +
          `It works for ${OTP_MINUTES} minutes. If you did not ask for it, you can ignore this e-mail.\n\n` +
          `Bhanzu Speed Math`,
        fromName: process.env.MAIL_FROM_NAME || "Bhanzu Speed Math",
        replyTo: process.env.MAIL_REPLY_TO || "",
      }),
      redirect: "follow",
      signal: AbortSignal.timeout(30000),
    });
    const data = await r.json().catch(() => null);
    if (!data?.ok) throw new Error(data?.error || "mail helper did not accept the e-mail");
  } catch (err) {
    console.log("TEACHER PANEL mail error:", err?.message || err);
    if (process.env.OTP_LOG_CODE === "true") return; // testing: the code is in the log
    throw new Error("MAIL_FAILED");
  }
};

const NOT_TEACHER = "This e-mail is not added as a teacher yet. Please ask the admin to add you.";
const NOT_ADMIN = "You can't access the Admin Panel.";

// Who may ask for a code? Returns { name } or { error, status }
const whoMayEnter = async (email, panel) => {
  if (panel === "admin") {
    if (!adminEmails().includes(email)) return { error: NOT_ADMIN, status: 403 };
    return { name: "Admin" };
  }
  const t = await Teacher.findOne({ email, active: true }).lean();
  if (!t) return { error: NOT_TEACHER, status: 404 };
  return { name: t.name };
};

// ==========================================
// POST /api/teacher/otp/send   { email, panel }
// ==========================================
export const sendOtp = async (req, res) => {
  try {
    const email = clean(req.body?.email, 150).toLowerCase();
    const panel = req.body?.panel === "admin" ? "admin" : "teacher";

    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "Please enter a valid email" });
    if (tooManyFromIp(req)) return res.status(429).json({ message: "Too many tries. Please wait a little and try again." });

    const who = await whoMayEnter(email, panel);
    if (who.error) return res.status(who.status).json({ message: who.error });

    const key = `${email}|${panel}`;
    const now = new Date();
    const existing = await TeacherOtp.findOne({ key });

    let windowStart = now;
    let sentCount = 1;
    if (existing) {
      const sinceLast = (now - existing.lastSentAt) / 1000;
      if (sinceLast < OTP_RESEND_SECONDS) {
        return res.status(429).json({ message: `Please wait ${Math.ceil(OTP_RESEND_SECONDS - sinceLast)} seconds before asking for a new code.` });
      }
      if (now - existing.windowStart < 3600_000) {
        if (existing.sentCount >= OTP_MAX_PER_HOUR) {
          return res.status(429).json({ message: "Too many codes asked for this e-mail. Please try again in an hour." });
        }
        windowStart = existing.windowStart;
        sentCount = existing.sentCount + 1;
      }
    }

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");

    await TeacherOtp.findOneAndUpdate(
      { key },
      {
        key,
        email,
        panel,
        name: who.name,
        codeHash: hashCode(key, code),
        attempts: 0,
        expiresAt: new Date(now.getTime() + OTP_MINUTES * 60_000),
        lastSentAt: now,
        windowStart,
        sentCount,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    try {
      await sendCodeMail(email, who.name, code, panel);
    } catch {
      await TeacherOtp.deleteOne({ key });
      return res.status(502).json({ message: "We could not send the e-mail right now. Please try again in a minute." });
    }

    res.json({ ok: true, minutes: OTP_MINUTES });
  } catch (err) {
    console.error("teacher send otp error:", err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};

// ==========================================
// POST /api/teacher/otp/verify   { email, panel, code }
// ==========================================
export const verifyOtp = async (req, res) => {
  try {
    const email = clean(req.body?.email, 150).toLowerCase();
    const panel = req.body?.panel === "admin" ? "admin" : "teacher";
    const code = clean(req.body?.code, 10).replace(/\s+/g, "");

    if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: "Please enter the 6-digit code" });
    }

    const key = `${email}|${panel}`;
    const row = await TeacherOtp.findOne({ key });
    if (!row || row.expiresAt < new Date()) {
      return res.status(400).json({ message: "This code has expired. Please ask for a new one." });
    }
    if (row.attempts >= OTP_MAX_TRIES) {
      await TeacherOtp.deleteOne({ key });
      return res.status(429).json({ message: "Too many wrong tries. Please ask for a new code." });
    }

    const a = Buffer.from(hashCode(key, code));
    const b = Buffer.from(row.codeHash);
    const same = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!same) {
      row.attempts += 1;
      await row.save();
      const left = OTP_MAX_TRIES - row.attempts;
      return res.status(400).json({
        message: left > 0 ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Please ask for a new code.",
      });
    }

    await TeacherOtp.deleteOne({ key });

    // check once more that this e-mail is still allowed in
    const who = await whoMayEnter(email, panel);
    if (who.error) return res.status(who.status).json({ message: who.error });

    // Admin Panel: the e-mail is proven, so the website may open the admin page
    if (panel === "admin") {
      return res.json({ ok: true, panel: "admin", adminUrl: process.env.ADMIN_PANEL_URL || "" });
    }

    const teacher = await Teacher.findOne({ email, active: true });
    const token = crypto.randomBytes(32).toString("hex");
    await TeacherSession.create({
      tokenHash: sha(token),
      teacherId: teacher._id,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86400_000),
    });

    res.json({ ok: true, panel: "teacher", token, name: teacher.name, email });
  } catch (err) {
    console.error("teacher verify otp error:", err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};

// ==========================================
// Who is asking? (header X-Teacher-Token)
// ==========================================
export const teacherAuth = async (req, res, next) => {
  try {
    const token = clean(req.headers["x-teacher-token"], 200);
    if (!/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ message: "Please sign in again." });

    const session = await TeacherSession.findOne({ tokenHash: sha(token), expiresAt: { $gt: new Date() } });
    if (!session) return res.status(401).json({ message: "Please sign in again." });

    const teacher = await Teacher.findOne({ _id: session.teacherId, active: true }).lean();
    if (!teacher) return res.status(401).json({ message: "Please sign in again." });

    req.teacher = { id: teacher._id, name: teacher.name, email: teacher.email, sessionId: session._id };
    TeacherSession.updateOne({ _id: session._id }, { $set: { lastSeenAt: new Date() } }).catch(() => {});
    next();
  } catch (err) {
    console.error("teacher auth error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

export const logout = async (req, res) => {
  try {
    await TeacherSession.deleteOne({ _id: req.teacher.sessionId });
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
};

// ==========================================
// MY BATCHES
// ==========================================
const startOf = (c) => new Date(`${c.date}T${c.startTime}:00+05:30`); // times are Indian time
const endOf = (c) => new Date(`${c.date}T${c.endTime}:00+05:30`);

const classView = (c, now) => {
  const s = startOf(c);
  const e = endOf(c);
  const status = now > e ? "ended" : now >= s ? "live" : "upcoming";
  const joinable = !!c.liveUrl && now >= new Date(s.getTime() - JOIN_MINUTES_BEFORE * 60000) && now <= e;
  return {
    id: String(c._id),
    classNo: c.classNo,
    topic: c.topic || "",
    date: c.date,
    startTime: c.startTime,
    endTime: c.endTime,
    status,
    hasLink: !!c.liveUrl,
    joinable,
    joinUrl: joinable ? c.liveUrl : "", // the link is shown only when the teacher can join
    recordingUrl: c.recordingUrl || "",
  };
};

// GET /api/teacher/batches
export const getBatches = async (req, res) => {
  try {
    const rows = await TeacherBatch.find({ teacherIds: req.teacher.id }).sort({ name: 1 }).lean();
    const now = new Date();
    const batches = rows.map((b) => {
      const classes = [...(b.classes || [])]
        .sort((x, y) => startOf(x) - startOf(y))
        .map((c) => classView(c, now));
      return {
        id: String(b._id),
        name: b.name,
        classGroup: b.classGroup,
        classes,
        next: classes.find((c) => c.status !== "ended") || null,
      };
    });
    res.json({ name: req.teacher.name, email: req.teacher.email, batches, remarkOptions: REMARK_OPTIONS });
  } catch (err) {
    console.error("teacher batches error:", err);
    res.status(500).json({ message: "Could not load your batches. Please try again." });
  }
};

// The batch must be one of this teacher's own batches
const loadBatch = async (req, res) => {
  const { id } = req.params;
  if (!isId(id)) {
    res.status(404).json({ message: "Batch not found" });
    return null;
  }
  const batch = await TeacherBatch.findOne({ _id: id, teacherIds: req.teacher.id }).lean();
  if (!batch) {
    res.status(404).json({ message: "Batch not found" });
    return null;
  }
  return batch;
};

// ==========================================
// REMARKS
// ==========================================
const remarkView = (r) => ({
  id: String(r._id),
  classId: r.classId || "",
  classNo: r.classNo ?? null,
  text: r.text || "",
  options: r.options || [],
  createdAt: r.createdAt,
});

export const listRemarks = async (req, res) => {
  try {
    const batch = await loadBatch(req, res);
    if (!batch) return;
    const rows = await TeacherRemark.find({ batchId: batch._id, teacherId: req.teacher.id }).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ remarks: rows.map(remarkView) });
  } catch (err) {
    console.error("list remarks error:", err);
    res.status(500).json({ message: "Could not load the remarks." });
  }
};

export const addRemark = async (req, res) => {
  try {
    const batch = await loadBatch(req, res);
    if (!batch) return;

    const text = clean(req.body?.text, 1500);
    const options = (Array.isArray(req.body?.options) ? req.body.options : []).filter((o) => REMARK_OPTIONS.includes(o)).slice(0, 10);
    if (!text && !options.length) return res.status(400).json({ message: "Please write a remark or pick at least one option." });

    let classId = "";
    let classNo = null;
    if (req.body?.classId) {
      const c = (batch.classes || []).find((x) => String(x._id) === String(req.body.classId));
      if (!c) return res.status(400).json({ message: "That class is not in this batch." });
      classId = String(c._id);
      classNo = c.classNo;
    }

    const row = await TeacherRemark.create({ batchId: batch._id, teacherId: req.teacher.id, classId, classNo, text, options });
    res.json({ remark: remarkView(row.toObject()) });
  } catch (err) {
    console.error("add remark error:", err);
    res.status(500).json({ message: "Could not save the remark." });
  }
};

export const deleteRemark = async (req, res) => {
  try {
    const batch = await loadBatch(req, res);
    if (!batch) return;
    if (!isId(req.params.remarkId)) return res.status(404).json({ message: "Remark not found" });
    await TeacherRemark.deleteOne({ _id: req.params.remarkId, batchId: batch._id, teacherId: req.teacher.id });
    res.json({ ok: true });
  } catch (err) {
    console.error("delete remark error:", err);
    res.status(500).json({ message: "Could not delete the remark." });
  }
};

// ==========================================
// LESSON FILES (Word, PDF, CSV, any file up to 10 MB)
// ==========================================
const fileView = (f, mine) => ({
  id: String(f._id),
  name: f.name,
  size: f.size,
  mimeType: f.mimeType,
  createdAt: f.createdAt,
  mine,
});

export const listFiles = async (req, res) => {
  try {
    const batch = await loadBatch(req, res);
    if (!batch) return;
    const rows = await TeacherFile.find({ batchId: batch._id }).select("-data").sort({ createdAt: -1 }).lean();
    res.json({ files: rows.map((f) => fileView(f, String(f.teacherId) === String(req.teacher.id))) });
  } catch (err) {
    console.error("list files error:", err);
    res.status(500).json({ message: "Could not load the files." });
  }
};

// POST /api/teacher/batches/:id/files   { name, mimeType, dataBase64 }
export const uploadFile = async (req, res) => {
  try {
    const batch = await loadBatch(req, res);
    if (!batch) return;

    const name = clean(req.body?.name, 150).replace(/[\\/:*?"<>|]+/g, "_");
    const b64 = String(req.body?.dataBase64 || "").replace(/^data:[^;]*;base64,/, "");
    if (!name || !b64) return res.status(400).json({ message: "Please choose a file." });
    if (BLOCKED_EXT.test(name)) return res.status(400).json({ message: "This type of file is not allowed. Please upload a Word, PDF, Excel, CSV, PowerPoint, text or image file." });

    const data = Buffer.from(b64, "base64");
    if (!data.length) return res.status(400).json({ message: "The file looks empty." });
    if (data.length > MAX_FILE_BYTES) return res.status(400).json({ message: "This file is bigger than 10 MB. Please upload a smaller one." });

    const count = await TeacherFile.countDocuments({ batchId: batch._id });
    if (count >= MAX_FILES_PER_BATCH) return res.status(400).json({ message: "This batch already has the maximum number of files. Please delete some old ones." });

    const row = await TeacherFile.create({
      batchId: batch._id,
      teacherId: req.teacher.id,
      name,
      mimeType: clean(req.body?.mimeType, 100) || "application/octet-stream",
      size: data.length,
      data,
    });
    res.json({ file: fileView(row.toObject(), true) });
  } catch (err) {
    console.error("upload file error:", err);
    res.status(500).json({ message: "Could not upload the file. Please try again." });
  }
};

export const downloadFile = async (req, res) => {
  try {
    const batch = await loadBatch(req, res);
    if (!batch) return;
    if (!isId(req.params.fileId)) return res.status(404).json({ message: "File not found" });
    const f = await TeacherFile.findOne({ _id: req.params.fileId, batchId: batch._id });
    if (!f) return res.status(404).json({ message: "File not found" });
    res.setHeader("Content-Type", f.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.send(f.data);
  } catch (err) {
    console.error("download file error:", err);
    res.status(500).json({ message: "Could not download the file." });
  }
};

export const deleteFile = async (req, res) => {
  try {
    const batch = await loadBatch(req, res);
    if (!batch) return;
    if (!isId(req.params.fileId)) return res.status(404).json({ message: "File not found" });
    await TeacherFile.deleteOne({ _id: req.params.fileId, batchId: batch._id, teacherId: req.teacher.id });
    res.json({ ok: true });
  } catch (err) {
    console.error("delete file error:", err);
    res.status(500).json({ message: "Could not delete the file." });
  }
};