// ==========================================
// Streaks, streak badges and certificate rules (pure functions, no database).
// To change a rule, change the numbers in this block only.
// ==========================================
export const FREEZE_START = 1; // every student starts with 1 streak freeze
export const FREEZE_MAX = 2; // can hold at most 2
export const FREEZE_EVERY = 7; // a new freeze is earned every 7 active days in a row

// Streak badges (days). Only the ones in CERT_DAYS also give a certificate.
export const STREAK_BADGES = [
  { days: 7, icon: "🌱", name: "Spark" },
  { days: 30, icon: "🥇", name: "Champion" },
  { days: 50, icon: "🏅", name: "Hall of fame" },
  { days: 100, icon: "🛡️", name: "Invincible" },
  { days: 200, icon: "💎", name: "Golden" },
  { days: 365, icon: "👑", name: "Legend" },
];
export const CERT_DAYS = [30, 100, 365];

// A module certificate also needs the module's worksheets once worksheets exist.
export const REQUIRE_WORKSHEETS = true;

const IST_MS = 5.5 * 3600 * 1000;
export const istDay = (d = new Date()) => new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

// days: array of "YYYY-MM-DD" (IST) on which the student was active. today: "YYYY-MM-DD".
export function computeStreak(days, today) {
  const active = new Set(days);
  const week = weekRow(active, today);
  if (!active.size) {
    return { current: 0, best: 0, freezes: FREEZE_START, week, doneToday: false, next: nextBadge(0) };
  }
  const first = [...active].sort()[0];
  let streak = 0;
  let best = 0;
  let freezes = FREEZE_START;
  const frozen = new Set();
  for (let d = first; d <= today; d = addDays(d, 1)) {
    if (active.has(d)) {
      streak += 1;
      if (streak % FREEZE_EVERY === 0) freezes = Math.min(FREEZE_MAX, freezes + 1);
      best = Math.max(best, streak);
    } else if (d === today) {
      // today is not over yet: the streak is not broken until tomorrow
    } else if (freezes > 0) {
      freezes -= 1;
      frozen.add(d);
    } else {
      streak = 0;
    }
  }
  return {
    current: streak,
    best,
    freezes,
    week: week.map((w) => ({ ...w, status: frozen.has(w.day) ? "frozen" : w.status })),
    doneToday: active.has(today),
    next: nextBadge(streak),
  };
}

function weekRow(active, today) {
  // Sunday to Saturday of the week that contains today (same as the Zip card)
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const start = addDays(today, -dow);
  return ["S", "M", "T", "W", "T", "F", "S"].map((label, i) => {
    const day = addDays(start, i);
    return { label, day, status: active.has(day) ? "done" : day > today ? "future" : day === today ? "today" : "missed" };
  });
}

function nextBadge(streak) {
  const nx = STREAK_BADGES.find((b) => b.days > streak);
  return nx ? { days: nx.days, name: nx.name, left: nx.days - streak, certificate: CERT_DAYS.includes(nx.days) } : null;
}

// Streak badges for the dashboard. "best" decides what is earned (a broken streak does not take a badge back).
export const streakBadges = (best) =>
  STREAK_BADGES.map((b) => ({
    icon: b.icon,
    name: `${b.days} days · ${b.name}`,
    desc: `${b.days}-day streak${CERT_DAYS.includes(b.days) ? " + certificate" : ""}`,
    on: best >= b.days,
  }));

// Which certificates the student has earned right now.
// classes = the object from buildClasses(); best = best streak in days.
export function earnedCertificates(classes, best, wsByModule = null) {
  const out = [];
  if (classes?.modules && classes?.sessions) {
    for (const m of classes.modules) {
      const rows = classes.sessions.filter((s) => s.module === m.num);
      const allDone = rows.length > 0 && rows.every((s) => s.scheduled && s.ended && s.status === "present");
      const ws = wsByModule?.get(m.num);
      const wsOk = !REQUIRE_WORKSHEETS || !ws || ws.total === 0 || ws.done >= ws.total; // modules without worksheets need none
      if (allDone && wsOk) out.push({ kind: "module", key: String(m.num), title: `${m.tag} · ${m.name}` });
    }
  }
  // Big certificate: all 5 Foundation modules finished (modules 1-5).
  const foundation = [1, 2, 3, 4, 5].map((n) => out.find((c) => c.kind === "module" && c.key === String(n)));
  if (foundation.every(Boolean)) out.push({ kind: "course", key: "foundation", title: "Foundation · Levels 1–5" });
  for (const d of CERT_DAYS) if (best >= d) out.push({ kind: "streak", key: String(d), title: `${d}-day streak` });
  return out;
}

export const newCertNumber = (now = new Date()) => {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += A[Math.floor(Math.random() * A.length)];
  return `BZ-SM-${now.getFullYear()}-${s}`;
};