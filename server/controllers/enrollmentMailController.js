import mongoose from "mongoose";
import Enrollment from "../model/Enrollment.js";
import { sendMail } from "../utils/mailer.js";
import { gradeLabel } from "../utils/enrollmentTools.js";
import { PLANS } from "./enrollmentController.js";

// The mail the team sends to a parent after the child enrolled.
// Words in { } are replaced for each child: {name} {enrollment_no} {plan} {grade}
export const DEFAULT_ENROLL_SUBJECT = "Welcome to Bhanzu Speed Math, {name}!";
export const DEFAULT_ENROLL_BODY =
  `Hi,\n\n` +
  `Welcome to Bhanzu Speed Math! {name} is now enrolled in the {plan} plan (Grade {grade}).\n\n` +
  `Enrollment number: {enrollment_no}\n\n` +
  `Parents can access their child's dashboard on the Speed Math website (Student Dashboard) using the child's name, this enrollment number and the parent e-mail.\n\n` +
  `Team Bhanzu`;

const clean = (v, max = 5000) => String(v ?? "").trim().slice(0, max);

const fill = (text, row) => {
  const vars = {
    name: row.name || "",
    enrollment_no: row.enrollmentNo || "",
    plan: PLANS[row.plan]?.label || row.plan || "",
    grade: gradeLabel(row),
  };
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
};

// GET /api/enrollment-mail/admin/template   (admin only)
export const getEnrollTemplate = (req, res) => {
  res.json({ subject: DEFAULT_ENROLL_SUBJECT, body: DEFAULT_ENROLL_BODY });
};

// POST /api/enrollment-mail/admin/send   (admin only)
// body: { ids: [enrollmentId...], subject, body, again? }
export const sendEnrollMails = async (req, res) => {
  try {
    const subject = clean(req.body?.subject, 200) || DEFAULT_ENROLL_SUBJECT;
    const body = clean(req.body?.body) || DEFAULT_ENROLL_BODY;
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : [])
      .map(String)
      .filter((i) => mongoose.isValidObjectId(i));
    if (!ids.length) return res.status(400).json({ message: "Please select at least one student" });
    if (ids.length > 50) return res.status(400).json({ message: "Please send to at most 50 students at a time" });

    const rows = await Enrollment.find({ _id: { $in: ids } }).sort({ enrolledAt: 1 });
    const todo = [];
    let skipped = 0;
    let noEmail = 0;
    for (const r of rows) {
      if (!r.parentEmail || !r.enrollmentNo) noEmail += 1;
      else if (r.welcomeSentAt && !req.body?.again) skipped += 1;
      else todo.push(r);
    }

    const out = [];
    for (let i = 0; i < todo.length; i += 5) {
      const batch = todo.slice(i, i + 5);
      const done = await Promise.all(
        batch.map(async (r) => {
          try {
            const res2 = await sendMail({ to: r.parentEmail, subject: fill(subject, r), body: fill(body, r) });
            r.welcomeSentAt = new Date();
            await r.save();
            return { ok: true, local: !!res2?.local };
          } catch (e) {
            return { ok: false, error: clean(e?.message, 200) };
          }
        })
      );
      out.push(...done);
    }

    res.json({
      sent: out.filter((x) => x.ok).length,
      failed: out.filter((x) => !x.ok).length + noEmail,
      local: out.some((x) => x.local),
      firstError: out.find((x) => !x.ok)?.error || "",
      skipped,
    });
  } catch (err) {
    console.error("enrollment mail send error:", err);
    res.status(500).json({ message: "Could not send the enrollment mails" });
  }
};