// ==========================================
// The parent's view of one child for one module: used by the parent dashboard,
// the admin "Parent Reports" tab and the e-mail. Pure functions, no database.
// ==========================================
import { CURRICULUM } from "./curriculum.js";

const first = (name) => String(name || "").trim().split(/\s+/)[0] || "your child";

// classes = buildClasses(...) result, before = level test % or null, after = module quiz % or null,
// worksheets = { done, total } or null (not available yet)
export function moduleReport({ student, classes, moduleNum, before, after, worksheets = null, streak = null }) {
  const mod = classes?.modules?.find((m) => m.num === moduleNum);
  if (!mod) return null;
  const rows = classes.sessions.filter((s) => s.module === moduleNum);
  const held = rows.filter((s) => s.scheduled && s.ended);
  const present = held.filter((s) => s.status === "present").length;
  const hasBoth = Number.isFinite(before) && Number.isFinite(after);
  return {
    studentName: student.name,
    email: student.email,
    classGroup: student.classGroup,
    module: { num: mod.num, tag: mod.tag, name: mod.name },
    attendance: { present, held: held.length, total: rows.length, complete: held.length === rows.length && rows.length > 0 },
    worksheets,
    before: Number.isFinite(before) ? Math.round(before) : null,
    after: Number.isFinite(after) ? Math.round(after) : null,
    delta: deltaOf(hasBoth, before, after),
    streak: streak ? { current: streak.current, best: streak.best } : null,
    ready: !!mod && held.length > 0 && Number.isFinite(after),
  };
}
function deltaOf(both, b, a) {
  return both ? Math.round(a) - Math.round(b) : null;
}

const bar = (p) => {
  const n = Math.max(0, Math.min(10, Math.round(p / 10)));
  return "█".repeat(n) + "░".repeat(10 - n);
};

export function reportEmail(r, parentName = "") {
  const kid = first(r.studentName);
  const lines = [];
  lines.push(`Dear ${parentName ? parentName : "Parent"},`);
  lines.push("");
  lines.push(`Here is ${kid}'s progress report for ${r.module.tag} · ${r.module.name} (Bhanzu Speed Math, Class ${r.classGroup}).`);
  lines.push("");
  lines.push(`ATTENDANCE: ${r.attendance.present} of ${r.attendance.held} classes attended` + (r.attendance.held < r.attendance.total ? ` (${r.attendance.total - r.attendance.held} still to come)` : ""));
  if (r.worksheets) lines.push(`WORKSHEETS: ${r.worksheets.done} of ${r.worksheets.total} completed`);
  if (r.streak && r.streak.current > 0) lines.push(`LEARNING STREAK: ${r.streak.current} days`);
  lines.push("");
  if (r.before !== null && r.after !== null) {
    lines.push("PROGRESS IN THIS MODULE");
    lines.push(`BEFORE ${r.before}%  ➜  AFTER ${r.after}%   (${r.delta >= 0 ? "+" : ""}${r.delta} points)`);
    lines.push(`Before  ${bar(r.before)}  ${r.before}%`);
    lines.push(`After   ${bar(r.after)}  ${r.after}%`);
    lines.push("");
    lines.push(r.delta > 0 ? `${kid} has clearly grown in this module. Well done!` : r.delta === 0 ? `${kid} held steady in this module. A little daily practice will help.` : `${kid} can improve with a little more daily practice. We are here to help.`);
  } else if (r.after !== null) {
    lines.push(`MODULE QUIZ SCORE: ${r.after}%`);
  }
  lines.push("");
  lines.push("You can see everything, any time, on the Speed Math website: My activity (sign in with this e-mail address).");
  lines.push("");
  lines.push("Warm regards,");
  lines.push("Bhanzu Speed Math");
  return { subject: `${kid}'s Speed Math progress report · ${r.module.tag}`, body: lines.join("\n") };
}

export const moduleListFor = (group) => (CURRICULUM[group]?.modules || []).map((m) => ({ num: m.num, tag: m.tag, name: m.name }));