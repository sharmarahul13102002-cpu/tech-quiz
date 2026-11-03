import crypto from "crypto";
import StudentOtp from "../model/StudentOtp.js";
import StudentSession from "../model/StudentSession.js";
import Enrollment from "../model/Enrollment.js";
import GameLead from "../model/GameLead.js";
import GamePlay from "../model/GamePlay.js";
import Result from "../model/Result.js";
import LiveClass from "../model/LiveClass.js";
import Attendance from "../model/Attendance.js";
import { buildClasses, canJoin, canMark, endsAt, minutesIn } from "../utils/classEngine.js";
import Quiz from "../model/Quiz.js";
import ActivityDay from "../model/ActivityDay.js";
import { loadChild } from "./parentController.js";
import WorksheetSubmission from "../model/WorksheetSubmission.js";
import { moduleWorksheetCounts } from "../utils/worksheets.js";
import { CURRICULUM } from "../utils/curriculum.js";
import Certificate from "../model/Certificate.js";
import { computeStreak, earnedCertificates, istDay, newCertNumber, streakBadges } from "../utils/streaks.js";
import { PLANS } from "./enrollmentController.js";
import { normNo } from "../utils/enrollmentTools.js";
import { findLevelResult, normName } from "../utils/levelResult.js";
import { markEachQuestion, topicScores } from "../utils/studentMarks.js";

// ==========================================
// "MY ACTIVITY" for students (Speed Math website)
//
//   POST /api/student/otp/send     { name, email }  -> e-mails a 6-digit code
//   POST /api/student/otp/verify   { email, code }  -> { token, name, email }
//   GET  /api/student/activity     (header X-Student-Token)  -> everything the student did
//   POST /api/student/logout       (header X-Student-Token)
//
// No phone number is used. The e-mail inbox is the proof: only the person who
// can read the e-mail can open the page.
// ==========================================

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const OTP_MINUTES = 10;
const OTP_MAX_TRIES = 5;
const OTP_RESEND_SECONDS = 30;
const OTP_MAX_PER_HOUR = 5;
const SESSION_DAYS = 30;
const FREE_PLAYS = Number(process.env.GAMES_FREE_PLAYS) || 5;

const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const otpSecret = () => process.env.OTP_SECRET || process.env.MAIL_RELAY_SECRET || "bhanzu-otp";
const hashCode = (email, code) => sha(`${code}:${email}:${otpSecret()}`);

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
// E-mail the code through the same Google "mail helper" used for report cards
// ------------------------------------------
const sendCodeMail = async (to, name, code) => {
  const relayUrl = process.env.MAIL_RELAY_URL;
  const relaySecret = process.env.MAIL_RELAY_SECRET;
  const showInLog = process.env.OTP_LOG_CODE === "true" || !relayUrl || !relaySecret;

  // On your own computer (no mail helper set), the code is printed in the server window instead.
  if (showInLog) console.log(`STUDENT DASHBOARD code for ${to}: ${code}`);
  if (!relayUrl || !relaySecret) return;

  const first = clean(name, 60).split(/\s+/)[0] || "there";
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
          `Your code to open the Student Dashboard on the Bhanzu Speed Math website is:\n\n` +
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
    console.log("MY ACTIVITY mail error:", err?.message || err);
    if (process.env.OTP_LOG_CODE === "true") return; // testing: the code is in the log
    throw new Error("MAIL_FAILED");
  }
};

// ------------------------------------------
// Sign-in rules (students have no e-mail of their own, so everyone uses the PARENT's e-mail):
//   child's name + enrollment number + parent's e-mail
// All three must belong to the same enrolled child. The code goes to the parent's e-mail.
// A parent with several children gets a separate code per child (the enrollment number tells them apart).
// ------------------------------------------
const NOT_FOUND = "These details do not match an enrolled student. Please check the child's name, enrollment number and parent e-mail.";
const otpKey = (email, no) => `${email}|${no}`.toLowerCase();

// Finds the enrolled child for these three details, or returns null
const matchSignIn = async (name, email, enrollmentNo) => {
  if (!enrollmentNo) return null;
  const enr = await Enrollment.findOne({ enrollmentNo, paymentStatus: { $ne: "pending" } }).lean();
  if (!enr) return null;
  if (normName(enr.name) !== normName(name)) return null;
  if (!enr.parentEmail || email !== enr.parentEmail) return null;
  return { enr, role: "student" };
};

