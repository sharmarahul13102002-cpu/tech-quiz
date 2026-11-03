import { CURRICULUM } from "./curriculum.js";

// ==========================================
// All the attendance / dashboard rules live here as plain functions
// (no database), so they can be tested on their own.
// Times are India time (+05:30).
// ==========================================

export const OPEN_BEFORE_MIN = 10; // join link and Present button open this many minutes before the class
const IST = "+05:30";

export const startsAt = (c) => new Date(`${c.date}T${c.startTime}:00${IST}`);
export const endsAt = (c) => new Date(`${c.date}T${c.endTime}:00${IST}`);
export const classLengthMin = (c) => Math.max(1, Math.round((endsAt(c) - startsAt(c)) / 60000));

export const timeLabel = (d) =>
  d
    ? new Date(d)
        .toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true })
        .toUpperCase()
    : "";

const hhmmLabel = (hhmm) => timeLabel(new Date(`2000-01-01T${hhmm}:00${IST}`));

// ---------- rules ----------
export const canJoin = (c, now = new Date()) => {
  if (now < new Date(startsAt(c).getTime() - OPEN_BEFORE_MIN * 60000))
    return { ok: false, code: "too_early", message: `The class opens ${OPEN_BEFORE_MIN} minutes before it starts.` };
  if (now > endsAt(c)) return { ok: false, code: "ended", message: "This class has ended." };
  return { ok: true };
};

export const canMark = (c, att, now = new Date()) => {
  if (!att?.joinedAt) return { ok: false, code: "not_joined", message: "Please join the class first." };
  if (att.markedAt) return { ok: false, code: "already", message: "Your attendance is already marked." };
  if (now > endsAt(c)) return { ok: false, code: "ended", message: "Attendance is closed because the class has ended." };
  return { ok: true };
};

// Minutes the student stayed: joined -> last "still here" signal, never beyond the class end or length
export const minutesIn = (c, att) => {
  if (!att?.joinedAt) return 0;
  const end = Math.min(new Date(att.lastSeenAt || att.joinedAt).getTime(), endsAt(c).getTime());
  const mins = Math.round((end - new Date(att.joinedAt).getTime()) / 60000);
  return Math.max(1, Math.min(classLengthMin(c), mins));
};

// A student counts as Present only if they marked attendance AND stayed at least
// PRESENT_MIN minutes (40 of a 60-minute class). Shorter classes: two thirds of the length.
export const PRESENT_MIN = 40;
export const needMinutes = (c) => Math.min(PRESENT_MIN, Math.ceil((classLengthMin(c) * 2) / 3));
export const stayedEnough = (c, att) => !!att?.markedAt && minutesIn(c, att) >= needMinutes(c);

// While the class is running, marked = present for now. Once it has ended, the minutes decide.
export const statusOf = (c, att, now = new Date()) => {
  if (att?.markedAt) return now <= endsAt(c) || stayedEnough(c, att) ? "present" : "absent";
  return now > endsAt(c) ? "absent" : "upcoming";
};

