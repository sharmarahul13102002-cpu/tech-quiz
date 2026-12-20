import crypto from "crypto";
import mongoose from "mongoose";
import { getAuth } from "@clerk/express";
import TestInvite from "../model/TestInvite.js";
import User from "../model/User.js";
import Result from "../model/Result.js";
import { sendMail } from "../utils/mailer.js";

// The quiz website the candidates open. Change on Render with QUIZ_SITE_URL if the address ever changes.
const QUIZ_URL = (process.env.QUIZ_SITE_URL || "https://bhanzu-speedmath-quiz.onrender.com").replace(/\/$/, "");

const MAX_PEOPLE = 50; // per "Send test" press
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const HOUR = 3600 * 1000;

const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "3 Nov 2026, 11:15 AM IST"
const fmtIST = (d) =>
  !d ? "never" : new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(d))
    .replace(/\bam\b/i, "AM")
    .replace(/\bpm\b/i, "PM") + " IST";

export const newToken = () => crypto.randomBytes(24).toString("base64url"); // 32 characters

// The standard e-mail. Admin can rewrite it in the "Send Test" tab. These words are replaced for every person:
//   {name}  {link}  {validity}  {sent_at}  {expires_at}
export const DEFAULT_SUBJECT = "Speed Math online assessment test";
export const DEFAULT_BODY = `Dear {name},
Greetings!

You are invited to attempt the online assessment test. Please find the test link below:

Test Link: {link}

This link is valid for {validity}. It was sent on {sent_at} and expires on {expires_at}. If you open it after that, the test will not start.

Please read the following instructions carefully before starting the test:

1. Test Duration: The test will be of 30 minutes.
2. Test Format: This is a proctored test consisting of Multiple Choice Questions (MCQs) and short-answer questions.
3. Supported Devices: You can attempt the test only on a laptop or desktop. Mobile phones are not permitted.
4. Camera and Microphone: Your camera and microphone must remain switched on throughout the test.
5. Proctoring Warnings: If your camera or microphone switches off or becomes unavailable during the test, you will receive up to 3 warnings. On the 4th occurrence, the test will be automatically submitted.

Important: Please ensure your camera and microphone are working properly and that you have a stable internet connection before starting the test. Choose a quiet environment and avoid switching off your camera or microphone during the assessment.

Please click on the test link above to begin your assessment.

Best of luck!

Best Regards,
Speed Math Team`;

// The standard sentence about validity. For an OPEN ACCESS link (no expiry) it is swapped for a sentence that fits.
const TIMED_LINE = "This link is valid for {validity}. It was sent on {sent_at} and expires on {expires_at}. If you open it after that, the test will not start.";
const OPEN_LINE = "This link has no expiry. It was sent on {sent_at} and you can open it whenever you are ready.";

const isOpen = (inv) => !inv.hours;

const fill = (tpl, inv) => {
  const open = isOpen(inv);
  const hrs = open ? "no expiry" : inv.hours === 1 ? "1 hour" : `${inv.hours} hours`;
  if (open) tpl = String(tpl).split(TIMED_LINE).join(OPEN_LINE);
  return String(tpl)
    .split("{name}").join(inv.name)
    .split("{link}").join(`${QUIZ_URL}/?t=${inv.token}`)
    .split("{validity}").join(hrs)
    .split("{sent_at}").join(fmtIST(inv.sentAt))
    .split("{expires_at}").join(fmtIST(inv.expiresAt));
};

export const inviteMail = (inv) => ({
  to: inv.email,
  subject: fill(inv.mailSubject || DEFAULT_SUBJECT, inv),
  body: fill(inv.mailBody || DEFAULT_BODY, inv),
});

// Creates the row and sends the mail. A failed mail keeps the row (so the admin can see it and press "Send again").
export const createAndSend = async ({ name, email, classGroup, hours, sentBy, sentByName = "", sentByEmail = "", pilotId = null, mailSubject = "", mailBody = "" }) => {
  const sentAt = new Date();
  let inv = null;
  for (let i = 0; i < 3 && !inv; i++) {
    try {
      inv = await TestInvite.create({
        token: newToken(),
        name,
        email,
        classGroup,
        hours,
        sentAt,
        expiresAt: hours ? new Date(sentAt.getTime() + hours * HOUR) : null, // hours 0 = open access, no expiry
        sentBy,
        sentByName,
        sentByEmail,
        pilotId,
        mailSubject,
        mailBody,
      });
    } catch (e) {
      if (e?.code !== 11000) throw e; // 11000 = the random code already existed (practically never): try again
    }
  }
  if (!inv) throw new Error("could not create the link");

  try {
    const r = await sendMail(inviteMail(inv));
    inv.mailStatus = r.local ? "local" : "sent";
  } catch (e) {
    inv.mailStatus = "failed";
    inv.mailError = clean(e?.message, 200);
  }
  await inv.save();
  return inv;
};

