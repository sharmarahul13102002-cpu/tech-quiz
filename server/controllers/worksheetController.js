import Enrollment from "../model/Enrollment.js";
import LiveClass from "../model/LiveClass.js";
import ActivityDay from "../model/ActivityDay.js";
import WorksheetSubmission from "../model/WorksheetSubmission.js";
import { deadlineFor, findWorksheet, gradeWorksheet, opensAt, publicWorksheet, worksheetsFor } from "../utils/worksheets.js";
import { istDay } from "../utils/streaks.js";

const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);

const resultOf = (sub) => ({
  score: sub.score,
  max: sub.maxScore,
  byLevel: sub.byLevel,
  late: !!sub.late,
  submittedAt: sub.submittedAt,
});

const stateOf = (w, liveClasses, sub, now = new Date()) => {
  const opens = opensAt(w, liveClasses);
  const deadline = deadlineFor(w, liveClasses);
  let status = "open";
  if (sub) status = sub.late ? "late" : "done";
  else if (!opens || now < opens) status = "locked";
  else if (deadline && now > deadline) status = "overdue"; // can still be submitted, will show "Late"
  return { opens, deadline, status };
};

// ==========================================
// STUDENT: GET /api/student/worksheets
// ==========================================
export const listWorksheets = async (req, res) => {
  try {
    const email = req.student.email;
    const enrollment = await Enrollment.findOne({ email }).lean();
    if (!enrollment) return res.json({ worksheets: [] });
    const [liveClasses, subs] = await Promise.all([
      LiveClass.find({ classGroup: enrollment.classGroup }).lean(),
      WorksheetSubmission.find({ email }).lean(),
    ]);
    const subBy = new Map(subs.map((s) => [s.worksheetId, s]));
    const list = worksheetsFor(enrollment.classGroup).map((w) => {
      const sub = subBy.get(w.id);
      const st = stateOf(w, liveClasses, sub);
      return {
        id: w.id,
        title: w.title,
        classNo: w.classNo,
        questions: w.questions.length,
        maxMarks: publicWorksheet(w).maxMarks,
        status: st.status,
        deadline: st.deadline ? st.deadline.toISOString() : null,
        result: sub ? resultOf(sub) : null,
      };
    });
    res.json({ worksheets: list });
  } catch (err) {
    console.error("list worksheets error:", err);
    res.status(500).json({ message: "Could not load your worksheets." });
  }
};

const loadOpen = async (req, res) => {
  const w = findWorksheet(req.params.id);
  const enrollment = await Enrollment.findOne({ email: req.student.email }).lean();
  if (!w || !enrollment || w.classGroup !== enrollment.classGroup) {
    res.status(404).json({ message: "Worksheet not found." });
    return null;
  }
  const [liveClasses, sub] = await Promise.all([
    LiveClass.find({ classGroup: enrollment.classGroup }).lean(),
    WorksheetSubmission.findOne({ email: req.student.email, worksheetId: w.id }).lean(),
  ]);
  const st = stateOf(w, liveClasses, sub);
  if (st.status === "locked") {
    res.status(403).json({ message: `This worksheet opens after Class ${w.classNo}.`, code: "locked" });
    return null;
  }
  return { w, sub, st };
};

// STUDENT: GET /api/student/worksheets/:id   (questions only, never the answers)
export const getWorksheet = async (req, res) => {
  try {
    const found = await loadOpen(req, res);
    if (!found) return;
    const { w, sub, st } = found;
    res.json({
      ...publicWorksheet(w),
      deadline: st.deadline ? st.deadline.toISOString() : null,
      status: st.status,
      result: sub ? resultOf(sub) : null,
    });
  } catch (err) {
    console.error("get worksheet error:", err);
    res.status(500).json({ message: "Could not open the worksheet." });
  }
};

