import mongoose from "mongoose";
import PilotResponse from "../model/PilotResponse.js";
import TestInvite from "../model/TestInvite.js";
import RegistrationInvite from "../model/RegistrationInvite.js";
import { sendMail } from "../utils/mailer.js";
import { createAndSend, adminWho, DEFAULT_SUBJECT, DEFAULT_BODY } from "./testInviteController.js";

const MAX_PEOPLE = 50; // per "Send test link" press
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clean = (v, max = 100) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

// Keeps the last 10 digits of an Indian mobile number: "+91 98765 43210" -> "9876543210". Empty if it is not valid.
const readMobile = (v) => {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : "";
};

// Spam guard: one place (internet address) can send only 20 forms in an hour
const hits = new Map();
const tooMany = (ip) => {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  if (list.length >= 20) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 3600000)) hits.delete(k);
  return false;
};
const clientIp = (req) => String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();


// ==========================================
// PUBLIC: POST /api/pilot/register
// body: { childName, parentMobile, parentEmail, grade (1 to 10), website (hidden spam trap, must stay empty) }
// ==========================================
export const registerPilot = async (req, res) => {
  try {
    // A hidden box that real people never see. If it is filled, it is a robot: pretend all is fine and save nothing.
    if (clean(req.body?.website)) return res.json({ ok: true });

    if (tooMany(clientIp(req))) return res.status(429).json({ message: "Too many forms from this place. Please try again after some time." });

    const childName = clean(req.body?.childName, 80);
    const parentMobile = readMobile(req.body?.parentMobile);
    const parentEmail = clean(req.body?.parentEmail, 150).toLowerCase();
    const grade = Number(req.body?.grade);

    if (childName.length < 2) return res.status(400).json({ message: "Please enter your child's name" });
    if (!parentMobile) return res.status(400).json({ message: "Please enter a valid 10-digit mobile number" });
    if (!EMAIL_RE.test(parentEmail)) return res.status(400).json({ message: "Please enter a valid e-mail address" });
    if (!Number.isInteger(grade) || grade < 1 || grade > 10) return res.status(400).json({ message: "Please choose your grade" });

    // The same form pressed twice (same child, e-mail and grade): keep one row only
    const again = await PilotResponse.findOne({
      parentEmail,
      grade,
      childName: new RegExp(`^${childName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    }).select("_id");
    if (!again) await PilotResponse.create({ childName, parentMobile, parentEmail, grade });

    res.json({ ok: true });
  } catch (err) {
    console.error("pilot register error:", err);
    res.status(500).json({ message: "Could not save your details. Please try again." });
  }
};


// ==========================================
// ADMIN: GET /api/pilot/admin/list
// Every response with its test links (who sent, when, which test)
// ==========================================
export const listPilot = async (req, res) => {
  try {
    const rows = await PilotResponse.find().sort({ createdAt: -1 }).limit(3000).lean();
    const ids = rows.map((r) => r._id);
    const invites = ids.length
      ? await TestInvite.find({ pilotId: { $in: ids } })
          .select("pilotId sentAt sentByName sentByEmail classGroup hours mailStatus mailError supersededAt")
          .sort({ sentAt: -1 })
          .lean()
      : [];

    const byPilot = new Map();
    for (const i of invites) {
      const k = String(i.pilotId);
      if (!byPilot.has(k)) byPilot.set(k, []);
      byPilot.get(k).push(i);
    }

    // How many responses use the same parent e-mail (brothers / sisters, or the form filled twice)
    const emailCount = new Map();
    rows.forEach((r) => emailCount.set(r.parentEmail, (emailCount.get(r.parentEmail) || 0) + 1));

    const list = rows.map((r) => {
      const sends = (byPilot.get(String(r._id)) || []).map((i) => ({
        sentAt: i.sentAt,
        sentByName: i.sentByName || "",
        sentByEmail: i.sentByEmail || "",
        testName: i.classGroup || "",
        hours: i.hours,
        mailStatus: i.mailStatus,
        mailError: i.mailError,
      }));
      return {
        id: r._id,
        childName: r.childName,
        parentMobile: r.parentMobile,
        parentEmail: r.parentEmail,
        grade: r.grade,
        filledAt: r.createdAt,
        sameEmailCount: emailCount.get(r.parentEmail) || 1,
        sends, // newest first
      };
    });

    res.json({ maxPeople: MAX_PEOPLE, responses: list });
  } catch (err) {
    console.error("pilot list error:", err);
    res.status(500).json({ message: "Could not load the registrations" });
  }
};


// ==========================================
// ADMIN: POST /api/pilot/admin/send
// body: { ids: [responseId, ...], classGroup, hours (0 = open access), subject?, body? }
// Makes a personal test link for each child and e-mails it to the parent. Records who sent it and when.
// ==========================================
export const sendPilotLinks = async (req, res) => {
  try {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String))].filter((x) => mongoose.isValidObjectId(x));
    if (!ids.length) return res.status(400).json({ message: "Select at least one child" });
    if (ids.length > MAX_PEOPLE) return res.status(400).json({ message: `Send to ${MAX_PEOPLE} children at most at one time` });

    const classGroup = clean(req.body?.classGroup, 80);
    if (!classGroup) return res.status(400).json({ message: "Choose the test" });

    const hoursIn = req.body?.hours;
    const hours = hoursIn === 0 || hoursIn === "0" ? 0 : Math.min(168, Math.max(1, Math.round(Number(hoursIn) || 24)));

    const subjectIn = clean(req.body?.subject, 200);
    const bodyIn = String(req.body?.body ?? "").trim().slice(0, 8000);
    if (bodyIn && !bodyIn.includes("{link}")) {
      return res.status(400).json({ message: "The e-mail text must contain {link}, otherwise the parent gets no test link" });
    }
    const mailSubject = subjectIn && subjectIn !== DEFAULT_SUBJECT ? subjectIn : "";
    const mailBody = bodyIn && bodyIn !== DEFAULT_BODY ? bodyIn : "";

    const rows = await PilotResponse.find({ _id: { $in: ids } });
    if (!rows.length) return res.status(404).json({ message: "These responses were not found" });

    const who = await adminWho(req);
    const out = [];
    for (let i = 0; i < rows.length; i += 5) {
      const batch = rows.slice(i, i + 5);
      const done = await Promise.all(
        batch.map((r) =>
          createAndSend({
            name: r.childName,
            email: r.parentEmail,
            classGroup,
            hours,
            sentBy: who.userId,
            sentByName: who.name,
            sentByEmail: who.email,
            pilotId: r._id,
            mailSubject,
            mailBody,
          })
        )
      );
      out.push(...done);
    }

    res.json({
      sent: out.filter((x) => x.mailStatus !== "failed").length,
      failed: out.filter((x) => x.mailStatus === "failed").length,
      local: out.some((x) => x.mailStatus === "local"),
      invites: out.map((x) => ({ id: x._id, name: x.name, email: x.email, mailStatus: x.mailStatus, mailError: x.mailError })),
    });
  } catch (err) {
    console.error("pilot send error:", err);
    res.status(500).json({ message: "Could not send the test links" });
  }
};


// ==========================================
// REGISTRATION INVITE: the announcement e-mail with the form link
// (admin pastes the e-mail ids of the students, each gets the same mail)
// ==========================================

// The Speed Math website. Change on Render with SPEED_MATH_SITE_URL if the address ever changes.
const SITE_URL = (process.env.SPEED_MATH_SITE_URL || "https://bhanzu-speedmath.onrender.com").replace(/\/$/, "");
const FORM_LINK = `${SITE_URL}/register-interest`;
const MAX_INVITES = 100; // per "Send" press

export const INVITE_SUBJECT = "Speed Math Program \u2013 Register Your Interest";
export const INVITE_BODY = `Hi Students,

We\u2019re excited to share something new with you.

Very soon, we\u2019ll be launching our Speed Math Program \u2014 a program designed to help you understand Mathematics better, improve your calculation speed, and become more confident with numbers.

The program will take you through different levels, starting with the fundamentals and gradually moving towards advanced Speed Math.

Here\u2019s what you can look forward to:
\u26a1 Learn new and faster ways of solving calculations
\ud83c\udfae Practice through games and puzzles
\ud83e\udde0 Build stronger mathematical thinking
\ud83c\udfc6 Take part in monthly competitions
\ud83c\udfc5 Earn badges and certificates as you progress
\ud83d\udcc8 Move through different levels as you improve

The idea is simple: understand the logic behind Mathematics instead of just memorising steps.

\ud83d\ude80 Want to know more?
If you\u2019re interested in the new Speed Math Program, fill out this short form and register your interest.

\ud83d\udc49 REGISTER YOUR INTEREST
{link}

Team Bhanzu`;

const fillInvite = (tpl) => String(tpl).split("{link}").join(FORM_LINK);


// ADMIN: GET /api/pilot/admin/invite-template
export const getInviteTemplate = (req, res) => {
  res.json({ subject: INVITE_SUBJECT, body: INVITE_BODY, words: ["{link}"], link: FORM_LINK, maxPeople: MAX_INVITES });
};


// ADMIN: GET /api/pilot/admin/invites
export const listInvites = async (req, res) => {
  try {
    const rows = await RegistrationInvite.find().sort({ sentAt: -1 }).limit(1000).lean();
    res.json({
      invites: rows.map((r) => ({
        id: r._id,
        email: r.email,
        sentAt: r.sentAt,
        sentByName: r.sentByName || "",
        sentByEmail: r.sentByEmail || "",
        mailStatus: r.mailStatus,
        mailError: r.mailError,
      })),
    });
  } catch (err) {
    console.error("registration invites list error:", err);
    res.status(500).json({ message: "Could not load the sent invites" });
  }
};


// ADMIN: POST /api/pilot/admin/invite-send
// body: { emails: ["a@x.com", ...], subject?, body?, again?: true (send even to those who already got it) }
export const sendRegistrationInvites = async (req, res) => {
  try {
    const list = Array.isArray(req.body?.emails) ? req.body.emails : [];
    const seen = new Set();
    const emails = [];
    const problems = [];
    list.forEach((e) => {
      const email = clean(e, 150).toLowerCase();
      if (!EMAIL_RE.test(email)) problems.push(`"${email || "empty"}" is not a valid e-mail`);
      else if (!seen.has(email)) {
        seen.add(email);
        emails.push(email);
      }
    });
    if (problems.length) return res.status(400).json({ message: problems.slice(0, 5).join(". ") });
    if (!emails.length) return res.status(400).json({ message: "Add at least one e-mail" });
    if (emails.length > MAX_INVITES) return res.status(400).json({ message: `Send to ${MAX_INVITES} e-mails at most at one time` });

    const subjectIn = clean(req.body?.subject, 200);
    const bodyIn = String(req.body?.body ?? "").trim().slice(0, 8000);
    if (bodyIn && !bodyIn.includes("{link}")) {
      return res.status(400).json({ message: "The e-mail text must contain {link}, otherwise nobody gets the registration link" });
    }
    const subject = fillInvite(subjectIn || INVITE_SUBJECT);
    const body = fillInvite(bodyIn || INVITE_BODY);

    // Those who already got this mail are skipped, unless the admin asks to send again
    let toSend = emails;
    let skipped = [];
    if (!req.body?.again) {
      const done = await RegistrationInvite.find({ email: { $in: emails }, mailStatus: { $ne: "failed" } }).select("email").lean();
      const doneSet = new Set(done.map((d) => d.email));
      skipped = emails.filter((e) => doneSet.has(e));
      toSend = emails.filter((e) => !doneSet.has(e));
    }
    if (!toSend.length) return res.json({ sent: 0, failed: 0, local: false, skipped: skipped.length, skippedEmails: skipped.slice(0, 20) });

    const who = await adminWho(req);
    const out = [];
    for (let i = 0; i < toSend.length; i += 5) {
      const batch = toSend.slice(i, i + 5);
      const done = await Promise.all(
        batch.map(async (email) => {
          const row = await RegistrationInvite.create({ email, subject, sentBy: who.userId, sentByName: who.name, sentByEmail: who.email });
          try {
            const r = await sendMail({ to: email, subject, body });
            row.mailStatus = r.local ? "local" : "sent";
          } catch (e) {
            row.mailStatus = "failed";
            row.mailError = clean(e?.message, 200);
          }
          await row.save();
          return row;
        })
      );
      out.push(...done);
    }

    res.json({
      sent: out.filter((x) => x.mailStatus !== "failed").length,
      failed: out.filter((x) => x.mailStatus === "failed").length,
      local: out.some((x) => x.mailStatus === "local"),
      firstError: out.find((x) => x.mailStatus === "failed")?.mailError || "",
      skipped: skipped.length,
      skippedEmails: skipped.slice(0, 20),
    });
  } catch (err) {
    console.error("registration invite send error:", err);
    res.status(500).json({ message: "Could not send the registration invites" });
  }
};