// ==========================================
// POST /api/student/otp/send   { name, email, enrollmentNo }
// ==========================================
export const sendOtp = async (req, res) => {
  try {
    const name = clean(req.body?.name);
    const email = clean(req.body?.email, 150).toLowerCase();
    const enrollmentNo = normNo(req.body?.enrollmentNo);

    if (name.length < 2) return res.status(400).json({ message: "Please enter the child's name" });
    if (!enrollmentNo) return res.status(400).json({ message: "Please enter the enrollment number" });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "Please enter a valid email" });
    if (tooManyFromIp(req)) {
      return res.status(429).json({ message: "Too many tries. Please wait a little and try again." });
    }

    const found = await matchSignIn(name, email, enrollmentNo);
    if (!found) return res.status(404).json({ message: NOT_FOUND });
    const { enr, role } = found;
    const key = otpKey(email, enrollmentNo);

    const now = new Date();
    const existing = await StudentOtp.findOne({ email: key });

    let windowStart = now;
    let sentCount = 1;
    if (existing) {
      const sinceLast = (now - existing.lastSentAt) / 1000;
      if (sinceLast < OTP_RESEND_SECONDS) {
        return res.status(429).json({
          message: `Please wait ${Math.ceil(OTP_RESEND_SECONDS - sinceLast)} seconds before asking for a new code.`,
        });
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

    await StudentOtp.findOneAndUpdate(
      { email: key },
      {
        email: key,
        realEmail: email,
        enrollmentNo,
        role,
        name: enr.name,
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
      await sendCodeMail(email, enr.parentName || "there", code);
    } catch {
      await StudentOtp.deleteOne({ email: key });
      return res.status(502).json({ message: "We could not send the e-mail right now. Please try again in a minute." });
    }

    res.json({ ok: true, minutes: OTP_MINUTES });
  } catch (err) {
    console.error("student send otp error:", err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};

// ==========================================
// POST /api/student/otp/verify   { email, enrollmentNo, code }
// ==========================================
export const verifyOtp = async (req, res) => {
  try {
    const email = clean(req.body?.email, 150).toLowerCase();
    const enrollmentNo = normNo(req.body?.enrollmentNo);
    const code = clean(req.body?.code, 10).replace(/\s+/g, "");

    if (!EMAIL_RE.test(email) || !enrollmentNo || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: "Please enter the 6-digit code" });
    }

    const key = otpKey(email, enrollmentNo);
    const row = await StudentOtp.findOne({ email: key });
    if (!row || row.expiresAt < new Date()) {
      return res.status(400).json({ message: "This code has expired. Please ask for a new one." });
    }
    if (row.attempts >= OTP_MAX_TRIES) {
      await StudentOtp.deleteOne({ email: key });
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

    await StudentOtp.deleteOne({ email: key });

    // check once more that the child is still enrolled and the e-mail still belongs to them
    const found = await matchSignIn(row.name, email, enrollmentNo);
    if (!found) return res.status(404).json({ message: NOT_FOUND });
    const { enr, role } = found;

    const token = crypto.randomBytes(32).toString("hex");
    const showName = enr.name;
    await StudentSession.create({
      tokenHash: sha(token),
      email: enr.email, // the child's own (internal) id: every class, worksheet and certificate is stored under it
      name: showName,
      role,
      enrollmentNo,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86400_000),
    });

    res.json({ token, name: showName, email, enrolled: true, parent: false, enrollmentNo });
  } catch (err) {
    console.error("student verify otp error:", err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};

// ==========================================
// Who is asking? (header X-Student-Token)
// ==========================================
export const studentAuth = async (req, res, next) => {
  try {
    const token = clean(req.headers["x-student-token"], 200);
    if (!/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ message: "Please sign in again." });

    const session = await StudentSession.findOne({ tokenHash: sha(token), expiresAt: { $gt: new Date() } });
    if (!session) return res.status(401).json({ message: "Please sign in again." });

    req.student = {
      id: session._id,
      email: session.email,
      name: session.name,
      since: session.createdAt,
      role: session.role || "student",
      enrollmentNo: session.enrollmentNo || "",
    };
    StudentSession.updateOne({ _id: session._id }, { $set: { lastSeenAt: new Date() } }).catch(() => {});
    next();
  } catch (err) {
    console.error("student auth error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

export const logout = async (req, res) => {
  try {
    await StudentSession.deleteOne({ _id: req.student.id });
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
};

// ==========================================
// GET /api/student/activity
// ==========================================

// Remember that the student was active today (IST). Safe to call many times a day.
const recordActivity = async (email, source) => {
  try {
    await ActivityDay.updateOne({ email, day: istDay() }, { $addToSet: { sources: source } }, { upsert: true });
  } catch (e) {
    if (e?.code !== 11000) console.error("activity day error:", e);
  }
};

// Create the certificates the student has earned (once each) and return all of them.
const issueCertificates = async (enrollment, earned) => {
  for (const c of earned) {
    for (let tries = 0; tries < 4; tries++) {
      try {
        await Certificate.updateOne(
          { email: enrollment.email, kind: c.kind, key: c.key },
          { $setOnInsert: { name: enrollment.name, classGroup: enrollment.classGroup, title: c.title, number: newCertNumber(), issuedAt: new Date() } },
          { upsert: true }
        );
        break;
      } catch (e) {
        if (e?.code !== 11000) { console.error("certificate error:", e); break; }
      }
    }
  }
  const rows = await Certificate.find({ email: enrollment.email }).sort({ issuedAt: -1 }).lean();
  return rows.map((r) => ({ id: String(r._id), kind: r.kind, title: r.title, name: r.name, number: r.number, issuedAt: r.issuedAt, classGroup: r.classGroup }));
};

export const getActivity = async (req, res) => {
  try {
    const { email, name: typedName } = req.student;
    const exact = new RegExp(`^${escapeRegex(email)}$`, "i");

    // A parent signed in for ONE child (enrollment number): show only that child.
    if (req.student.role === "parent") {
      const kid = req.student.enrollmentNo
        ? await Enrollment.findOne({ enrollmentNo: req.student.enrollmentNo, parentEmail: email, paymentStatus: { $ne: "pending" } }).lean()
        : null;
      if (!kid) return res.json({ name: typedName || "Parent", email, enrolled: false });
      return res.json({ name: typedName || "Parent", email, enrolled: false, parent: true, children: [await loadChild(kid)] });
    }

    // The dashboard is only for enrolled students. Anyone else gets just "not enrolled".
    const enrollment = await Enrollment.findOne({ email }).lean();
    if (!enrollment) {
      // A parent signs in with the parent e-mail given at enrolment and sees only their own child(ren).
      const kids = await Enrollment.find({ parentEmail: email }).sort({ name: 1 }).lean();
      if (kids.length) {
        const children = await Promise.all(kids.map((k) => loadChild(k)));
        return res.json({ name: typedName || "Parent", email, enrolled: false, parent: true, children });
      }
      return res.json({ name: typedName || "Student", email, enrolled: false });
    }

    // Games and the level test were done with the parent's e-mail (or, for older students, the student's own).
    const gameEmails = [email, enrollment?.parentEmail].filter(Boolean);
    const [lead, result, liveClasses, attendances] = await Promise.all([
      GameLead.findOne({ email: { $in: gameEmails } }).sort({ createdAt: 1 }).lean(),
      enrollment ? findLevelResult(enrollment) : Result.findOne({ email: exact }).sort({ createdAt: -1 }).lean(),
      LiveClass.find({ classGroup: enrollment.classGroup }).lean(),
      Attendance.find({ email }).lean(),
    ]);

    // ---------- games ----------
    let games = null;
    if (lead) {
      const rows = await GamePlay.find({ leadId: lead._id }).select("gameId count lastPlayedAt").lean();
      const played = rows.filter((r) => r.count > 0);
      if (played.length) {
        games = {
          freePlays: FREE_PLAYS,
          totalPlays: played.reduce((a, r) => a + r.count, 0),
          lastPlayedAt: played.reduce((m, r) => (r.lastPlayedAt && (!m || r.lastPlayedAt > m) ? r.lastPlayedAt : m), null),
          list: played.map((r) => ({ gameId: r.gameId, plays: r.count })).sort((a, b) => b.plays - a.plays),
        };
      }
    }

    // ---------- test ----------
    let test = null;
    if (result) {
      const total = Number(result.totalQuestions) || 0;
      const correct = Number(result.correct) || 0;
      let topics = null;
      try {
        const quiz = await Quiz.findOne({ grade: result.grade }).lean();
        if (quiz && Array.isArray(result.answers) && result.answers.length) {
          topics = topicScores(markEachQuestion(quiz, result.answers));
        }
      } catch (e) {
        console.error("student topics error:", e);
      }
      const ranked = topics ? [...topics].sort((a, b) => b.percent - a.percent) : [];
      test = {
        grade: result.grade,
        takenAt: result.startDate || result.createdAt,
        total,
        correct,
        percent: total ? Math.round((correct / total) * 100) : Number(result.accuracy) || 0,
        minutes: result.timeTaken ? Math.max(1, Math.round(Number(result.timeTaken) / 60)) : null,
        topics,
        strongest: ranked.length >= 4 ? ranked[0].name : null,
        weakest: ranked.length >= 4 ? ranked[ranked.length - 1].name : null,
      };
    }

    // ---------- plan ----------
    let plan = null;
    if (enrollment) {
      const p = PLANS[enrollment.plan];
      plan = {
        key: enrollment.plan,
        label: p?.label || enrollment.plan,
        pricePerMonth: p?.pricePerMonth || 0,
        classGroup: enrollment.classGroup,
        enrolledAt: enrollment.enrolledAt,
      };
    }

    const firstSeen = [lead?.createdAt, result?.createdAt, req.student.since]
      .filter(Boolean)
      .reduce((m, d) => (new Date(d) < new Date(m) ? d : m));

    const classes = plan ? buildClasses(enrollment.classGroup, liveClasses, attendances) : null;

    // ---------- recording lock ----------
    // A student who was absent sees the recording only after playing a game
    // (any game played after that class ended).
    if (classes) {
      const lastGame = games?.lastPlayedAt ? new Date(games.lastPlayedAt) : null;
      const byId = new Map(liveClasses.map((c) => [String(c._id), c]));
      classes.sessions.forEach((s) => {
        if (!s.recordingUrl || s.status !== "absent") return;
        const lc = byId.get(s.id);
        if (!lc || (lastGame && lastGame >= endsAt(lc))) return;
        delete s.recordingUrl;
        s.recordingLocked = true;
      });
    }

    // ---------- streak and certificates (enrolled students only) ----------
    let streak = null;
    let certificates = [];
    if (plan) {
      const logged = await ActivityDay.find({ email }).select("day").lean();
      const days = new Set(logged.map((r) => r.day));
      // classes joined before streaks existed still count
      attendances.forEach((a) => { if (a.joinedAt) days.add(istDay(a.joinedAt)); if (a.markedAt) days.add(istDay(a.markedAt)); });
      if (games?.lastPlayedAt) days.add(istDay(games.lastPlayedAt)); // the last day a game was played
      streak = computeStreak([...days], istDay());
      streak.badges = streakBadges(streak.best);
      const subs = await WorksheetSubmission.find({ email }).select("worksheetId").lean();
      const wsByModule = moduleWorksheetCounts(enrollment.classGroup, new Set(subs.map((x) => x.worksheetId)), CURRICULUM);
      certificates = await issueCertificates(enrollment, earnedCertificates(classes, streak.best, wsByModule));
    }

    // "For parents" section of the same dashboard (attendance, BEFORE ➜ AFTER, certificates)
    let child = null;
    if (enrollment) {
      try { child = await loadChild(enrollment); } catch (e) { console.error("parent section error:", e); }
    }

    res.json({
      name: enrollment?.name || lead?.name || result?.studentName || typedName || "Student",
      email: enrollment?.parentEmail || email,
      enrollmentNo: enrollment?.enrollmentNo || "",
      child,
      classGroup: enrollment?.classGroup || result?.grade || "",
      firstSeenAt: firstSeen,
      plan,
      test,
      games,
      enrolled: !!plan,
      // classes, attendance and modules are only for enrolled students (null when this class group has no curriculum yet)
      classes,
      streak,
      certificates,
    });
  } catch (err) {
    console.error("student activity error:", err);
    res.status(500).json({ message: "Could not load your activity. Please try again." });
  }
};

// ==========================================
// LIVE CLASS: join, "still here" signal, mark present
//   POST /api/student/class/:id/join
//   POST /api/student/class/:id/ping
//   POST /api/student/class/:id/present
// All three need the student token, an enrollment, and a class of the student's own class group.
// ==========================================
const loadClassFor = async (req, res) => {
  const { id } = req.params;
  if (!/^[a-f0-9]{24}$/i.test(id)) {
    res.status(404).json({ message: "Class not found" });
    return null;
  }
  const enrollment = await Enrollment.findOne({ email: req.student.email }).lean();
  if (!enrollment) {
    res.status(403).json({ message: "Please enroll first to join classes." });
    return null;
  }
  const lc = await LiveClass.findById(id).lean();
  if (!lc || lc.classGroup !== enrollment.classGroup) {
    res.status(404).json({ message: "Class not found" });
    return null;
  }
  return { enrollment, lc };
};

export const joinClass = async (req, res) => {
  try {
    const found = await loadClassFor(req, res);
    if (!found) return;
    const { enrollment, lc } = found;
    const now = new Date();

    const chk = canJoin(lc, now);
    if (!chk.ok) return res.status(400).json({ message: chk.message, code: chk.code });
    if (!lc.liveUrl) return res.status(400).json({ message: "The class link has not been added yet. Please try again in a minute.", code: "no_link" });

    const key = { liveClassId: lc._id, email: req.student.email };
    const set = {
      $setOnInsert: { classGroup: lc.classGroup, classNo: lc.classNo, name: enrollment.name || req.student.name || "", joinedAt: now },
      $set: { lastSeenAt: now },
    };
    let att;
    try {
      att = await Attendance.findOneAndUpdate(key, set, { upsert: true, new: true });
    } catch (e) {
      if (e?.code !== 11000) throw e;
      att = await Attendance.findOneAndUpdate(key, { $set: { lastSeenAt: now } }, { new: true });
    }
    await recordActivity(req.student.email, "class");
    res.json({ joinUrl: lc.liveUrl, joinedAt: att.joinedAt, minutes: minutesIn(lc, att) });
  } catch (err) {
    console.error("join class error:", err);
    res.status(500).json({ message: "Could not join the class. Please try again." });
  }
};

export const pingClass = async (req, res) => {
  try {
    const found = await loadClassFor(req, res);
    if (!found) return;
    const { lc } = found;
    const now = new Date();
    // small grace after the end so the last minute is counted
    if (now.getTime() > endsAt(lc).getTime() + 3 * 60000) return res.json({ ok: false });

    const att = await Attendance.findOneAndUpdate(
      { liveClassId: lc._id, email: req.student.email, joinedAt: { $ne: null } },
      { $set: { lastSeenAt: now } },
      { new: true }
    );
    if (!att) return res.status(400).json({ message: "Please join the class first.", code: "not_joined" });
    res.json({ ok: true, minutes: minutesIn(lc, att) });
  } catch (err) {
    console.error("ping class error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

export const markPresent = async (req, res) => {
  try {
    const found = await loadClassFor(req, res);
    if (!found) return;
    const { lc } = found;
    const now = new Date();
    const email = req.student.email;

    const existing = await Attendance.findOne({ liveClassId: lc._id, email }).lean();
    const chk = canMark(lc, existing, now);
    if (!chk.ok) {
      // pressing the button twice is harmless: the first press already counted
      if (chk.code === "already") {
        return res.json({ alreadyMarked: true, markedAt: existing.markedAt, minutes: minutesIn(lc, existing) });
      }
      return res.status(400).json({ message: chk.message, code: chk.code });
    }

    // markedAt: null in the filter makes this safe even if two requests arrive together
    const att = await Attendance.findOneAndUpdate(
      { liveClassId: lc._id, email, markedAt: null },
      { $set: { markedAt: now, lastSeenAt: now } },
      { new: true }
    );
    if (!att) {
      const again = await Attendance.findOne({ liveClassId: lc._id, email }).lean();
      return res.json({ alreadyMarked: true, markedAt: again?.markedAt, minutes: again ? minutesIn(lc, again) : 0 });
    }
    await recordActivity(email, "class");
    res.json({ alreadyMarked: false, markedAt: att.markedAt, minutes: minutesIn(lc, att) });
  } catch (err) {
    console.error("mark present error:", err);
    res.status(500).json({ message: "Could not mark attendance. Please try again." });
  }
};