// Name and e-mail of the admin who pressed the button (from the Users list, found by the Clerk id)
export const adminWho = async (req) => {
  const { userId } = getAuth(req);
  let u = null;
  try {
    u = userId ? await User.findOne({ clerkId: userId }).select("fullName email").lean() : null;
  } catch {
    u = null;
  }
  return { userId: userId || "", name: clean(u?.fullName, 100), email: clean(u?.email, 150) };
};

const shape = (inv) => ({ id: inv._id, name: inv.name, email: inv.email, mailStatus: inv.mailStatus, mailError: inv.mailError, expiresAt: inv.expiresAt });

// hours from the admin: 0 = open access (no expiry), otherwise 1 to 168 (default 24)
const readHours = (v) => {
  if (v === 0 || v === "0") return 0;
  return Math.min(168, Math.max(1, Math.round(Number(v) || 24)));
};


// ==========================================
// ADMIN: POST /api/test-invites/admin/send
// body: { people: [{ name, email }], hours?: 24 (0 = open access, no expiry), classGroup?: "3-4" }
// ==========================================
export const sendInvites = async (req, res) => {
  try {
    const hours = readHours(req.body?.hours);
    const classGroup = clean(req.body?.classGroup, 80); // the name of the test the admin picked (for example "Speed Math Assessment - 1")
    const list = Array.isArray(req.body?.people) ? req.body.people : [];

    // Optional: the admin's own wording of the e-mail (empty = the standard text)
    const subjectIn = clean(req.body?.subject, 200);
    const bodyIn = String(req.body?.body ?? "").trim().slice(0, 8000);
    if (bodyIn && !bodyIn.includes("{link}")) {
      return res.status(400).json({ message: "The e-mail text must contain {link}, otherwise the candidate gets no test link" });
    }
    const mailSubject = subjectIn && subjectIn !== DEFAULT_SUBJECT ? subjectIn : "";
    const mailBody = bodyIn && bodyIn !== DEFAULT_BODY ? bodyIn : "";
    if (!list.length) return res.status(400).json({ message: "Add at least one name and e-mail" });
    if (list.length > MAX_PEOPLE) return res.status(400).json({ message: `Send to ${MAX_PEOPLE} people at most at one time` });

    // Check everyone first: nothing is sent if one line is wrong
    const seen = new Set();
    const people = [];
    const problems = [];
    list.forEach((p, i) => {
      const name = clean(p?.name);
      const email = clean(p?.email, 150).toLowerCase();
      if (name.length < 2) problems.push(`Row ${i + 1}: name is missing`);
      else if (!EMAIL_RE.test(email)) problems.push(`Row ${i + 1}: "${email || "empty"}" is not a valid e-mail`);
      else if (seen.has(email)) problems.push(`Row ${i + 1}: ${email} is repeated`);
      else {
        seen.add(email);
        people.push({ name, email });
      }
    });
    if (problems.length) return res.status(400).json({ message: problems.slice(0, 5).join(". "), problems });

    const who = await adminWho(req);
    const out = [];
    for (let i = 0; i < people.length; i += 5) {
      const batch = people.slice(i, i + 5);
      const done = await Promise.all(batch.map((p) => createAndSend({ ...p, classGroup, hours, sentBy: who.userId, sentByName: who.name, sentByEmail: who.email, mailSubject, mailBody })));
      out.push(...done);
    }

    res.json({
      sent: out.filter((x) => x.mailStatus !== "failed").length,
      failed: out.filter((x) => x.mailStatus === "failed").length,
      local: out.some((x) => x.mailStatus === "local"),
      invites: out.map(shape),
    });
  } catch (err) {
    console.error("send invites error:", err);
    res.status(500).json({ message: "Could not send the test links" });
  }
};


// ==========================================
// ADMIN: POST /api/test-invites/admin/:id/resend
// Makes a NEW link (a fresh 24 hours) and closes the old one.
// ==========================================
export const resendInvite = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: "Not found" });
    const old = await TestInvite.findById(id);
    if (!old) return res.status(404).json({ message: "Not found" });

    const who = await adminWho(req);
    const inv = await createAndSend({ name: old.name, email: old.email, classGroup: old.classGroup, hours: Number.isFinite(old.hours) ? old.hours : 24, sentBy: who.userId, sentByName: who.name, sentByEmail: who.email, pilotId: old.pilotId || null, mailSubject: old.mailSubject, mailBody: old.mailBody });
    if (!old.supersededAt) {
      old.supersededAt = new Date();
      await old.save();
    }
    res.json({ invite: shape(inv) });
  } catch (err) {
    console.error("resend invite error:", err);
    res.status(500).json({ message: "Could not send the test link again" });
  }
};


