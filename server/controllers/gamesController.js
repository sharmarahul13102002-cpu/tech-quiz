import mongoose from "mongoose";
import GameLead from "../model/GameLead.js";
import GamePlay from "../model/GamePlay.js";
import Enrollment from "../model/Enrollment.js";

// Free plays allowed per game. Change here (or set GAMES_FREE_PLAYS on Render).
const FREE_PLAYS = Number(process.env.GAMES_FREE_PLAYS) || 5;

const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const GAME_ID_RE = /^[a-z0-9-]{1,40}$/i;

// Visitors = people who gave only name + email. Enrolled students have an enrollment number.
const VISITOR = { enrollmentNo: { $in: [null, ""] } };
const ENROLLED = { enrollmentNo: { $nin: [null, ""] } };

// { "flash-anzan": 3, "hectoc": 5 }
const playsFor = async (leadId) => {
  const rows = await GamePlay.find({ leadId }).select("gameId count").lean();
  return Object.fromEntries(rows.map((r) => [r.gameId, r.count]));
};


// ==========================================
// POST /api/games/register   (no login needed)
// body: { name, email }   (a mobile number is no longer asked)
//
// If the same email was used before, we give back the
// SAME person - so signing in again never gives fresh free plays.
// ==========================================
export const registerLead = async (req, res) => {
  try {
    const name = clean(req.body?.name);
    const email = clean(req.body?.email, 150).toLowerCase();

    if (name.length < 2) return res.status(400).json({ message: "Please enter your name" });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "Please enter a valid email" });

    // Same person? (matched on the email; oldest record wins)
    let lead = await GameLead.findOne({ email, ...VISITOR }).sort({ createdAt: 1 });

    if (lead) {
      lead.lastSeenAt = new Date();
      await lead.save();
    } else {
      lead = await GameLead.create({ name, email });
    }

    res.json({
      leadId: lead._id,
      name: lead.name,
      email: lead.email,
      plays: await playsFor(lead._id),
      freePlays: FREE_PLAYS,
    });
  } catch (err) {
    console.error("games register error:", err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};


// ==========================================
// POST /api/games/register-enrolled   (X-Student-Token header)
// An enrolled student who is already signed in to the Student Dashboard
// plays without any form. Plays are kept against the ENROLLMENT NUMBER
// and are unlimited.
// ==========================================
export const registerEnrolled = async (req, res) => {
  try {
    const enrollmentNo = clean(req.student?.enrollmentNo, 60);
    if (!enrollmentNo) return res.status(400).json({ message: "This sign-in is not a student sign-in" });

    const enr = await Enrollment.findOne({ enrollmentNo, paymentStatus: { $ne: "pending" } }).lean();
    if (!enr) return res.status(403).json({ message: "Enrollment not found" });

    const name = enr.name;
    const email = String(enr.parentEmail || enr.email || "").toLowerCase();
    const update = { $set: { name, email, lastSeenAt: new Date() } };

    let lead;
    try {
      lead = await GameLead.findOneAndUpdate({ enrollmentNo }, update, { new: true, upsert: true, setDefaultsOnInsert: true });
    } catch (e) {
      if (e?.code !== 11000) throw e; // two tabs created it at the same moment
      lead = await GameLead.findOneAndUpdate({ enrollmentNo }, update, { new: true });
    }

    res.json({
      leadId: lead._id,
      name: lead.name,
      email: lead.email,
      enrollmentNo,
      enrolled: true,
      plays: await playsFor(lead._id),
      freePlays: FREE_PLAYS,
    });
  } catch (err) {
    console.error("games register-enrolled error:", err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};


// ==========================================
// POST /api/games/register-enrolled-form   (no login needed)
// body: { name, email, enrollmentNo }
// An enrolled child signs in on the games page with the enrollment number and the
// PARENT'S e-mail. Both must belong to the same enrollment, otherwise nobody gets in.
// The name shown on the board is the name on the enrollment (a child cannot type a fake one).
// Too many wrong tries from one place are paused for a while (stops guessing).
// ==========================================
const FAILS = new Map(); // ip -> { n, since }
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 8;
const tooManyFails = (ip) => {
  const f = FAILS.get(ip);
  if (!f) return false;
  if (Date.now() - f.since > WINDOW_MS) { FAILS.delete(ip); return false; }
  return f.n >= MAX_FAILS;
};
const noteFail = (ip) => {
  const f = FAILS.get(ip);
  if (!f || Date.now() - f.since > WINDOW_MS) FAILS.set(ip, { n: 1, since: Date.now() });
  else f.n += 1;
};

export const registerEnrolledForm = async (req, res) => {
  try {
    const ip = String(req.ip || req.headers["x-forwarded-for"] || "");
    if (tooManyFails(ip)) {
      return res.status(429).json({ message: "Too many tries. Please wait a few minutes and try again." });
    }
    const name = clean(req.body?.name);
    const email = clean(req.body?.email, 150).toLowerCase();
    const raw = clean(req.body?.enrollmentNo, 60);

    if (name.length < 2) return res.status(400).json({ message: "Please enter the child's name" });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "Please enter a valid email" });
    if (raw.length < 4) return res.status(400).json({ message: "Please fill the enrollment number" });

    const enr = await Enrollment.findOne({
      enrollmentNo: { $in: [raw, raw.toUpperCase()] },
      paymentStatus: { $ne: "pending" },
    }).lean();
    const mails = enr ? [enr.parentEmail, enr.email].map((e) => String(e || "").toLowerCase()) : [];
    if (!enr || !mails.includes(email)) {
      noteFail(ip);
      return res.status(403).json({ message: "We could not match this enrollment number with this parent email. Please check both and try again." });
    }

    const enrollmentNo = enr.enrollmentNo;
    const update = { $set: { name: enr.name, email, lastSeenAt: new Date() } };
    let lead;
    try {
      lead = await GameLead.findOneAndUpdate({ enrollmentNo }, update, { new: true, upsert: true, setDefaultsOnInsert: true });
    } catch (e) {
      if (e?.code !== 11000) throw e; // two tabs created it at the same moment
      lead = await GameLead.findOneAndUpdate({ enrollmentNo }, update, { new: true });
    }

    res.json({
      leadId: lead._id,
      name: lead.name,
      email: lead.email,
      enrollmentNo,
      enrolled: true,
      plays: await playsFor(lead._id),
      freePlays: FREE_PLAYS,
    });
  } catch (err) {
    console.error("games register-enrolled-form error:", err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};


// ==========================================
// GET /api/games/status/:leadId
// ==========================================
export const getStatus = async (req, res) => {
  try {
    const { leadId } = req.params;
    if (!mongoose.isValidObjectId(leadId)) return res.status(404).json({ message: "Unknown user" });

    const lead = await GameLead.findByIdAndUpdate(leadId, { lastSeenAt: new Date() }, { new: true });
    if (!lead) return res.status(404).json({ message: "Unknown user" });

    res.json({ plays: await playsFor(lead._id), freePlays: FREE_PLAYS, enrolled: !!lead.enrollmentNo });
  } catch (err) {
    console.error("games status error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};


// ==========================================
// POST /api/games/play
// body: { leadId, gameId }
//
// Counts one play. The check and the +1 happen in ONE database step,
// so even two quick clicks can never go past the free limit.
// ==========================================
export const recordPlay = async (req, res) => {
  try {
    const { leadId } = req.body || {};
    const gameId = clean(req.body?.gameId, 40);

    if (!mongoose.isValidObjectId(leadId) || !GAME_ID_RE.test(gameId)) {
      return res.status(400).json({ message: "Invalid request" });
    }
    const person = await GameLead.findById(leadId).select("enrollmentNo").lean();
    if (!person) return res.status(404).json({ message: "Unknown user" });

    // Enrolled student: unlimited plays, just count them (against the enrollment number)
    if (person.enrollmentNo) {
      const now = new Date();
      const bump = () =>
        GamePlay.updateOne(
          { leadId, gameId },
          { $inc: { count: 1 }, $set: { lastPlayedAt: now }, $setOnInsert: { firstPlayedAt: now, blocked: 0 } },
          { upsert: true }
        );
      try { await bump(); } catch (e) { if (e?.code !== 11000) throw e; await bump(); }
      return res.json({ allowed: true, plays: await playsFor(leadId), freePlays: FREE_PLAYS, enrolled: true });
    }

    // Make sure the (person, game) row exists
    try {
      await GamePlay.updateOne(
        { leadId, gameId },
        { $setOnInsert: { count: 0, blocked: 0 } },
        { upsert: true }
      );
    } catch (e) {
      if (e?.code !== 11000) throw e; // 11000 = row was just created by another click
    }

    const now = new Date();
    const updated = await GamePlay.findOneAndUpdate(
      { leadId, gameId, count: { $lt: FREE_PLAYS } },
      { $inc: { count: 1 }, $set: { lastPlayedAt: now } },
      { new: true }
    );

    if (updated) {
      if (!updated.firstPlayedAt) {
        await GamePlay.updateOne({ _id: updated._id }, { $set: { firstPlayedAt: now } });
      }
      return res.json({ allowed: true, plays: await playsFor(leadId), freePlays: FREE_PLAYS });
    }

    // Limit reached -> remember that this person wanted more
    await GamePlay.updateOne({ leadId, gameId }, { $inc: { blocked: 1 }, $set: { lastPlayedAt: now } });
    res.json({ allowed: false, plays: await playsFor(leadId), freePlays: FREE_PLAYS });
  } catch (err) {
    console.error("games play error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};


// ==========================================
// ADMIN: GET /api/games/admin/leads
// Two groups (see routes/games.js - admin only):
//  - top level  = NOT enrolled visitors (name + email) - same as before
//  - "enrolled" = students with an enrollment number
// ==========================================
const sumPlays = (rows) => {
  const byLead = new Map(); // leadId -> { plays, total, blocked, hitLimit, lastPlayedAt }
  const byGame = new Map(); // gameId -> { gameId, players, plays, hitLimit, blocked }
  for (const r of rows) {
    const key = String(r.leadId);
    const L = byLead.get(key) || { plays: {}, total: 0, blocked: 0, hitLimit: false, lastPlayedAt: null };
    L.plays[r.gameId] = r.count;
    L.total += r.count;
    L.blocked += r.blocked || 0;
    if (r.count >= FREE_PLAYS) L.hitLimit = true;
    if (r.lastPlayedAt && (!L.lastPlayedAt || r.lastPlayedAt > L.lastPlayedAt)) L.lastPlayedAt = r.lastPlayedAt;
    byLead.set(key, L);

    const G = byGame.get(r.gameId) || { gameId: r.gameId, players: 0, plays: 0, hitLimit: 0, blocked: 0 };
    if (r.count > 0) G.players += 1;
    G.plays += r.count;
    if (r.count >= FREE_PLAYS) G.hitLimit += 1;
    G.blocked += r.blocked || 0;
    byGame.set(r.gameId, G);
  }
  return { byLead, byGame };
};
const EMPTY = { plays: {}, total: 0, blocked: 0, hitLimit: false, lastPlayedAt: null };

export const getAdminLeads = async (req, res) => {
  try {
    // ---------- not enrolled ----------
    const peopleTotal = await GameLead.countDocuments(VISITOR);
    const leads = await GameLead.find(VISITOR).sort({ createdAt: -1 }).limit(5000).lean();
    const rows = await GamePlay.find({ leadId: { $in: leads.map((l) => l._id) } })
      .select("leadId gameId count blocked").lean();
    const { byLead, byGame } = sumPlays(rows);

    const list = leads.map((l) => {
      const L = byLead.get(String(l._id)) || EMPTY;
      return {
        id: l._id,
        name: l.name,
        email: l.email,
        mobile: l.mobile,
        createdAt: l.createdAt,
        lastSeenAt: l.lastSeenAt,
        plays: L.plays,
        totalPlays: L.total,
        blockedTries: L.blocked,
        hitLimit: L.hitLimit,
      };
    });

    // ---------- enrolled ----------
    const eLeads = await GameLead.find(ENROLLED).sort({ createdAt: -1 }).limit(5000).lean();
    const eRows = await GamePlay.find({ leadId: { $in: eLeads.map((l) => l._id) } })
      .select("leadId gameId count lastPlayedAt").lean();
    const eSum = sumPlays(eRows);
    const enrs = await Enrollment.find({ enrollmentNo: { $in: eLeads.map((l) => l.enrollmentNo) } })
      .select("enrollmentNo grade parentEmail").lean();
    const enrBy = new Map(enrs.map((e) => [e.enrollmentNo, e]));
    const paidCount = await Enrollment.countDocuments({ paymentStatus: { $ne: "pending" }, enrollmentNo: { $nin: [null, ""] } });

    const eList = eLeads.map((l) => {
      const L = eSum.byLead.get(String(l._id)) || EMPTY;
      const e = enrBy.get(l.enrollmentNo) || {};
      return {
        id: l._id,
        enrollmentNo: l.enrollmentNo,
        name: l.name,
        grade: e.grade || "",
        parentEmail: e.parentEmail || l.email,
        createdAt: l.createdAt,
        lastPlayedAt: L.lastPlayedAt,
        plays: L.plays,
        totalPlays: L.total,
      };
    });
    const eTotalPlays = eList.reduce((a, l) => a + l.totalPlays, 0);
    const ePlayed = eList.filter((l) => l.totalPlays > 0).length;

    res.json({
      freePlays: FREE_PLAYS,
      totals: {
        people: peopleTotal,
        shown: list.length,
        totalPlays: list.reduce((a, l) => a + l.totalPlays, 0),
        reachedLimit: list.filter((l) => l.hitLimit).length,
        neverPlayed: list.filter((l) => l.totalPlays === 0).length,
      },
      perGame: [...byGame.values()].sort((a, b) => b.plays - a.plays),
      leads: list,
      enrolled: {
        totals: {
          people: ePlayed, // enrolled students who played
          totalPlays: eTotalPlays,
          avgPerStudent: ePlayed ? Math.round((eTotalPlays / ePlayed) * 10) / 10 : 0,
          neverPlayed: Math.max(0, paidCount - ePlayed),
        },
        perGame: [...eSum.byGame.values()].sort((a, b) => b.plays - a.plays),
        leads: eList,
      },
    });
  } catch (err) {
    console.error("games admin error:", err);
    res.status(500).json({ message: "Could not load the games data" });
  }
};