// ---------- the student dashboard "classes" block ----------
export const buildClasses = (group, liveClasses, attendances, now = new Date()) => {
  const cur = CURRICULUM[group];
  if (!cur) return null;

  const total = cur.topics.length;
  const moduleOf = (n) => cur.modules.find((m) => n >= m.from && n <= m.to);
  const label = (m) => `${m.tag} · ${m.name}`;
  const byNo = new Map(liveClasses.map((c) => [c.classNo, c]));
  const attOf = new Map(attendances.map((a) => [String(a.liveClassId), a]));

  const sessions = [];
  for (let n = 1; n <= total; n++) {
    const lc = byNo.get(n);
    const row = { n, topic: cur.topics[n - 1], module: moduleOf(n).num, scheduled: !!lc, status: "upcoming" };
    if (lc) {
      const att = attOf.get(String(lc._id));
      row.id = String(lc._id);
      row.date = lc.date;
      row.startLabel = hhmmLabel(lc.startTime);
      row.endLabel = hhmmLabel(lc.endTime);
      row.ended = now > endsAt(lc);
      row.status = statusOf(lc, att, now);
      if (att?.markedAt) row.markedAt = timeLabel(att.markedAt);
      if (att?.joinedAt) row.minutes = minutesIn(lc, att);
      row.needMinutes = needMinutes(lc);
      row.tooShort = !!att?.markedAt && row.ended && !stayedEnough(lc, att); // marked, but left too early
      if (lc.recordingUrl) row.recordingUrl = lc.recordingUrl;
    }
    sessions.push(row);
  }

  const heldRows = sessions.filter((s) => s.scheduled && s.ended);
  const held = heldRows.length;
  const attended = heldRows.filter((s) => s.status === "present").length;

  // ---------- modules ----------
  const modules = cur.modules.map((m) => {
    const rows = sessions.filter((s) => s.module === m.num);
    return { num: m.num, tag: m.tag, name: m.name, topics: m.topics, total: rows.length, done: rows.filter((s) => s.ended).length };
  });
  const current = modules.find((m) => m.done < m.total) || null;

  // ---------- next class ----------
  const upcoming = sessions
    .filter((s) => s.scheduled && !s.ended)
    .sort((a, b) => startsAt(byNo.get(a.n)) - startsAt(byNo.get(b.n)));
  const lastHeld = [...heldRows].sort((a, b) => startsAt(byNo.get(b.n)) - startsAt(byNo.get(a.n)))[0] || null;
  let nextClass = null;
  if (upcoming.length) {
    const nx = upcoming[0];
    const lc = byNo.get(nx.n);
    const att = attOf.get(String(lc._id));
    let state = "upcoming";
    if (att?.markedAt) state = "marked";
    else if (att?.joinedAt) state = "joined";
    else if (canJoin(lc, now).ok) state = "live";
    nextClass = {
      id: nx.id,
      n: nx.n,
      date: nx.date,
      time: `${nx.startLabel} – ${nx.endLabel}`,
      startsAt: startsAt(lc).toISOString(),
      endsAt: endsAt(lc).toISOString(),
      title: nx.topic,
      module: label(moduleOf(nx.n)),
      last: lastHeld ? { n: lastHeld.n, date: lastHeld.date, status: lastHeld.status } : null,
      coming: upcoming.slice(0, 5).map((s) => ({ n: s.n, date: s.date, topic: s.topic })),
      live: {
        state,
        joinedAt: att?.joinedAt ? timeLabel(att.joinedAt) : null,
        markedAt: att?.markedAt ? timeLabel(att.markedAt) : null,
        minutes: att?.joinedAt ? minutesIn(lc, att) : 0,
      },
    };
  }

  // ---------- badges ----------
  let best = 0;
  let run = 0;
  for (const s of [...heldRows].sort((a, b) => a.date.localeCompare(b.date))) {
    run = s.status === "present" ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const byMonth = {};
  for (const s of sessions.filter((x) => x.scheduled)) (byMonth[s.date.slice(0, 7)] ||= []).push(s);
  const perfectMonth = Object.values(byMonth).some((arr) => arr.length >= 2 && arr.every((s) => s.ended && s.status === "present"));

  const ICON = { 1: "🔢", 2: "➕", 3: "➖", 4: "✖️", 5: "➗" };
  const moduleBadges = modules
    .filter((m) => ICON[m.num])
    .map((m) => ({
      icon: ICON[m.num],
      name: `${m.name} star`,
      desc: m.done === m.total ? `Finished the ${m.name} module` : `${m.done} of ${m.total} classes done`,
      on: m.done === m.total,
    }));
  const badges = [
    { icon: "🎒", name: "First class", desc: "Joined your 1st class", on: attended > 0 },
    { icon: "🔥", name: "5 in a row", desc: "5 classes without a miss", on: best >= 5 },
    ...moduleBadges,
    { icon: "🏆", name: "Perfect month", desc: "Attend every class in a month", on: perfectMonth },
    { icon: "🎓", name: `${cur.stage} complete`, desc: `Finish all ${total} classes`, on: held === total && attended === total },
  ];

  // ---------- growth: module quiz scores and trainer note are still SAMPLE (no place records them yet) ----------
  const SCORES = [72, 84, 91, 88, 86, 90];
  const finished = modules.filter((m) => m.done === m.total && m.num <= 5);
  const growth = finished.length
    ? {
        sample: true,
        scores: finished.slice(-4).map((m) => ({ name: m.name, percent: SCORES[(m.num - 1) % SCORES.length] })),
        hasNext: !!current,
        note: {
          after: lastHeld ? `Class ${lastHeld.n}` : "",
          text: "Great work in class! Keep practising a little every day. You are doing great.",
          focus: upcoming[0] ? `${upcoming[0].topic}.` : "revision.",
        },
      }
    : null;

  return {
    sample: false,
    program: { group, stage: cur.stage, levels: cur.levels },
    totalSessions: total,
    heldSessions: held,
    attended,
    attendancePercent: held ? Math.round((attended / held) * 100) : 0,
    sessions,
    nextClass,
    badges,
    growth,
    modulesPercent: Math.round((modules.reduce((a, m) => a + m.done, 0) / total) * 100),
    modules,
  };
};

// ---------- admin: one row per enrolled student for a class ----------
export const attendanceRows = (lc, enrollments, attendances, now = new Date()) => {
  const attOf = new Map(attendances.map((a) => [a.email, a]));
  const len = classLengthMin(lc);
  const ended = now > endsAt(lc);
  return enrollments
    .map((e) => {
      const a = attOf.get(e.email);
      const minutes = a?.joinedAt ? minutesIn(lc, a) : 0;
      return {
        name: e.name,
        email: e.email,
        status: a?.markedAt ? (!ended || stayedEnough(lc, a) ? "Present" : "Absent") : ended ? "Absent" : "Not yet",
        joinedAt: a?.joinedAt ? timeLabel(a.joinedAt) : "",
        markedAt: a?.markedAt ? timeLabel(a.markedAt) : "",
        minutes,
        leftEarly: !!a?.markedAt && ended && !stayedEnough(lc, a),
        percent: Math.round((minutes / len) * 100),
      };
    })
    .sort((x, y) => x.name.localeCompare(y.name));
};

// ---------- admin: CSV (opens in Excel) ----------
const csvCell = (v) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = `'${s}`; // stop spreadsheet formulas coming from typed text
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const niceDate = (d) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }).replace(/ /g, "-");
const dayName = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "long" });

export const CSV_HEADER = [
  "Batch", "Class No", "Class Topic", "Class Date", "Day", "Start", "End", "Class Length (min)",
  "Student Name", "Student Email", "Status", "Joined At", "Marked Present At", "Minutes in Class", "% of Class", "Recording Added",
];

export const attendanceCsv = (items, now = new Date()) => {
  // items: [{ lc, enrollments, attendances }]
  const lines = [CSV_HEADER.map(csvCell).join(",")];
  for (const { lc, enrollments, attendances } of items) {
    for (const r of attendanceRows(lc, enrollments, attendances, now)) {
      lines.push(
        [
          `Grade ${lc.classGroup}`, lc.classNo, lc.topic, niceDate(lc.date), dayName(lc.date), hhmmLabel(lc.startTime), hhmmLabel(lc.endTime), classLengthMin(lc),
          r.name, r.email, r.status, r.joinedAt, r.markedAt, r.minutes, `${r.percent}%`, lc.recordingUrl ? "Yes" : "No",
        ]
          .map(csvCell)
          .join(",")
      );
    }
  }
  return "﻿" + lines.join("\r\n");
};
