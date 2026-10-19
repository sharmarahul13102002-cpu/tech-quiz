// ==========================================
// ADMIN: e-mail a report card (PDF) to a student
// POST /api/admin/email-report-card
//
// Render's free plan blocks normal e-mail sending (SMTP), so the server hands
// the mail to a small Google Apps Script "mail helper" over https. The helper
// sends it from the Gmail account that owns the script.
//
// Needs two settings on the server (Render > tech-quiz-api > Environment):
//   MAIL_RELAY_URL     the Web app URL of the mail helper
//   MAIL_RELAY_SECRET  the secret word that is also written inside the helper
// Optional:
//   MAIL_FROM_NAME     name shown as the sender (default: Bhanzu Speed Math)
//   MAIL_REPLY_TO      address that gets the replies
// ==========================================

import { getAuth } from "@clerk/express";
import AppSetting from "../model/AppSetting.js";

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const MAX_PDF_CHARS = 9_000_000; // about 6.5 MB of PDF

const clean = (v, max) => String(v ?? "").trim().slice(0, max);

export const emailReportCard = async (req, res) => {
  try {
    const relayUrl = process.env.MAIL_RELAY_URL;
    const relaySecret = process.env.MAIL_RELAY_SECRET;

    if (!relayUrl || !relaySecret) {
      return res.status(503).json({
        message:
          "E-mail is not set up on the server yet. MAIL_RELAY_URL and MAIL_RELAY_SECRET are missing in Render.",
      });
    }

    const to = clean(req.body?.to, 200);
    const subject = clean(req.body?.subject, 200) || "Speed Math Level Test Report";
    const message = clean(req.body?.message, 5000);
    const fileName =
      clean(req.body?.fileName, 120).replace(/[^\w\-. ()]+/g, "").trim() || "Report Card.pdf";
    const pdfBase64 = String(req.body?.pdfBase64 || "");

    if (!EMAIL_RE.test(to)) {
      return res.status(400).json({ message: "Please enter one valid e-mail address." });
    }
    if (!pdfBase64 || pdfBase64.length < 1000) {
      return res.status(400).json({ message: "The report card PDF is missing." });
    }
    if (pdfBase64.length > MAX_PDF_CHARS) {
      return res.status(413).json({ message: "The report card PDF is too big to e-mail." });
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(pdfBase64)) {
      return res.status(400).json({ message: "The report card PDF is not valid." });
    }

    const relayRes = await fetch(relayUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        secret: relaySecret,
        to,
        subject,
        body: message,
        fileName: fileName.toLowerCase().endsWith(".pdf") ? fileName : `${fileName}.pdf`,
        pdfBase64,
        fromName: process.env.MAIL_FROM_NAME || "Bhanzu Speed Math",
        replyTo: process.env.MAIL_REPLY_TO || "",
      }),
      redirect: "follow",
      signal: AbortSignal.timeout(60000),
    });

    const text = await relayRes.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }

    if (!data) {
      console.log("REPORT CARD EMAIL: helper gave a strange answer, status", relayRes.status);
      return res.status(502).json({
        message:
          "The mail helper did not answer properly. Check that it is deployed as a Web app with access set to 'Anyone'.",
      });
    }

    if (!data.ok) {
      console.log("REPORT CARD EMAIL: helper refused:", data.error);
      return res.status(502).json({
        message: data.error === "bad secret"
          ? "The mail helper refused: the secret word does not match."
          : `The mail helper could not send the e-mail: ${clean(data.error, 200)}`,
      });
    }

    const { userId } = getAuth(req);
    console.log("REPORT CARD EMAIL sent by admin", userId);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.log("REPORT CARD EMAIL ERROR:", err);
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    return res.status(500).json({
      message: timedOut ? "The mail helper took too long. Please try again." : "Could not send the e-mail.",
    });
  }
};


// ==========================================
// ADMIN: the default wording of the report card e-mail
// GET /api/admin/email-template   -> { subject, body }  (empty when nothing is saved)
// PUT /api/admin/email-template   -> body { subject, body } saves it
//                                    body { reset: true } goes back to the built-in wording
// The words {name} {first} {score} {total} {percent} {class} are filled in by the
// admin page for each student.
// ==========================================
const TEMPLATE_KEY = "reportEmailTemplate";

export const getEmailTemplate = async (req, res) => {
  try {
    const row = await AppSetting.findOne({ key: TEMPLATE_KEY }).lean();
    return res.status(200).json({
      subject: clean(row?.value?.subject, 200),
      body: clean(row?.value?.body, 5000),
    });
  } catch (err) {
    console.log("GET EMAIL TEMPLATE ERROR:", err);
    return res.status(500).json({ message: "Could not load the default message." });
  }
};

export const saveEmailTemplate = async (req, res) => {
  try {
    if (req.body?.reset === true) {
      await AppSetting.deleteOne({ key: TEMPLATE_KEY });
      return res.status(200).json({ subject: "", body: "" });
    }

    const subject = clean(req.body?.subject, 200);
    const body = clean(req.body?.body, 5000);

    if (!subject) {
      return res.status(400).json({ message: "Please write a subject." });
    }
    if (body.length < 10) {
      return res.status(400).json({ message: "Please write the message." });
    }

    await AppSetting.findOneAndUpdate(
      { key: TEMPLATE_KEY },
      { key: TEMPLATE_KEY, value: { subject, body } },
      { upsert: true, new: true }
    );

    return res.status(200).json({ subject, body });
  } catch (err) {
    console.log("SAVE EMAIL TEMPLATE ERROR:", err);
    return res.status(500).json({ message: "Could not save the default message." });
  }
};
