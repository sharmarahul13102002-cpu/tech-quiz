// ==========================================================
// FRESH START for the quiz. Run from the "server" folder:
//   node scripts/clear-quiz-responses.js          (only shows counts, deletes NOTHING)
//   node scripts/clear-quiz-responses.js YES      (really deletes)
// Deletes: quiz results (Enrollment Test Data / Report Cards), running test sessions,
// proctoring snapshot records + the photos on Cloudinary, quiz activity counters.
// NOT touched: quizzes/questions/answer key, Enrollments, Live Classes, Attendance, certificates.
// ==========================================================
import "dotenv/config";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";
import { connectDB } from "../config/db.js";
import Result from "../model/Result.js";
import TestSession from "../model/TestSession.js";
import ProctoringSnapshot from "../model/ProctoringSnapshot.js";
import ActivityEvent from "../model/ActivityEvent.js";

const go = process.argv[2] === "YES";

(async () => {
  await connectDB();
  console.log("Database:", mongoose.connection.name);
  const counts = {
    results: await Result.countDocuments(),
    sessions: await TestSession.countDocuments(),
    snapshots: await ProctoringSnapshot.countDocuments(),
    activity: await ActivityEvent.countDocuments(),
  };
  console.log("Found:", counts);
  if (!go) {
    console.log("\nNothing deleted. To really delete run:  node scripts/clear-quiz-responses.js YES");
    return;
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  if (!process.env.CLOUDINARY_API_KEY) {
    console.log("CLOUDINARY keys missing in .env - stopping, nothing deleted.");
    return;
  }

  // 1) photos on Cloudinary (100 at a time)
  const keys = (await ProctoringSnapshot.distinct("storageKey")).filter(Boolean);
  let photosDeleted = 0;
  for (let i = 0; i < keys.length; i += 100) {
    const batch = keys.slice(i, i + 100);
    try {
      const r = await cloudinary.api.delete_resources(batch, { resource_type: "image", type: "upload" });
      photosDeleted += Object.values(r.deleted || {}).filter((v) => v === "deleted").length;
    } catch (e) {
      console.log("Cloudinary batch failed:", e.message || e);
    }
  }
  // anything left in the proctoring folder (e.g. orphan photos)
  try {
    await cloudinary.api.delete_resources_by_prefix("tech-quiz/proctoring/", { resource_type: "image" });
  } catch (e) {
    console.log("Folder sweep skipped:", e.message || e);
  }
  console.log("Cloudinary photos deleted:", photosDeleted, "of", keys.length);

  // 2) database records
  const a = await Result.deleteMany({});
  const b = await TestSession.deleteMany({});
  const c = await ProctoringSnapshot.deleteMany({});
  const d = await ActivityEvent.deleteMany({});
  console.log("Deleted -> results:", a.deletedCount, "| sessions:", b.deletedCount,
    "| snapshots:", c.deletedCount, "| activity:", d.deletedCount);
  console.log("Done. Quiz is fresh.");
})()
  .catch((e) => console.error("ERROR:", e.message))
  .finally(() => mongoose.disconnect());