// ==========================================================
// Deletes ALL student feedback (the "Student feedback" list in the admin panel).
// Run from the "server" folder:
//   node scripts/clear-feedback.js          (only shows the count, deletes NOTHING)
//   node scripts/clear-feedback.js YES      (really deletes)
// Nothing else is touched.
// ==========================================================
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import * as FeedbackModule from "../model/Feedback.js";

const Feedback = FeedbackModule.default || FeedbackModule.Feedback;
const go = process.argv[2] === "YES";

(async () => {
  await connectDB();
  console.log("Database:", mongoose.connection.name);
  const n = await Feedback.countDocuments();
  console.log("Feedback found:", n);
  if (!go) {
    console.log("\nNothing deleted. To really delete run:  node scripts/clear-feedback.js YES");
    return;
  }
  const r = await Feedback.deleteMany({});
  console.log("Feedback deleted:", r.deletedCount, "- Done.");
})()
  .catch((e) => console.error("ERROR:", e.message))
  .finally(() => mongoose.disconnect());