import mongoose from "mongoose";
import GameLead from "../model/GameLead.js";
import GamePlay from "../model/GamePlay.js";

// Free plays allowed per game. Change here (or set GAMES_FREE_PLAYS on Render).
const FREE_PLAYS = Number(process.env.GAMES_FREE_PLAYS) || 5;

const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);

// "+91 98765 43210" -> "9876543210"
const cleanMobile = (v) => {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  return d;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const GAME_ID_RE = /^[a-z0-9-]{1,40}$/i;

// { "flash-anzan": 3, "hectoc": 5 }
const playsFor = async (leadId) => {
  const rows = await GamePlay.find({ leadId }).select("gameId count").lean();
  return Object.fromEntries(rows.map((r) => [r.gameId, r.count]));
};


// ==========================================
// POST /api/games/register   (no login needed)
// body: { name, email, mobile }
//
// If the same mobile OR the same email was used before, we give back the
// SAME person - so signing in again never gives fresh free plays.
// ==========================================
export const registerLead = async (req, res) => {
  try {
    const name = clean(req.body?.name);
    const email = clean(req.body?.email, 150).toLowerCase();
    const mobile = cleanMobile(req.body?.mobile);

    if (name.length < 2) return res.status(400).json({ message: "Please enter your name" });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "Please enter a valid email" });
    if (!/^\d{10}$/.test(mobile)) return res.status(400).json({ message: "Please enter a 10-digit mobile number" });

    // Same person? (match on mobile or email; oldest record wins)
    let lead = await GameLead.findOne({ $or: [{ mobile }, { email }] }).sort({ createdAt: 1 });

    if (lead) {
      lead.lastSeenAt = new Date();
      await lead.save();
    } else {
      lead = await GameLead.create({ name, email, mobile });
    }

    res.json({
      leadId: lead._id,
      name: lead.name,
      email: lead.email,
      mobile: lead.mobile,
      plays: await playsFor(lead._id),
      freePlays: FREE_PLAYS,
    });
  } catch (err) {
    console.error("games register error:", err);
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

    res.json({ plays: await playsFor(lead._id), freePlays: FREE_PLAYS });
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
    if (!(await GameLead.exists({ _id: leadId }))) {
      return res.status(404).json({ message: "Unknown user" });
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
// Everyone who signed in on the games website, with how many times
// they played each game. (Admin only - see routes/games.js)
// ==========================================
export const getAdminLeads = async (req, res) => {
  try {
    const peopleTotal = await GameLead.countDocuments({});
    const leads = await GameLead.find({}).sort({ createdAt: -1 }).limit(5000).lean();
    const ids = leads.map((l) => l._id);
    const rows = await GamePlay.find({ leadId: { $in: ids } }).select("leadId gameId count blocked").lean();

    const byLead = new Map(); // leadId -> { plays, total, blocked, hitLimit }
    const byGame = new Map(); // gameId -> { gameId, players, plays, hitLimit, blocked }

    for (const r of rows) {
      const key = String(r.leadId);
      const L = byLead.get(key) || { plays: {}, total: 0, blocked: 0, hitLimit: false };
      L.plays[r.gameId] = r.count;
      L.total += r.count;
      L.blocked += r.blocked || 0;
      if (r.count >= FREE_PLAYS) L.hitLimit = true;
      byLead.set(key, L);

      const G = byGame.get(r.gameId) || { gameId: r.gameId, players: 0, plays: 0, hitLimit: 0, blocked: 0 };
      if (r.count > 0) G.players += 1;
      G.plays += r.count;
      if (r.count >= FREE_PLAYS) G.hitLimit += 1;
      G.blocked += r.blocked || 0;
      byGame.set(r.gameId, G);
    }

    const list = leads.map((l) => {
      const L = byLead.get(String(l._id)) || { plays: {}, total: 0, blocked: 0, hitLimit: false };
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
    });
  } catch (err) {
    console.error("games admin error:", err);
    res.status(500).json({ message: "Could not load the games data" });
  }
};
