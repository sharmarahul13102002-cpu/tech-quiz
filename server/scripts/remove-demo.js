// ==========================================================
// Removes ALL demo data made by seed-demo.js. Run from the "server" folder:
//   node scripts/remove-demo.js
// Only demo things are removed:
//   - classes whose live link starts with https://example.com/demo (and their attendance)
//   - students whose e-mail ends with @demo.bhanzu.test
// Real classes, real students and real attendance are never touched.
// ==========================================================
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import LiveClass from "../model/LiveClass.js";
import Attendance from "../model/Attendance.js";
import Enrollment from "../model/Enrollment.js";

const DEMO_LINK = "https://example.com/demo";
const DEMO_EMAIL = /@demo\.bhanzu\.test$/;

(async () => {
  try {
    await connectDB();
    for (let i = 0; i < 60 && mongoose.connection.readyState !== 1; i++) await new Promise((r) => setTimeout(r, 500));
    if (mongoose.connection.readyState !== 1) throw new Error("Could not connect to the database.");

    const classes = await LiveClass.find({ liveUrl: new RegExp(`^${DEMO_LINK}`) }).select("_id");
    const ids = classes.map((c) => c._id);
    const a = await Attendance.deleteMany({ $or: [{ liveClassId: { $in: ids } }, { email: DEMO_EMAIL }] });
    const c = await LiveClass.deleteMany({ _id: { $in: ids } });
    const e = await Enrollment.deleteMany({ email: DEMO_EMAIL });

    console.log(`\nDemo data removed: ${c.deletedCount} classes, ${a.deletedCount} attendance records, ${e.deletedCount} demo students.\n`);
  } catch (err) {
    console.error("\nCould not remove the demo data:", err.message, "\n");
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
