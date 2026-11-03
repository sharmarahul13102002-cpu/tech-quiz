// ==========================================================
// DEMO DATA for the Student Dashboard and the Admin panel.
//   Put it in :  node scripts/seed-demo.js
//   Take it out:  node scripts/remove-demo.js
// Run from the "server" folder. It is safe to run again: it first removes the old demo data,
// then makes it fresh (the "live now" class is moved to the current time).
//
// Demo things are easy to spot and are never mixed with real ones:
//   - demo classes have a link that starts with https://example.com/demo (these links do not work)
//   - demo students have an e-mail ending with @demo.bhanzu.test
// Your real classes and students are never touched.
// ==========================================================
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import LiveClass from "../model/LiveClass.js";
import Attendance from "../model/Attendance.js";
import Enrollment from "../model/Enrollment.js";
import { CURRICULUM } from "../utils/curriculum.js";

const GROUP = "3-4";
const DEMO_LINK = "https://example.com/demo";
const DEMO_DOMAIN = "@demo.bhanzu.test";
const YOU = (process.argv[2] || "sharma.rahul13102002@gmail.com").trim().toLowerCase();

const MIN = 60000;
const DAY = 24 * 60 * MIN;
const topics = CURRICULUM[GROUP].topics;

// "YYYY-MM-DD" and "HH:MM" in Indian time
const ist = (d) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
const at = (date, time) => new Date(`${date}T${time}:00+05:30`);

async function waitForDb() {
  await connectDB();
  for (let i = 0; i < 60 && mongoose.connection.readyState !== 1; i++) await new Promise((r) => setTimeout(r, 500));
  if (mongoose.connection.readyState !== 1) throw new Error("Could not connect to the database. Is the .env file in the server folder?");
}

async function removeDemo() {
  const old = await LiveClass.find({ liveUrl: new RegExp(`^${DEMO_LINK}`) }).select("_id");
  const ids = old.map((c) => c._id);
  await Attendance.deleteMany({ $or: [{ liveClassId: { $in: ids } }, { email: new RegExp(`${DEMO_DOMAIN.replace(".", "\\.")}$`) }] });
  await LiveClass.deleteMany({ _id: { $in: ids } });
  await Enrollment.deleteMany({ email: new RegExp(`${DEMO_DOMAIN.replace(".", "\\.")}$`) });
}

(async () => {
  try {
    await waitForDb();

    const you = await Enrollment.findOne({ email: YOU });
    if (!you) throw new Error(`"${YOU}" is not in the enrollments. Enroll this e-mail first, or run:  node scripts/seed-demo.js your-enrolled-email@example.com`);
    if (you.classGroup !== GROUP) console.log(`Note: ${YOU} is in class group ${you.classGroup}, not ${GROUP}. The demo classes are for ${GROUP}, so this e-mail will not see them.`);

    await removeDemo();

    // Do not clash with real classes that use the same class numbers
    const NUMBERS = Array.from({ length: 14 }, (_, i) => i + 1);
    const clash = await LiveClass.find({ classGroup: GROUP, classNo: { $in: NUMBERS } }).select("classNo");
    if (clash.length) throw new Error(`Real classes already exist for class numbers ${clash.map((c) => c.classNo).join(", ")} of Grade ${GROUP}. Demo data was not added (nothing real was changed).`);

    // ---- classes: 1-8 done, 9 is live right now, 10-14 coming up
    const now = new Date();
    const docs = [];
    for (const n of NUMBERS) {
      let date, startTime, endTime;
      if (n < 9) {
        date = ist(new Date(now.getTime() - (9 - n) * 3 * DAY)).date;
        startTime = "17:00";
        endTime = "18:00";
      } else if (n === 9) {
        const s = ist(new Date(now.getTime() - 10 * MIN));
        const e = ist(new Date(now.getTime() + 50 * MIN));
        date = s.date;
        startTime = s.time;
        endTime = e.date === s.date && e.time > s.time ? e.time : "23:59";
      } else {
        date = ist(new Date(now.getTime() + (n - 9) * 3 * DAY)).date;
        startTime = "17:00";
        endTime = "18:00";
      }
      docs.push({
        classGroup: GROUP,
        classNo: n,
        topic: topics[n - 1],
        date,
        startTime,
        endTime,
        liveUrl: `${DEMO_LINK}-live/class-${n}`,
        recordingUrl: n <= 6 ? `${DEMO_LINK}-recording/class-${n}` : "", // classes 7 and 8: "Not added yet"
      });
    }
    const classes = await LiveClass.insertMany(docs);
    const byNo = new Map(classes.map((c) => [c.classNo, c]));

    // ---- demo students (they copy the plan of your enrolled e-mail)
    const people = [
      { name: "Aarav Mehta", key: "aarav", stay: [57, 55, 58, 50, 56, 54, 52, 57], skip: [] },
      { name: "Diya Patel", key: "diya", stay: [55, 56, 0, 52, 54, 0, 50, 55], skip: [3, 6] },
      { name: "Kabir Singh", key: "kabir", stay: [50, 0, 48, 0, 52, 49, 0, 51], skip: [2, 4, 7] },
      { name: "Meera Nair", key: "meera", stay: [58, 57, 56, 58, 55, 57, 56, 58], skip: [] },
    ];
    await Enrollment.insertMany(
      people.map((p) => ({ name: p.name, email: `demo.${p.key}${DEMO_DOMAIN}`, classGroup: GROUP, plan: you.plan, enrolledAt: new Date(now.getTime() - 40 * DAY) }))
    );

    // ---- attendance for classes 1-8
    const rows = [];
    const add = (c, email, name, stay, marked) => {
      const start = at(c.date, c.startTime);
      const joinedAt = new Date(start.getTime() + 2 * MIN);
      rows.push({
        liveClassId: c._id,
        classGroup: GROUP,
        classNo: c.classNo,
        email,
        name,
        joinedAt,
        lastSeenAt: new Date(joinedAt.getTime() + stay * MIN),
        markedAt: marked ? new Date(start.getTime() + 5 * MIN) : null,
      });
    };
    // you: present in 1-6, joined but forgot to mark in 7 (shows Absent with minutes), present in 8
    [[1, 55], [2, 52], [3, 58], [4, 50], [5, 54], [6, 56]].forEach(([n, s]) => add(byNo.get(n), YOU, you.name, s, true));
    add(byNo.get(7), YOU, you.name, 18, false);
    add(byNo.get(8), YOU, you.name, 56, true);
    // the demo students
    for (const p of people) {
      for (let n = 1; n <= 8; n++) {
        const stay = p.stay[n - 1];
        if (stay > 0) add(byNo.get(n), `demo.${p.key}${DEMO_DOMAIN}`, p.name, stay, true);
      }
    }
    await Attendance.insertMany(rows);

    console.log("\nDemo data is ready.");
    console.log(`  Grade ${GROUP}: 8 classes done, class 9 is LIVE NOW, 5 classes coming up.`);
    console.log(`  ${people.length} demo students and attendance for ${YOU}.`);
    console.log("  Demo links do not work on purpose (https://example.com/demo...).");
    console.log("  To remove everything demo later:  node scripts/remove-demo.js\n");
  } catch (err) {
    console.error("\nDemo data was NOT added:", err.message, "\n");
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
