// Points for the weekly leaderboard + week / class-group helpers.
// Every game gives 0 to 100 points. A harder setting raises the maximum,
// so an easy game can never beat a hard one. The server works the points out
// itself from the raw result, so a made-up number from the browser is useless.

const IST_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 86400000;

// ---------- week (Monday to Sunday, India time) ----------
const istShift = (d = new Date()) => new Date(d.getTime() + IST_MS);

export const dayKey = (d = new Date()) => istShift(d).toISOString().slice(0, 10);

// like "2026-W46"
export const weekKey = (d = new Date()) => {
  const t = istShift(d);
  const dt = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
  const dow = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(dt.getUTCFullYear(), 0, 1);
  const wk = Math.ceil(((dt.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(wk).padStart(2, "0")}`;
};

export const previousWeekKey = () => weekKey(new Date(Date.now() - 7 * DAY_MS));

// next Monday 00:00 India time
export const weekResetsAt = (d = new Date()) => {
  const t = istShift(d);
  const midnight = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  const dow = new Date(midnight).getUTCDay() || 7;
  return new Date(midnight + (8 - dow) * DAY_MS - IST_MS);
};

// ---------- class groups and names ----------
export const GROUPS = ["1-2", "3-4", "5-7"];

export const groupOf = (grade) => {
  const n = parseInt(String(grade ?? "").match(/\d+/)?.[0], 10);
  if (!Number.isFinite(n) || n < 1) return "";
  if (n <= 2) return "1-2";
  if (n <= 4) return "3-4";
  return "5-7";
};

// "aarav sharma" -> "Aarav S."  (never an email or a number)
export const displayName = (full) => {
  const words = String(full || "").replace(/[^\p{L}\s'-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "Player";
  const first = words[0].charAt(0).toUpperCase() + words[0].slice(1).toLowerCase();
  const second = words[1] ? ` ${words[1].charAt(0).toUpperCase()}.` : "";
  return first.slice(0, 14) + second;
};

// ---------- points ----------
export const GAME_IDS = ["flash-anzan", "memory-cascade", "hangman", "hectoc", "kenken", "sudoku", "queens"];

const OPS = { add: 0, sub: 0.2, mixed: 0.6, mul: 1 };
const LEVELS = ["easy", "medium", "hard", "expert", "master"];

const bad = (reason) => ({ ok: false, reason });
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const norm = (list, v) => (list.length > 1 ? list.indexOf(v) / (list.length - 1) : 0);
// accept a value only if it is one of the allowed options
const pick = (list, v) => {
  const x = typeof list[0] === "number" ? Number(v) : String(v);
  return list.includes(x) ? x : undefined;
};
const whole = (v, min, max) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const timeFactor = (sec, par) => (sec <= par ? 1 : Math.max(0.5, 1 - (sec - par) / (par * 2)));

// games where the score is "how many were right"
const accuracyResult = ({ correct, total, diff, speedStar, detail, seconds = 0 }) => {
  const maxPoints = Math.round(40 + 60 * diff);
  const acc = correct / total;
  return {
    ok: true,
    points: Math.round(maxPoints * acc),
    maxPoints,
    perfect: acc === 1 && maxPoints >= 60,
    speedStar: !!speedStar,
    seconds,
    detail,
  };
};

// games where the score is time + mistakes + hints
const puzzleResult = ({ max, par, seconds, errors, hints, detail }) => {
  const quality = Math.max(0.2, 1 - 0.08 * errors - 0.15 * hints);
  const points = Math.max(1, Math.round(max * quality * timeFactor(seconds, par)));
  return {
    ok: true,
    points: Math.min(points, max),
    maxPoints: max,
    perfect: errors === 0 && hints === 0 && max >= 60,
    speedStar: seconds <= par * 0.5 && errors <= 1 && hints === 0 && max >= 55,
    seconds,
    detail,
  };
};

export function scoreRun(gameId, run) {
  const s = run?.settings || {};
  const r = run || {};

  if (gameId === "flash-anzan") {
    const op = pick(Object.keys(OPS), s.op);
    const digits = pick([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], s.digits);
    const count = pick([3, 5, 7, 10, 15], s.count);
    const flash = pick([500, 1000, 1500, 2000, 3000], s.flash);
    const rounds = pick([5, 10, 15, 20], s.rounds);
    if ([op, digits, count, flash, rounds].includes(undefined)) return bad("Unknown settings");
    const correct = whole(r.correct, 0, rounds);
    if (correct === null) return bad("Bad result");
    const diff = avg([(digits - 1) / 9, norm([3, 5, 7, 10, 15], count), norm([3000, 2000, 1500, 1000, 500], flash), OPS[op]]);
    return accuracyResult({ correct, total: rounds, diff, speedStar: flash === 500 && correct / rounds >= 0.8, detail: `${correct} of ${rounds} right` });
  }

  if (gameId === "memory-cascade") {
    const op = pick(Object.keys(OPS), s.op);
    const level = pick(["easy", "medium", "hard"], s.level);
    const length = pick([5, 10, 15, 20], s.length);
    const rounds = pick([1, 3, 5, 10], s.rounds);
    if ([op, level, length, rounds].includes(undefined)) return bad("Unknown settings");
    if (rounds < 3) return bad("Play at least 3 rounds to be on the leaderboard");
    const correct = whole(r.correct, 0, rounds);
    if (correct === null) return bad("Bad result");
    const diff = avg([norm(["easy", "medium", "hard"], level), norm([5, 10, 15, 20], length), OPS[op]]);
    return accuracyResult({ correct, total: rounds, diff, speedStar: false, detail: `${correct} of ${rounds} right` });
  }

  if (gameId === "hangman") {
    const op = pick(Object.keys(OPS), s.op);
    const digits = pick(["1-2", "3-4", "5-6"], s.digits);
    const count = pick([2, 4, 6], s.count);
    const time = pick([5, 10, 15, 30, 60], s.time);
    if ([op, digits, count, time].includes(undefined)) return bad("Unknown settings");
    const correct = whole(r.correct, 0, 5);
    if (correct === null) return bad("Bad result");
    const diff = avg([norm(["1-2", "3-4", "5-6"], digits), norm([2, 4, 6], count), norm([60, 30, 15, 10, 5], time), OPS[op]]);
    return accuracyResult({ correct, total: 5, diff, speedStar: correct === 5 && time <= 10, detail: `${correct} of 5 right` });
  }

  if (gameId === "hectoc") {
    const puzzles = pick([3, 5, 10], s.puzzles);
    const time = pick([0, 60, 120, 300], s.time);
    if ([puzzles, time].includes(undefined)) return bad("Unknown settings");
    const solved = whole(r.solved, 0, puzzles);
    const seconds = whole(r.seconds, 0, 7200);
    if (solved === null || seconds === null) return bad("Bad result");
    if (solved > 0 && seconds < solved * 4) return bad("Too fast to be real");
    const diff = avg([norm([3, 5, 10], puzzles), norm([0, 300, 120, 60], time)]);
    return accuracyResult({ correct: solved, total: puzzles, diff, speedStar: solved === puzzles && puzzles >= 5 && seconds <= puzzles * 20, seconds, detail: `${solved} of ${puzzles} puzzles in ${seconds}s` });
  }

  if (gameId === "kenken") {
    const size = pick([3, 4, 5, 6], s.size);
    if (size === undefined) return bad("Unknown settings");
    const seconds = whole(r.seconds, 0, 7200);
    const errors = whole(r.errors, 0, 200);
    const hints = whole(r.hints ?? 0, 0, 50);
    if (seconds === null || errors === null || hints === null) return bad("Bad result");
    if (seconds < size * size * 1.5) return bad("Too fast to be real");
    const max = { 3: 40, 4: 60, 5: 80, 6: 100 }[size];
    const par = { 3: 60, 4: 120, 5: 240, 6: 420 }[size];
    return puzzleResult({ max, par, seconds, errors, hints, detail: `${size}x${size} in ${seconds}s` });
  }

  if (gameId === "sudoku" || gameId === "queens") {
    const level = pick(LEVELS, s.level);
    if (level === undefined) return bad("Unknown settings");
    const seconds = whole(r.seconds, 0, 7200);
    const errors = whole(r.errors ?? 0, 0, 200);
    if (seconds === null || errors === null) return bad("Bad result");
    const i = LEVELS.indexOf(level);
    const max = [40, 55, 70, 85, 100][i];
    if (gameId === "sudoku") {
      if (seconds < 40) return bad("Too fast to be real");
      return puzzleResult({ max, par: [240, 420, 600, 900, 1200][i], seconds, errors, hints: 0, detail: `${level} in ${seconds}s` });
    }
    if (seconds < 8) return bad("Too fast to be real");
    return puzzleResult({ max, par: [60, 120, 240, 360, 600][i], seconds, errors: 0, hints: 0, detail: `${level} in ${seconds}s` });
  }

  return bad("This game is not on the leaderboard");
}