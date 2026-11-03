// ==========================================================
// Gives an enrollment number (SM-271026-000001 style) to students who need one:
//   - students who have no number yet (enrolled before numbers existed)
//   - students who got a test number in the old format (BZ-SM-000123): converted, the serial stays the same
// The date inside the number is the student's enrollment date. Oldest enrollment gets the smallest serial.
// No e-mails are sent.
//   Run from the "server" folder:   node scripts/backfill-enrollment-numbers.js
// Safe to run again: students who already have a new-format number are left alone.
// ==========================================================
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import Enrollment from "../model/Enrollment.js";
import Counter from "../model/Counter.js";
import { fmtNo, nextSerial } from "../utils/enrollmentTools.js";

(async () => {
  try {
    await connectDB();
    for (let i = 0; i < 60 && mongoose.connection.readyState !== 1; i++) await new Promise((r) => setTimeout(r, 500));
    if (mongoose.connection.readyState !== 1) throw new Error("Could not connect to the database. Is the .env file in the server folder?");

    let n = 0;

    // 0) repair dates that were typed into MongoDB as text/objects (e.g. { "$date": "2026-10-22T00:00:00Z" }) instead of real dates
    const toDate = (v) => {
      const x = v && typeof v === "object" && !(v instanceof Date) && v.$date ? v.$date : v;
      const d = new Date(x);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    for (const r of await Enrollment.collection.find({}).toArray()) {
      const fix = {};
      for (const f of ["enrolledAt", "paidAt", "welcomeSentAt"]) {
        if (r[f] != null && !(r[f] instanceof Date)) {
          const d = toDate(r[f]);
          if (d) fix[f] = d;
          else await Enrollment.collection.updateOne({ _id: r._id }, { $unset: { [f]: "" } });
        }
      }
      if (Object.keys(fix).length) {
        await Enrollment.collection.updateOne({ _id: r._id }, { $set: fix });
        console.log(`  fixed date format: ${r.name}`);
      }
    }

    // 1) old test numbers BZ-SM-000123  ->  SM-DDMMYY-000123 (same serial)
    const old = await Enrollment.find({ enrollmentNo: /^BZ-SM-\d+$/ }).sort({ enrolledAt: 1, _id: 1 }).lean();
    let maxSerial = 0;
    for (const r of old) {
      const serial = Number(r.enrollmentNo.replace(/\D/g, ""));
      maxSerial = Math.max(maxSerial, serial);
      const no = fmtNo(serial, r.paidAt || r.enrolledAt || new Date());
      await Enrollment.updateOne({ _id: r._id }, { $set: { enrollmentNo: no } });
      console.log(`  ${r.enrollmentNo}  ->  ${no}  ${r.name}`);
      n += 1;
    }
    if (maxSerial) await Counter.updateOne({ _id: "enrollmentNo" }, { $max: { seq: maxSerial } }, { upsert: true });

    // 2) students with no number at all
    const rows = await Enrollment.find({
      $or: [{ enrollmentNo: { $exists: false } }, { enrollmentNo: null }, { enrollmentNo: "" }],
      paymentStatus: { $ne: "pending" },
    })
      .sort({ enrolledAt: 1, _id: 1 })
      .lean();
    for (const r of rows) {
      const no = fmtNo(await nextSerial(), r.enrolledAt || new Date());
      await Enrollment.updateOne(
        { _id: r._id },
        { $set: { enrollmentNo: no, paymentStatus: "paid", paidAt: r.enrolledAt || new Date(), source: r.source || "admin" } }
      );
      console.log(`  ${no}  ${r.name}  (${r.email})`);
      n += 1;
    }
    console.log(`\nDone. ${n} student(s) updated.\n`);
  } catch (err) {
    console.error("\nDid not finish:", err.message, "\n");
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();