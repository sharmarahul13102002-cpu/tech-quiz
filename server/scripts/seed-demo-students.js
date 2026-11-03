// ==========================================================
// DEMO STUDENTS: creates 3 paid students (one per demo parent e-mail) and gives each
// about 70% progress, so you can sign in and download the module certificates.
//
//   Run from the "server" folder:   node scripts/seed-demo-students.js
//   (safe to run again: nothing is duplicated)
//
// Each student: Grade 3-4, Accelerator plan, enrollment number, classes 1-17 of 25 attended (68%),
// so Modules 1, 2 and 3 are complete (3 certificates) and Module 4 is half done.
// Classes 18-25 stay in the future. Demo classes (link starts with https://example.com/demo) are created if missing.
// Take the demo data out later:  node scripts/reset-enrollments.js
// ==========================================================
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import LiveClass from "../model/LiveClass.js";
import Attendance from "../model/Attendance.js";
import Enrollment from "../model/Enrollment.js";
import ActivityDay from "../model/ActivityDay.js";
import ModuleScore from "../model/ModuleScore.js";
import WorksheetSubmission from "../model/WorksheetSubmission.js";
import { CURRICULUM } from "../utils/curriculum.js";
import { WORKSHEETS, gradeWorksheet } from "../utils/worksheets.js";
import { endsAt, startsAt } from "../utils/classEngine.js";
import { istDay } from "../utils/streaks.js";
import { internalEmail, markPaid, nextEnrollmentNo } from "../utils/enrollmentTools.js";
import { normName } from "../utils/levelResult.js";

const GROUP = "3-4";
const DEMO_LINK = "https://example.com/demo";
const DAY = 86400000;
const MIN = 60000;
const DONE_UPTO = 17; // classes 1..17 attended = 68% of 25
const cur = CURRICULUM[GROUP];
const lastClass = Math.max(...cur.modules.map((m) => m.to));

const STUDENTS = [
  { name: "Rahul Sharma", parentName: "Mr. Sharma", parentEmail: "sharma.rahul13102002@gmail.com" },
  { name: "Aarav Sharma", parentName: "Mr. Sharma", parentEmail: "sharma.rahul13sharma@gmail.com" },
  { name: "Diya Sharma", parentName: "Mr. Sharma", parentEmail: "sharma.rahul13oct@gmail.com" },
];

(async () => {
  try {
    await connectDB();
    for (let i = 0; i < 60 && mongoose.connection.readyState !== 1; i++) await new Promise((r) => setTimeout(r, 500));
    if (mongoose.connection.readyState !== 1) throw new Error("Could not connect to the database. Is the .env file in the server folder?");

    // ---- classes: 1..17 in the past, 18..25 in the future (demo ones are created if missing)
    const now = Date.now();
    const classes = {};
    const skipped = [];
    for (let n = 1; n <= lastClass; n++) {
      const date = istDay(new Date(now + (n - DONE_UPTO - 1) * DAY)); // class 17 = yesterday, 18 = today+...
      let c = await LiveClass.findOne({ classGroup: GROUP, classNo: n });
      if (!c) {
        c = await LiveClass.create({
          classGroup: GROUP, classNo: n, topic: cur.topics[n - 1] || "", date, startTime: "17:00", endTime: "18:00",
          liveUrl: `${DEMO_LINK}-live/class-${n}`, recordingUrl: `${DEMO_LINK}-recording/class-${n}`,
        });
      } else if (n <= DONE_UPTO && endsAt(c).getTime() > now) {
        if (String(c.liveUrl || "").startsWith(DEMO_LINK)) {
          c.date = date; c.startTime = "17:00"; c.endTime = "18:00";
          await c.save();
        } else {
          skipped.push(n);
        }
      }
      classes[n] = c;
    }

    const out = [];
    for (const s of STUDENTS) {
      // ---- the student (once)
      let enr = (await Enrollment.find({ parentEmail: s.parentEmail })).find((r) => normName(r.name) === normName(s.name));
      if (!enr) {
        const enrollmentNo = await nextEnrollmentNo();
        enr = await Enrollment.create({
          enrollmentNo, email: internalEmail(enrollmentNo), name: s.name, parentName: s.parentName, parentEmail: s.parentEmail,
          parentMobile: "9999999999", grade: "4", classGroup: GROUP, plan: "accelerator", source: "demo",
          paymentStatus: "paid", paymentMode: "demo", paidAt: new Date(), enrolledAt: new Date(now - 20 * DAY),
        });
      }
      await markPaid(enr, { mode: "demo", sendMails: false });
      const EMAIL = enr.email;

      // ---- attendance for classes 1..17 (joined 2 min after start, stayed 55 min)
      for (let n = 1; n <= DONE_UPTO; n++) {
        const c = classes[n];
        if (skipped.includes(n)) continue;
        const start = startsAt(c);
        const joinedAt = new Date(start.getTime() + 2 * MIN);
        await Attendance.updateOne(
          { liveClassId: c._id, email: EMAIL },
          { $set: { classGroup: GROUP, classNo: n, name: enr.name, joinedAt, lastSeenAt: new Date(joinedAt.getTime() + 55 * MIN), markedAt: new Date(start.getTime() + 5 * MIN) } },
          { upsert: true }
        );
      }

      // ---- worksheets (Module 1), correct answers
      for (const w of WORKSHEETS.filter((x) => x.classGroup === GROUP)) {
        const answers = {};
        for (const q of w.questions) answers[q.n] = q.parts.map((p) => String(p.accept[0]));
        const g = gradeWorksheet(w, answers);
        await WorksheetSubmission.updateOne(
          { email: EMAIL, worksheetId: w.id },
          { $setOnInsert: { classGroup: GROUP, answers, explanations: {}, score: g.score, maxScore: g.max, byLevel: g.byLevel, submittedAt: new Date(now - 2 * DAY), late: false } },
          { upsert: true }
        );
      }

      // ---- 7 active days, and quiz scores for the finished modules (1-3)
      for (let i = 0; i < 7; i++) {
        await ActivityDay.updateOne({ email: EMAIL, day: istDay(new Date(now - i * DAY)) }, { $addToSet: { sources: "class" } }, { upsert: true });
      }
      const scores = [82, 88, 76];
      for (const m of cur.modules.filter((x) => x.num <= 3)) {
        await ModuleScore.updateOne({ email: EMAIL, module: m.num }, { $set: { percent: scores[m.num - 1] } }, { upsert: true });
      }
      out.push(`  ${enr.enrollmentNo}   ${enr.name}   ${s.parentEmail}`);
    }

    console.log("\nDemo students ready (about 70% done: Modules 1-3 complete, Module 4 half):\n");
    console.log(out.join("\n"));
    if (skipped.length) console.log(`\n  NOTE: real classes ${skipped.join(", ")} are still in the future, so progress is lower.`);
    console.log("\nSign in on the Student Dashboard with: child's name + enrollment number + parent e-mail (from the list above).\n");
  } catch (err) {
    console.error("\nDid not finish:", err.message, "\n");
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();