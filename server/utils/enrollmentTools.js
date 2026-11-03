import Counter from "../model/Counter.js";
import { sendMail } from "./mailer.js";

// ------------------------------------------
// Enrollment numbers:  SM-271026-000001
//   SM       = Speed Math
//   271026   = the day the student enrolled (DDMMYY, Indian time): 27 Oct 2026
//   000001   = running serial number across ALL students. It never resets and never repeats.
// ------------------------------------------
const IST_MS = 5.5 * 3600 * 1000;
export const ddmmyy = (d = new Date()) => {
  let t = new Date(d).getTime();
  if (Number.isNaN(t)) t = Date.now(); // a row with a missing/broken date uses today
  const iso = new Date(t + IST_MS).toISOString(); // YYYY-MM-DDT...
  return `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(2, 4)}`;
};
const pad = (n) => String(n).padStart(6, "0");
export const fmtNo = (serial, date = new Date()) => `SM-${ddmmyy(date)}-${pad(serial)}`;

// Turns whatever a person typed ("sm-271026-1", "SM271026000001", " SM-271026-000001 ") into SM-271026-000001.
// Returns "" if it does not look like an enrollment number.
export const normNo = (v) => {
  const t = String(v ?? "").trim().toUpperCase();
  const m = t.match(/^SM\s*-?\s*(\d{6})\s*-?\s*(\d{1,9})$/);
  return m ? `SM-${m[1]}-${pad(Number(m[2]))}` : "";
};

// The next serial number from the counter (atomic: two students at the same moment never get the same one)
export const nextSerial = async () => {
  const c = await Counter.findOneAndUpdate({ _id: "enrollmentNo" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  return c.seq;
};
export const nextEnrollmentNo = async (date = new Date()) => fmtNo(await nextSerial(), date);

// ------------------------------------------
// Students have no e-mail of their own: everything goes to the PARENT's e-mail.
// Inside the database each student still needs one unique "id", so it is made from the
// enrollment number (sm-271026-000001@students.bhanzu.internal). It is never shown or used to send mail.
// ------------------------------------------
export const INTERNAL_DOMAIN = "@students.bhanzu.internal";
export const internalEmail = (enrollmentNo) => `${String(enrollmentNo).toLowerCase()}${INTERNAL_DOMAIN}`;
export const isInternalEmail = (e) => String(e || "").toLowerCase().endsWith(INTERNAL_DOMAIN);

// ------------------------------------------
// Grade -> class group
// ------------------------------------------
export const GRADES = ["1", "2", "3", "4", "5", "6", "7+"];
export const classGroupFromGrade = (grade) => {
  const g = String(grade || "").trim();
  if (g === "1" || g === "2") return "1-2";
  if (g === "3" || g === "4") return "3-4";
  if (GRADES.includes(g)) return "5-7";
  return "";
};
export const gradeLabel = (row) =>
  row.grade ? (row.grade === "7+" ? "7 and above" : row.grade) : String(row.classGroup || "").replace("-", "–");

// ------------------------------------------
// TEMPORARY: until the real payment tool is connected, "payment successful" is
// shown for these e-mails (the student e-mail OR the parent e-mail on the form).
// Change the list with DEMO_PAID_EMAILS in the .env file (comma separated).
// When the real payment is connected, remove isDemoPaid() from publicEnroll
// (controllers/enrollmentController.js) and call markPaid() from the payment result instead.
// ------------------------------------------
const DEMO_PAID = (
  process.env.DEMO_PAID_EMAILS ||
  "sharma.rahul13102002@gmail.com,sharma.rahul13sharma@gmail.com,sharma.rahul13oct@gmail.com"
)
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
export const isDemoPaid = (...emails) => emails.some((e) => DEMO_PAID.includes(String(e || "").trim().toLowerCase()));

// ------------------------------------------
// The "you are enrolled" e-mail: to the student AND the parent
// ------------------------------------------
export const welcomeMail = (row) => ({
  subject: `${row.name} has successfully enrolled in Bhanzu Speed Math (Grade ${gradeLabel(row)})`,
  body:
    `Hi,\n\n` +
    `${row.name} has successfully enrolled in Bhanzu Speed Math for Grade ${gradeLabel(row)}.\n\n` +
    `Enrollment number: ${row.enrollmentNo}\n\n` +
    `Parents can access their child's dashboard on the Speed Math website (Student Dashboard) using the child's name, this enrollment number and the parent e-mail.\n\n` +
    `Team Bhanzu`,
});

// Sent to the parent e-mail only (students have no e-mail of their own)
export const sendWelcome = async (row) => {
  if (!row.parentEmail) return false;
  const { subject, body } = welcomeMail(row);
  try {
    await sendMail({ to: row.parentEmail, subject, body });
    return true;
  } catch (err) {
    console.log(`Welcome e-mail to ${row.parentEmail} failed:`, err?.message || err);
    return false;
  }
};

// ------------------------------------------
// "Payment successful": give the number, mark paid, send the e-mails.
// Safe to call twice: a student who already has a number is left as is.
// ------------------------------------------
export const markPaid = async (row, { mode = "", ref = "", sendMails = true } = {}) => {
  if (!row.enrollmentNo) {
    for (let tries = 0; tries < 5; tries++) {
      try {
        row.enrollmentNo = await nextEnrollmentNo();
        row.paymentStatus = "paid";
        row.paidAt = new Date();
        if (mode) row.paymentMode = mode;
        if (ref) row.paymentRef = ref;
        await row.save();
        break;
      } catch (e) {
        row.enrollmentNo = undefined;
        if (e?.code !== 11000 || tries === 4) throw e;
      }
    }
  }
  if (sendMails && !row.welcomeSentAt) {
    const sent = await sendWelcome(row);
    if (sent) {
      row.welcomeSentAt = new Date();
      await row.save();
    }
  }
  return row;
};