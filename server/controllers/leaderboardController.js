import mongoose from "mongoose";
import GameLead from "../model/GameLead.js";
import GamePlay from "../model/GamePlay.js";
import GameScore from "../model/GameScore.js";
import Enrollment from "../model/Enrollment.js";
import {
  GAME_IDS,
  GROUPS,
  dayKey,
  displayName,
  groupOf,
  previousWeekKey,
  scoreRun,
  weekKey,
  weekResetsAt,
} from "../utils/gameScoring.js";

// Weekly leaderboard + badges for the Speed Math Games.
// Two boards (enrolled / visitors), each split by class group (1-2, 3-4, 5-7).
// A person's weekly points = the BEST score of each game this week, added up.

const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);
const BOARDS = ["enrolled", "visitors"];
const GRADES = ["1", "2", "3", "4", "5", "6", "7", "7+"];
const DAY_MS = 86400000;
const validWeek = (w) => (w === "last" ? previousWeekKey() : /^\d{4}-W\d{2}$/.test(String(w || "")) ? String(w) : weekKey());

const BADGES = [
  { id: "first-play", icon: "🎮", title: "First Play", desc: "Finish a game and earn points" },
  { id: "streak-3", icon: "🔥", title: "3-Day Streak", desc: "Play on 3 days in a row" },
  { id: "speed-star", icon: "⚡", title: "Speed Star", desc: "Finish a game really fast with almost no mistakes" },
  { id: "perfect-round", icon: "💯", title: "Perfect Round", desc: "Get every answer right in a proper game" },
  { id: "all-rounder", icon: "🌟", title: "All-rounder", desc: "Score in 5 different games in one week" },
  { id: "weekly-top3", icon: "🏆", title: "Weekly Top 3", desc: "Finish in the top 3 of your board for a week" },
];

// Which board and class group does this person belong to?
const whoIs = async (lead) => {
  if (lead.enrollmentNo) {
    const enr = await Enrollment.findOne({ enrollmentNo: lead.enrollmentNo }).select("grade").lean();
    return { board: "enrolled", grade: enr?.grade || "", group: groupOf(enr?.grade) };
  }
  return { board: "visitors", grade: lead.grade || "", group: groupOf(lead.grade) };
};

// Everyone's total for one week on one board + class group, best first.
const buildBoard = async (wk, board, group) => {
  const rows = await GameScore.aggregate([
    { $match: { weekKey: wk, board, classGroup: group, hidden: { $ne: true } } },
    { $group: { _id: { leadId: "$leadId", gameId: "$gameId" }, best: { $max: "$points" }, last: { $max: "$createdAt" }, name: { $last: "$displayName" } } },
    { $group: { _id: "$_id.leadId", total: { $sum: "$best" }, games: { $sum: 1 }, last: { $max: "$last" }, name: { $last: "$name" } } },
    { $sort: { total: -1, last: 1 } },
    { $limit: 2000 },
  ]);
  let rank = 0;
  let prev = null;
  return rows.map((r, i) => {
    if (r.total !== prev) {
      rank = i + 1;
      prev = r.total;
    }
    return { leadId: String(r._id), name: r.name, points: r.total, games: r.games, rank };
  });
};

// Badges are worked out from the saved scores every time (nothing extra is stored).
const computeBadges = async (leadId) => {
  const earned = {};
  let top3Times = 0;
  if (leadId) {
    const scores = await GameScore.find({ leadId, hidden: { $ne: true } })
      .select("gameId weekKey dayKey perfect speedStar board classGroup")
      .lean();

    if (scores.length) earned["first-play"] = true;
    if (scores.some((s) => s.speedStar)) earned["speed-star"] = true;
    if (scores.some((s) => s.perfect)) earned["perfect-round"] = true;

    // 3 days in a row (India time)
    const days = [...new Set(scores.map((s) => s.dayKey))].sort();
    let run = 1;
    for (let i = 0; i < days.length; i++) {
      if (i > 0 && Date.parse(`${days[i]}T00:00:00Z`) - Date.parse(`${days[i - 1]}T00:00:00Z`) === DAY_MS) run += 1;
      else run = 1;
      if (run >= 3) {
        earned["streak-3"] = true;
        break;
      }
    }

    const byWeek = new Map();
    for (const s of scores) {
      const w = byWeek.get(s.weekKey) || { games: new Set(), board: s.board, group: s.classGroup };
      w.games.add(s.gameId);
      byWeek.set(s.weekKey, w);
    }
    for (const w of byWeek.values()) if (w.games.size >= 5) earned["all-rounder"] = true;

    // Top 3 of a week that has already finished (last 12 weeks are checked)
    const now = weekKey();
    const past = [...byWeek.keys()].filter((k) => k < now).sort().reverse().slice(0, 12);
    for (const k of past) {
      const w = byWeek.get(k);
      if (!w.group) continue;
      const rows = await buildBoard(k, w.board, w.group);
      const me = rows.find((r) => r.leadId === String(leadId));
      if (me && me.rank <= 3) top3Times += 1;
    }
    if (top3Times) earned["weekly-top3"] = true;
  }
  return BADGES.map((b) => ({ ...b, earned: !!earned[b.id], ...(b.id === "weekly-top3" ? { times: top3Times } : {}) }));
};

