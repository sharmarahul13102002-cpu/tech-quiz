import Result from "../model/Result.js";

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "Aarav  SHARMA " -> "aarav sharma"
export const normName = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

// Picks the level-test result that belongs to ONE child.
// The level test was taken with the parent's e-mail (or, for older students, the student's e-mail).
// To keep brothers and sisters apart the child's NAME must match too.
export const pickResult = (rows, enr) => {
  const mails = [enr.parentEmail, enr.email].filter(Boolean).map((e) => String(e).toLowerCase());
  const mine = rows.filter((r) => mails.includes(String(r.email || "").toLowerCase()));
  const nm = normName(enr.name);
  return mine.find((r) => normName(r.studentName) === nm) || mine.find((r) => String(r.email || "").toLowerCase() === String(enr.email || "").toLowerCase()) || null;
};

export const findLevelResult = async (enr) => {
  const mails = [enr.parentEmail, enr.email].filter(Boolean);
  if (!mails.length) return null;
  const rows = await Result.find({ email: { $regex: new RegExp(`^(${mails.map(escapeRegex).join("|")})$`, "i") } })
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();
  return pickResult(rows, enr);
};