// STUDENT: POST /api/student/worksheets/:id/submit   { answers: { "1": ["255"], ... }, explanations: { "10": "..." } }
export const submitWorksheet = async (req, res) => {
  try {
    const found = await loadOpen(req, res);
    if (!found) return;
    const { w, sub, st } = found;
    if (sub) return res.status(409).json({ message: "You have already submitted this worksheet.", result: resultOf(sub) });

    const answers = {};
    for (const q of w.questions) {
      const given = Array.isArray(req.body?.answers?.[q.n]) ? req.body.answers[q.n] : [];
      answers[q.n] = q.parts.map((_, i) => clean(given[i], 40));
    }
    const explanations = {};
    for (const q of w.questions) if (q.explain) explanations[q.n] = clean(req.body?.explanations?.[q.n], 400);

    const now = new Date();
    const g = gradeWorksheet(w, answers);
    const late = !!st.deadline && now > st.deadline;
    let saved;
    try {
      saved = await WorksheetSubmission.create({
        email: req.student.email,
        worksheetId: w.id,
        classGroup: w.classGroup,
        answers,
        explanations,
        score: g.score,
        maxScore: g.max,
        byLevel: g.byLevel,
        submittedAt: now,
        late,
      });
    } catch (e) {
      if (e?.code !== 11000) throw e;
      const again = await WorksheetSubmission.findOne({ email: req.student.email, worksheetId: w.id }).lean();
      return res.status(409).json({ message: "You have already submitted this worksheet.", result: again ? resultOf(again) : null });
    }
    // submitting a worksheet counts as an active day for the streak
    try {
      await ActivityDay.updateOne({ email: req.student.email, day: istDay() }, { $addToSet: { sources: "worksheet" } }, { upsert: true });
    } catch (e) {
      if (e?.code !== 11000) console.error("activity day error:", e);
    }
    res.json({ result: resultOf(saved), perQuestion: g.perQuestion.map((p) => ({ n: p.n, ok: p.ok })) });
  } catch (err) {
    console.error("submit worksheet error:", err);
    res.status(500).json({ message: "Could not submit the worksheet. Please try again." });
  }
};

// ==========================================
// ADMIN: GET /api/admin/live/worksheets?group=3-4
// Who submitted, who was late, who has not.
// ==========================================
export const adminWorksheets = async (req, res) => {
  try {
    const group = clean(req.query.group, 10);
    const sheets = worksheetsFor(group);
    const [enrollments, liveClasses, subs] = await Promise.all([
      Enrollment.find({ classGroup: group }).sort({ name: 1 }).lean(),
      LiveClass.find({ classGroup: group }).lean(),
      WorksheetSubmission.find({ classGroup: group }).lean(),
    ]);
    const key = (e, id) => `${e}|${id}`;
    const subBy = new Map(subs.map((s) => [key(s.email, s.worksheetId), s]));
    const now = new Date();
    res.json({
      worksheets: sheets.map((w) => {
        const deadline = deadlineFor(w, liveClasses);
        const opens = opensAt(w, liveClasses);
        const rows = enrollments.map((e) => {
          const s = subBy.get(key(e.email, w.id));
          return {
            name: e.name,
            email: e.email,
            status: s ? (s.late ? "Late" : "On time") : deadline && now > deadline ? "Missed" : opens && now >= opens ? "Not yet" : "Locked",
            score: s ? s.score : null,
            max: s ? s.maxScore : null,
            submittedAt: s ? s.submittedAt : null,
          };
        });
        return {
          id: w.id,
          title: w.title,
          classNo: w.classNo,
          deadline: deadline ? deadline.toISOString() : null,
          counts: {
            onTime: rows.filter((r) => r.status === "On time").length,
            late: rows.filter((r) => r.status === "Late").length,
            pending: rows.filter((r) => r.status === "Not yet" || r.status === "Missed").length,
            total: rows.length,
          },
          rows,
        };
      }),
    });
  } catch (err) {
    console.error("admin worksheets error:", err);
    res.status(500).json({ message: "Could not load the worksheets." });
  }
};