// Everything the "my progress" parts of the website need
const summaryFor = async (lead) => {
  // The leaderboard and badges are only for enrolled students
  if (!lead.enrollmentNo) {
    return { locked: true, name: displayName(lead.name), board: "", group: "", grade: "", weekKey: weekKey(), resetsAt: weekResetsAt(), rank: null, weekTotal: 0, players: 0, bestPerGame: {}, badges: [] };
  }
  const who = await whoIs(lead);
  const wk = weekKey();
  let rank = null;
  let weekTotal = 0;
  let players = 0;
  if (who.group) {
    const rows = await buildBoard(wk, who.board, who.group);
    players = rows.length;
    const me = rows.find((r) => r.leadId === String(lead._id));
    if (me) {
      rank = me.rank;
      weekTotal = me.points;
    }
  }
  const best = await GameScore.aggregate([
    { $match: { leadId: lead._id, weekKey: wk, hidden: { $ne: true } } },
    { $group: { _id: "$gameId", best: { $max: "$points" } } },
  ]);
  return {
    name: displayName(lead.name),
    board: who.board,
    group: who.group,
    grade: who.grade,
    weekKey: wk,
    resetsAt: weekResetsAt(),
    rank,
    weekTotal,
    players,
    bestPerGame: Object.fromEntries(best.map((b) => [b._id, b.best])),
    badges: await computeBadges(lead._id),
  };
};


