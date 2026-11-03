// ==========================================================
// CLEAN START for testing. Run from the "server" folder:
//   node scripts/reset-enrollments.js
// Deletes ALL enrolled students and everything that belongs to them
// (attendance, worksheets, scores, certificates, streak days, report logs, sign-in codes and sessions),
// the demo classes made by seed-demo.js, and restarts the enrollment serial from 000001.
// Real (non-demo) live classes are NOT touched.
// Use only while testing. Never run this once real students have paid.
// ==========================================================
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import Enrollment from "../model/Enrollment.js";
import Attendance from "../model/Attendance.js";
import WorksheetSubmission from "../model/WorksheetSubmission.js";
import ModuleScore from "../model/ModuleScore.js";
import Certificate from "../model/Certificate.js";
import ActivityDay from "../model/ActivityDay.js";
import ReportLog from "../model/ReportLog.js";
import StudentOtp from "../model/StudentOtp.js";
import StudentSession from "../model/StudentSession.js";
import LiveClass from "../model/LiveClass.js";
import Counter from "../model/Counter.js";

(async () => {
  try {
    await connectDB();
    for (let i = 0; i < 60 && mongoose.connection.readyState !== 1; i++) await new Promise((r) => setTimeout(r, 500));
    if (mongoose.connection.readyState !== 1) throw new Error("Could not connect to the database.");

    const rows = await Enrollment.find({}).select("email").lean();
    const emails = rows.map((r) => String(r.email || "").toLowerCase());
    const by = { email: { $in: emails } };
    const demoIds = (await LiveClass.find({ liveUrl: /^https:\/\/example\.com\/demo/ }).select("_id").lean()).map((c) => c._id);

    const out = {
      attendance: (await Attendance.deleteMany({ $or: [by, { liveClassId: { $in: demoIds } }] })).deletedCount,
      worksheets: (await WorksheetSubmission.deleteMany(by)).deletedCount,
      scores: (await ModuleScore.deleteMany(by)).deletedCount,
      certificates: (await Certificate.deleteMany(by)).deletedCount,
      activityDays: (await ActivityDay.deleteMany(by)).deletedCount,
      reportLogs: (await ReportLog.deleteMany(by)).deletedCount,
      sessions: (await StudentSession.deleteMany({})).deletedCount,
      codes: (await StudentOtp.deleteMany({})).deletedCount,
      demoClasses: (await LiveClass.deleteMany({ _id: { $in: demoIds } })).deletedCount,
      students: (await Enrollment.deleteMany({})).deletedCount,
    };
    await Counter.deleteOne({ _id: "enrollmentNo" });
    console.log("\nCleared:", out, "\nEnrollment serial restarts from 000001.\n");
  } catch (err) {
    console.error("\nDid not finish:", err.message, "\n");
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