// ==========================================
// ADMIN: POST /api/test-invites/admin/:id/disable   and   /enable
// Open access links never expire, so the admin closes them here. Enable opens the same link again.
// ==========================================
const setDisabled = (flag) => async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: "Not found" });
    const inv = await TestInvite.findById(id);
    if (!inv) return res.status(404).json({ message: "Not found" });
    inv.disabledAt = flag ? inv.disabledAt || new Date() : null;
    await inv.save();
    res.json({ id: inv._id, disabled: !!inv.disabledAt });
  } catch (err) {
    console.error("disable invite error:", err);
    res.status(500).json({ message: "Could not change the link" });
  }
};
export const disableInvite = setDisabled(true);
export const enableInvite = setDisabled(false);


// ==========================================
// ADMIN: GET /api/test-invites/admin/mail-template
// The standard e-mail text, so the admin can read and rewrite it before sending.
// ==========================================
export const getMailTemplate = (req, res) => {
  res.json({
    subject: DEFAULT_SUBJECT,
    body: DEFAULT_BODY,
    words: ["{name}", "{link}", "{validity}", "{sent_at}", "{expires_at}"],
    quizUrl: QUIZ_URL,
  });
};


// ==========================================
// ADMIN: GET /api/test-invites/admin/list
// ==========================================
export const listInvites = async (req, res) => {
  try {
    const rows = await TestInvite.find({ supersededAt: null }).sort({ sentAt: -1 }).limit(500).lean();

    // A result belongs to an invite when the e-mail matches and the test was taken after the link was sent
    const mails = [...new Set(rows.map((r) => r.email))];
    const results = mails.length
      ? await Result.find({ email: { $in: mails.map((m) => new RegExp(`^${escapeRegex(m)}$`, "i")) } })
          .select("email createdAt correct totalQuestions accuracy timeTaken")
          .sort({ createdAt: -1 })
          .lean()
      : [];

    const now = Date.now();
    const list = rows.map((r) => {
      const got = results.find((x) => String(x.email).toLowerCase() === r.email && new Date(x.createdAt) >= new Date(r.sentAt)) || null;
      let status = "active";
      if (got) status = "completed";
      else if (r.disabledAt) status = "disabled";
      else if (!r.expiresAt) status = "open"; // open access: no expiry
      else if (new Date(r.expiresAt).getTime() <= now) status = r.lateOpenedAt ? "late" : "expired";
      return {
        id: r._id,
        name: r.name,
        email: r.email,
        classGroup: r.classGroup,
        hours: r.hours,
        sentAt: r.sentAt,
        expiresAt: r.expiresAt,
        disabledAt: r.disabledAt,
        openedAt: r.openedAt,
        lateOpenedAt: r.lateOpenedAt,
        mailStatus: r.mailStatus,
        mailError: r.mailError,
        sentByName: r.sentByName || "",
        sentByEmail: r.sentByEmail || "",
        status,
        msLeft: status === "active" ? new Date(r.expiresAt).getTime() - now : 0,
        result: got ? { correct: got.correct, total: got.totalQuestions, accuracy: got.accuracy, timeTaken: got.timeTaken } : null,
      };
    });

    res.json({ maxPeople: MAX_PEOPLE, invites: list });
  } catch (err) {
    console.error("list invites error:", err);
    res.status(500).json({ message: "Could not load the sent tests" });
  }
};


// ==========================================
// PUBLIC: GET /api/test-invites/check/:token
// Called by the quiz website when a personal link is opened.
// state: "valid" | "expired" | "replaced" | "disabled" | "unknown"
// ==========================================
export const checkInvite = async (req, res) => {
  try {
    const token = clean(req.params.token, 80);
    if (!TOKEN_RE.test(token)) return res.json({ state: "unknown" });

    const inv = await TestInvite.findOne({ token });
    if (!inv) return res.json({ state: "unknown" });

    const now = new Date();
    const times = { name: inv.name, sentAt: inv.sentAt, expiresAt: inv.expiresAt, classGroup: inv.classGroup || "", now };

    if (inv.supersededAt) return res.json({ state: "replaced", ...times });

    if (inv.disabledAt) return res.json({ state: "disabled", ...times });

    if (!inv.expiresAt || now < inv.expiresAt) { // no expiry = open access
      inv.lastOpenedAt = now;
      if (!inv.openedAt) inv.openedAt = now;
      await inv.save();
      return res.json({ state: "valid", ...times });
    }

    if (!inv.lateOpenedAt) inv.lateOpenedAt = now;
    inv.lateOpenCount += 1;
    await inv.save();
    res.json({ state: "expired", ...times });
  } catch (err) {
    console.error("check invite error:", err);
    res.status(500).json({ message: "Could not check the link" });
  }
};