// ==========================================
// POST /api/games/score   (public, like /play)
// body: { leadId, gameId, run }  -  run = the raw result of the game
// The points are worked out HERE. A score is only accepted if a play was counted for it.
// ==========================================
export const submitScore = async (req, res) => {
  try {
    const { leadId } = req.body || {};
    const gameId = clean(req.body?.gameId, 40);
    if (!mongoose.isValidObjectId(leadId) || !GAME_IDS.includes(gameId)) {
      return res.status(400).json({ message: "Invalid request" });
    }

    const lead = await GameLead.findById(leadId).lean();
    if (!lead) return res.status(404).json({ message: "Unknown user" });

    // Only enrolled students are on the leaderboard. Free-play visitors just play.
    if (!lead.enrollmentNo) return res.json({ saved: false, visitor: true, points: 0 });

    // one score per counted play
    const plays = await GamePlay.findOne({ leadId, gameId }).select("count").lean();
    const scored = await GameScore.countDocuments({ leadId, gameId });
    if (!plays || scored >= plays.count) return res.status(409).json({ message: "No play to score" });

    const r = scoreRun(gameId, req.body?.run);
    if (!r.ok) return res.status(400).json({ message: r.reason });
    if (r.points <= 0) return res.json({ saved: false, points: 0, detail: r.detail });

    const who = await whoIs(lead);
    const wk = weekKey();

    const before = (await computeBadges(lead._id)).filter((b) => b.earned).map((b) => b.id);
    const prevBest = await GameScore.findOne({ leadId, gameId, weekKey: wk, hidden: { $ne: true } }).sort({ points: -1 }).select("points").lean();

    await GameScore.create({
      leadId,
      gameId,
      weekKey: wk,
      dayKey: dayKey(),
      board: who.board,
      classGroup: who.group,
      displayName: displayName(lead.name),
      points: r.points,
      maxPoints: r.maxPoints,
      perfect: r.perfect,
      speedStar: r.speedStar,
      seconds: r.seconds,
      detail: r.detail,
    });

    const badges = await computeBadges(lead._id);
    const newBadges = badges.filter((b) => b.earned && !before.includes(b.id));

    let rank = null;
    let weekTotal = 0;
    let players = 0;
    if (who.group) {
      const rows = await buildBoard(wk, who.board, who.group);
      players = rows.length;
      const me = rows.find((x) => x.leadId === String(lead._id));
      if (me) {
        rank = me.rank;
        weekTotal = me.points;
      }
    }

    res.json({
      saved: true,
      points: r.points,
      maxPoints: r.maxPoints,
      detail: r.detail,
      isBest: !prevBest || r.points > prevBest.points,
      board: who.board,
      group: who.group,
      needsGrade: !who.group,
      rank,
      weekTotal,
      players,
      newBadges,
    });
  } catch (err) {
    console.error("games score error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};


// ==========================================
// LEADERBOARD
// Shows only "Aarav S." style names - never an email or number.
// ==========================================
// The one function behind both the public board and the admin board.
// PUBLIC: the board is chosen by WHO IS ASKING, never by the browser.
//   enrolled student -> Enrolled board only.  Visitor (or nobody) -> Not enrolled board only.
//   So a board can never be read by the other kind of player, even by editing the address.
// ADMIN (adminView = true): can pick any board, to check what students see.
const sendBoard = async (req, res, adminView) => {
  try {
    const leadId = mongoose.isValidObjectId(req.query.leadId) ? String(req.query.leadId) : "";
    let board;
    let myGroup = "";
    if (adminView) {
      board = BOARDS.includes(req.query.board) ? req.query.board : "enrolled";
    } else {
      // Only an enrolled student can see a board. Everyone else gets nothing.
      const lead = leadId ? await GameLead.findById(leadId).lean() : null;
      if (!lead || !lead.enrollmentNo) {
        return res.json({ locked: true, weekKey: weekKey(), resetsAt: weekResetsAt(), board: "", group: "", players: 0, top: [], me: null });
      }
      const who = await whoIs(lead);
      board = "enrolled";
      myGroup = who.group;
    }
    let group = GROUPS.includes(req.query.group) ? req.query.group : "";
    if (!group) group = myGroup || "1-2";

    const wk = adminView ? validWeek(req.query.week) : req.query.week === "last" ? previousWeekKey() : weekKey();
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
    const rows = await buildBoard(wk, board, group);
    const mine = leadId ? rows.find((r) => r.leadId === leadId) : null;

    res.json({
      weekKey: wk,
      resetsAt: weekResetsAt(),
      board,
      group,
      players: rows.length,
      top: rows.slice(0, limit).map((r) => ({ rank: r.rank, name: r.name, points: r.points, games: r.games, me: r.leadId === leadId })),
      me: mine ? { rank: mine.rank, points: mine.points, games: mine.games } : null,
    });
  } catch (err) {
    console.error("games leaderboard error:", err);
    res.status(500).json({ message: "Could not load the leaderboard" });
  }
};

// GET /api/games/leaderboard?group=1-2&week=current|last&leadId=...&limit=10   (public)
export const getLeaderboard = (req, res) => sendBoard(req, res, false);

// GET /api/games/admin/leaderboard?board=enrolled|visitors&group=1-2&week=...   (admin only)
export const adminLeaderboard = (req, res) => sendBoard(req, res, true);


// ==========================================
// GET /api/games/me/:leadId   (public, like /status)
// ==========================================
export const getMyBadges = async (req, res) => {
  try {
    const { leadId } = req.params;
    if (!mongoose.isValidObjectId(leadId)) return res.status(404).json({ message: "Unknown user" });
    const lead = await GameLead.findById(leadId).lean();
    if (!lead) return res.status(404).json({ message: "Unknown user" });
    res.json(await summaryFor(lead));
  } catch (err) {
    console.error("games me error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};


// ==========================================
// GET /api/games/my-badges   (X-Student-Token header)
// For the Student Dashboard ("My activity"): badges of the signed-in enrolled student
// ==========================================
export const getMyBadgesStudent = async (req, res) => {
  try {
    const enrollmentNo = clean(req.student?.enrollmentNo, 60);
    if (!enrollmentNo) return res.status(400).json({ message: "This sign-in is not a student sign-in" });
    const lead = await GameLead.findOne({ enrollmentNo }).lean();
    if (!lead) {
      // has not opened the games yet
      return res.json({ name: "", board: "enrolled", group: "", weekTotal: 0, rank: null, players: 0, bestPerGame: {}, badges: await computeBadges(null) });
    }
    res.json(await summaryFor(lead));
  } catch (err) {
    console.error("games my-badges error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};


// ==========================================
// POST /api/games/grade   body: { leadId, grade }
// A visitor tells us the class (needed for the class-wise board)
// ==========================================
export const setGrade = async (req, res) => {
  try {
    const { leadId } = req.body || {};
    const grade = clean(req.body?.grade, 4);
    if (!mongoose.isValidObjectId(leadId) || !GRADES.includes(grade)) {
      return res.status(400).json({ message: "Please choose the class" });
    }
    const lead = await GameLead.findById(leadId).select("enrollmentNo").lean();
    if (!lead) return res.status(404).json({ message: "Unknown user" });
    if (lead.enrollmentNo) return res.json({ grade: "", group: "" }); // enrolled: the class comes from the enrollment
    await GameLead.updateOne({ _id: leadId }, { $set: { grade } });
    // scores played before the class was chosen now join the class board too
    await GameScore.updateMany({ leadId, board: "visitors", classGroup: "" }, { $set: { classGroup: groupOf(grade) } });
    res.json({ grade, group: groupOf(grade) });
  } catch (err) {
    console.error("games grade error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};


// ==========================================
// ADMIN (see routes/games.js - admin only)
// ==========================================

// GET /api/games/admin/weeks   -> every week that has scores (newest first) + this week.
// Old weeks are never deleted, so the admin can open any of them.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const weekLabel = (wk, current) => {
  const [y, w] = wk.split("-W").map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const dow = jan4.getUTCDay() || 7;
  const mon = new Date(jan4.getTime() + (1 - dow + (w - 1) * 7) * DAY_MS);
  const sun = new Date(mon.getTime() + 6 * DAY_MS);
  const f = (d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return `Week ${w} \u00b7 ${f(mon)} \u2013 ${f(sun)} ${sun.getUTCFullYear()}${current ? " (this week)" : ""}`;
};
export const adminWeeks = async (req, res) => {
  try {
    const cur = weekKey();
    const keys = (await GameScore.distinct("weekKey")).filter((k) => /^\d{4}-W\d{2}$/.test(k));
    if (!keys.includes(cur)) keys.push(cur);
    keys.sort().reverse();
    res.json({ current: cur, weeks: keys.map((k) => ({ key: k, current: k === cur, label: weekLabel(k, k === cur) })) });
  } catch (err) {
    console.error("games admin weeks error:", err);
    res.status(500).json({ message: "Could not load the weeks" });
  }
};

// GET /api/games/admin/scores?week=current|last|2026-W46&board=enrolled|visitors&group=1-2
export const adminListScores = async (req, res) => {
  try {
    const wk = validWeek(req.query.week);
    const filter = { weekKey: wk };
    filter.board = BOARDS.includes(req.query.board) ? req.query.board : "enrolled";
    if (GROUPS.includes(req.query.group)) filter.classGroup = req.query.group;

    const rows = await GameScore.find(filter).sort({ createdAt: -1 }).limit(1000).lean();
    const ids = [...new Set(rows.map((r) => String(r.leadId)))];
    const leads = await GameLead.find({ _id: { $in: ids } }).select("name email enrollmentNo").lean();
    const byId = new Map(leads.map((l) => [String(l._id), l]));
    const badgeMap = new Map();
    for (const id of ids) {
      try {
        badgeMap.set(id, (await computeBadges(id)).filter((x) => x.earned).map((x) => ({ icon: x.icon, title: x.title })));
      } catch (e) {
        badgeMap.set(id, []);
      }
    }

    res.json({
      weekKey: wk,
      rows: rows.map((r) => {
        const l = byId.get(String(r.leadId)) || {};
        return {
          id: r._id,
          leadId: r.leadId,
          shownAs: r.displayName,
          name: l.name || "",
          email: l.email || "",
          enrollmentNo: l.enrollmentNo || "",
          gameId: r.gameId,
          points: r.points,
          maxPoints: r.maxPoints,
          detail: r.detail,
          board: r.board,
          classGroup: r.classGroup,
          badges: badgeMap.get(String(r.leadId)) || [],
          hidden: !!r.hidden,
          createdAt: r.createdAt,
        };
      }),
    });
  } catch (err) {
    console.error("games admin scores error:", err);
    res.status(500).json({ message: "Could not load the scores" });
  }
};

// POST /api/games/admin/score/:id/hide   body: { hidden: true | false }
export const adminHideScore = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Not found" });
    const row = await GameScore.findByIdAndUpdate(req.params.id, { $set: { hidden: !!req.body?.hidden } }, { new: true });
    if (!row) return res.status(404).json({ message: "Not found" });
    res.json({ ok: true, hidden: row.hidden });
  } catch (err) {
    console.error("games admin hide error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// POST /api/games/admin/player/hide   body: { leadId, weekKey, hidden }
export const adminHidePlayer = async (req, res) => {
  try {
    const { leadId } = req.body || {};
    if (!mongoose.isValidObjectId(leadId)) return res.status(400).json({ message: "Invalid request" });
    const wk = validWeek(req.body?.weekKey);
    const out = await GameScore.updateMany({ leadId, weekKey: wk }, { $set: { hidden: !!req.body?.hidden } });
    res.json({ ok: true, changed: out.modifiedCount });
  } catch (err) {
    console.error("games admin hide player error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};
