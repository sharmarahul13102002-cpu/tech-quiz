// ==========================================================
// DEMO: makes ONE enrolled student finish all 5 Foundation modules, so the
// certificates (5 module certificates + the Foundation certificate + the
// 7-day streak badge) show on the Student Dashboard.
//
//   Run from the "server" folder:
//     node scripts/seed-certificate-demo.js                       (the most recently enrolled Grade 3-4 student)
//     node scripts/seed-certificate-demo.js SM-271026-000001      (a particular student, by enrollment number)
//
// The student must already be enrolled (Enroll form with a demo parent e-mail, or admin "Add student").
// What it adds for that student only:
//   - attendance (present, stayed 55 minutes) for every class of modules 1-5
//   - all 5 Class 4 worksheets submitted (with the correct answers)
//   - 7 active days in a row, and module quiz "After" scores for the parent report
// Missing classes are created as demo classes (link starts with https://example.com/demo)
// and demo classes that are still in the future are moved to the past. REAL classes are never changed;
// if a real class is still in the future the student cannot finish that module yet.
// Take it out later:  node scripts/remove-demo.js   (and delete this student in the admin panel if you want)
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
import { normNo } from "../utils/enrollmentTools.js";

const GROUP = "3-4";
const DEMO_LINK = "https://example.com/demo";
const ARG_NO = normNo(process.argv[2] || "");
let EMAIL = ""; // the student's own (internal) id, filled in below
const DAY = 86400000;
const MIN = 60000;
const cur = CURRICULUM[GROUP];

(async () => {
  try {
    await connectDB();
    for (let i = 0; i < 60 && mongoose.connection.readyState !== 1; i++) await new Promise((r) => setTimeout(r, 500));
    if (mongoose.connection.readyState !== 1) throw new Error("Could not connect to the database. Is the .env file in the server folder?");

    const enr = ARG_NO
      ? await Enrollment.findOne({ enrollmentNo: ARG_NO })
      : await Enrollment.findOne({ classGroup: GROUP, enrollmentNo: { $exists: true, $ne: "" } }).sort({ enrolledAt: -1 });
    if (!enr) throw new Error(ARG_NO ? `${ARG_NO} is not enrolled.` : `No Grade ${GROUP} student found. Enroll one first (Enroll form with grade 3 or 4, or admin "Add student").`);
    if (enr.classGroup !== GROUP) throw new Error(`${enr.name} is in class group ${enr.classGroup}. The demo is for Grade ${GROUP} (choose grade 3 or 4 on the Enroll form).`);
    EMAIL = enr.email;

    const lastClass = Math.max(...cur.modules.map((m) => m.to));
    const now = Date.now();
    const skipped = [];
    let created = 0;

    // ---- classes 1..lastClass, all in the past
    for (let n = 1; n <= lastClass; n++) {
      const date = istDay(new Date(now - (lastClass + 3 - n) * DAY));
      let c = await LiveClass.findOne({ classGroup: GROUP, classNo: n });
      if (!c) {
        c = await LiveClass.create({
          classGroup: GROUP, classNo: n, topic: cur.topics[n - 1] || "", date, startTime: "17:00", endTime: "18:00",
          liveUrl: `${DEMO_LINK}-live/class-${n}`, recordingUrl: `${DEMO_LINK}-recording/class-${n}`,
        });
        created += 1;
      } else if (endsAt(c).getTime() > now) {
        if (String(c.liveUrl || "").startsWith(DEMO_LINK)) {
          c.date = date; c.startTime = "17:00"; c.endTime = "18:00";
          await c.save();
        } else {
          skipped.push(n);
          continue;
        }
      }
      // attendance: joined 2 minutes after the start, stayed 55 minutes, marked present
      const start = startsAt(c);
      const joinedAt = new Date(start.getTime() + 2 * MIN);
      await Attendance.updateOne(
        { liveClassId: c._id, email: EMAIL },
        {
          $set: {
            classGroup: GROUP, classNo: n, name: enr.name,
            joinedAt, lastSeenAt: new Date(joinedAt.getTime() + 55 * MIN), markedAt: new Date(start.getTime() + 5 * MIN),
          },
        },
        { upsert: true }
      );
    }

    // ---- worksheets (correct answers)
    let ws = 0;
    for (const w of WORKSHEETS.filter((x) => x.classGroup === GROUP)) {
      const answers = {};
      for (const q of w.questions) answers[q.n] = q.parts.map((p) => String(p.accept[0]));
      const g = gradeWorksheet(w, answers);
      await WorksheetSubmission.updateOne(
        { email: EMAIL, worksheetId: w.id },
        { $setOnInsert: { classGroup: GROUP, answers, explanations: {}, score: g.score, maxScore: g.max, byLevel: g.byLevel, submittedAt: new Date(now - 2 * DAY), late: false } },
        { upsert: true }
      );
      ws += 1;
    }

    // ---- 7 active days in a row (today and the 6 days before)
    for (let i = 0; i < 7; i++) {
      await ActivityDay.updateOne({ email: EMAIL, day: istDay(new Date(now - i * DAY)) }, { $addToSet: { sources: "class" } }, { upsert: true });
    }

    // ---- module quiz "After" scores (shown in the parent report)
    const scores = [82, 88, 76, 90, 85];
    for (const m of cur.modules.filter((x) => x.num <= 5)) {
      await ModuleScore.updateOne({ email: EMAIL, module: m.num }, { $set: { percent: scores[m.num - 1] || 80 } }, { upsert: true });
    }

    console.log(`\nDone for ${enr.name} (${enr.enrollmentNo || "no enrollment number yet"}).`);
    console.log(`  Classes 1-${lastClass}: attended (${created} demo classes created).`);
    console.log(`  ${ws} worksheets submitted, 7-day streak, module scores added.`);
    if (skipped.length) console.log(`  NOTE: real classes ${skipped.join(", ")} are still in the future, so their modules cannot be finished yet.`);
    console.log(`  Now open the Student Dashboard and sign in with: ${enr.name} + ${enr.enrollmentNo} + ${enr.parentEmail}. The certificates appear.\n`);
  } catch (err) {
    console.error("\nDid not finish:", err.message, "\n");
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();