import { getAuth } from "@clerk/express";
import ActivityEvent from "../model/ActivityEvent.js";
import Feedback from "../model/Feedback.js";
import Result from "../model/Result.js";
import User from "../model/User.js";

const TIMEZONE = "Asia/Kolkata";
const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);

// A sign-in is counted once per 30 minutes per student, so page reloads
// do not inflate the number.
const SIGN_IN_GAP_MS = 30 * 60 * 1000;


// ==========================================
// STUDENT: a signed-in student opened the site
// POST /api/analytics/signin
// ==========================================
export const logSignIn = async (req, res) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Authentication required" });

    const recent = await ActivityEvent.findOne({
      clerkId: userId,
      type: "signed_in",
      createdAt: { $gte: new Date(Date.now() - SIGN_IN_GAP_MS) },
    }).select("_id");

    if (!recent) {
      await ActivityEvent.create({ clerkId: userId, type: "signed_in" });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.log("LOG SIGN IN ERROR:", err);
    // Counting must never disturb the student
    return res.status(200).json({ ok: false });
  }
};


// ==========================================
// STUDENT: a signed-in student chose a class on the entry form
// POST /api/analytics/class-chosen   body: { grade: "3-4" }
// This is how "signed in for this class" is counted, because the class is
// only known once the student has chosen it. Counted once per 30 minutes per
// student and class. Never disturbs the student.
// ==========================================
export const logClassChosen = async (req, res) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Authentication required" });

    const grade = clean(req.body?.grade);
    if (!grade) return res.status(400).json({ message: "Class is missing" });

    const recent = await ActivityEvent.findOne({
      clerkId: userId,
      type: "class_chosen",
      grade,
      createdAt: { $gte: new Date(Date.now() - SIGN_IN_GAP_MS) },
    }).select("_id");

    if (!recent) {
      await ActivityEvent.create({ clerkId: userId, type: "class_chosen", grade });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.log("LOG CLASS CHOSEN ERROR:", err);
    return res.status(200).json({ ok: false });
  }
};


// ==========================================
// Called from the test-session code when a brand new attempt starts.
// Never throws: counting must never stop a test from starting.
// ==========================================
export const logTestStarted = async (clerkId, grade) => {
  try {
    const recent = await ActivityEvent.findOne({
      clerkId,
      type: "test_started",
      createdAt: { $gte: new Date(Date.now() - 2 * 60 * 1000) },
    }).select("_id");

    if (!recent) {
      await ActivityEvent.create({
        clerkId,
        type: "test_started",
        grade: clean(grade),
      });
    }
  } catch (err) {
    console.log("LOG TEST STARTED ERROR:", err);
  }
};


// ==========================================
// STUDENT: send feedback after the test
// POST /api/analytics/feedback
// ==========================================
export const submitFeedback = async (req, res) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Authentication required" });

    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: "Please choose a rating from 1 to 5" });
    }

    // The class name is the test's class (for example "3-4"). Older versions of
    // the page sent the word "default" by mistake, so that is ignored and the
    // class of the student's last saved result is used instead.
    const sentGrade = clean(req.body.grade);
    const grade = sentGrade === "default" ? "" : sentGrade;

    const difficulty = ["too_easy", "just_right", "too_hard"].includes(req.body.difficulty)
      ? req.body.difficulty
      : "";
    const proctoring = ["fine", "annoying", "issues"].includes(req.body.proctoring)
      ? req.body.proctoring
      : "";

    // Name and e-mail come from the student's saved result, not from the browser
    const lastResult = await Result.findOne({ userId }).sort({ _id: -1 }).select("studentName email grade");

    await Feedback.findOneAndUpdate(
      { clerkId: userId, grade: grade || lastResult?.grade || "" },
      {
        clerkId: userId,
        studentName: lastResult?.studentName || "",
        email: lastResult?.email || "",
        grade: grade || lastResult?.grade || "",
        rating,
        difficulty,
        proctoring,
        comment: clean(req.body.comment, 500),
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({ success: true });
  } catch (err) {
    console.log("SUBMIT FEEDBACK ERROR:", err);
    return res.status(500).json({ message: "Could not save feedback" });
  }
};


// ---------- helpers for the admin numbers ----------
const idDate = { $toDate: "$_id" };

const readFilters = (req) => {
  const days = Math.max(0, Math.min(365, parseInt(req.query.days, 10) || 0));
  const grade = clean(req.query.grade);
  const since = days > 0 ? new Date(Date.now() - days * 24 * 60 * 60 * 1000) : null;
  return { days, grade, since };
};

const countDistinct = async (Model, match, field) => {
  const rows = await Model.aggregate([
    { $match: match },
    { $group: { _id: `$${field}` } },
    { $count: "n" },
  ]);
  return rows[0]?.n || 0;
};

const dayKey = (d) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);


// ==========================================
// ADMIN: overview numbers
// GET /api/analytics/overview?days=7&grade=Grade%201-2
// ==========================================
export const getOverview = async (req, res) => {
  try {
    const { days, grade, since } = readFilters(req);

    // Filters for the different collections
    const eventMatch = {};
    if (since) eventMatch.createdAt = { $gte: since };
    if (grade) eventMatch.grade = grade;

    const signInMatch = { type: "signed_in" };
    if (since) signInMatch.createdAt = { $gte: since };

    const startMatch = { ...eventMatch, type: "test_started" };

    const resultMatch = {};
    if (grade) resultMatch.grade = grade;
    if (since) resultMatch.$expr = { $gte: [idDate, since] };

    const feedbackMatch = {};
    if (grade) feedbackMatch.grade = grade;
    if (since) feedbackMatch.createdAt = { $gte: since };

    // Admin accounts are not students, so they are not counted
    const userMatch = { role: { $ne: "admin" }, ...(since ? { $expr: { $gte: [idDate, since] } } : {}) };

    const [
      totalUsers,
      signedInIds,
      signInCount,
      startedIds,
      startCount,
      completedIds,
      resultStats,
      feedbackStats,
    ] = await Promise.all([
      User.countDocuments(userMatch),
      ActivityEvent.distinct("clerkId", signInMatch),
      ActivityEvent.countDocuments(signInMatch),
      ActivityEvent.distinct("clerkId", startMatch),
      ActivityEvent.countDocuments(startMatch),
      Result.distinct("userId", resultMatch),
      Result.aggregate([
        { $match: resultMatch },
        {
          $group: {
            _id: null,
            completed: { $sum: 1 },
            avgScore: {
              $avg: {
                $cond: [
                  { $gt: ["$totalQuestions", 0] },
                  { $multiply: [{ $divide: ["$correct", "$totalQuestions"] }, 100] },
                  0,
                ],
              },
            },
            avgTime: { $avg: "$timeTaken" },
          },
        },
      ]),
      Feedback.aggregate([
        { $match: feedbackMatch },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            avgRating: { $avg: "$rating" },
          },
        },
      ]),
    ]);

    // Feedback breakdowns
    const countBy = async (field) => {
      const rows = await Feedback.aggregate([
        { $match: feedbackMatch },
        { $group: { _id: `$${field}`, n: { $sum: 1 } } },
      ]);
      const out = {};
      rows.forEach((r) => {
        out[String(r._id ?? "")] = r.n;
      });
      return out;
    };
    const [ratingCounts, difficultyCounts, proctoringCounts] = await Promise.all([
      countBy("rating"),
      countBy("difficulty"),
      countBy("proctoring"),
    ]);

    // Per class
    // Students who signed in for a class = chose the class, or started it
    // (or finished it, added below). The class is only known from then on.
    const classEventMatch = { ...eventMatch, type: { $in: ["class_chosen", "test_started"] } };
    if (!grade) classEventMatch.grade = { $ne: "" };

    const [startsByGrade, resultsByGrade, feedbackByGrade, gradeList, signedByGrade, eventGrades] = await Promise.all([
      ActivityEvent.aggregate([
        { $match: startMatch },
        { $group: { _id: "$grade", users: { $addToSet: "$clerkId" } } },
      ]),
      Result.aggregate([
        { $match: resultMatch },
        {
          $group: {
            _id: "$grade",
            completed: { $sum: 1 },
            students: { $addToSet: "$userId" },
            avgScore: {
              $avg: {
                $cond: [
                  { $gt: ["$totalQuestions", 0] },
                  { $multiply: [{ $divide: ["$correct", "$totalQuestions"] }, 100] },
                  0,
                ],
              },
            },
            avgTime: { $avg: "$timeTaken" },
          },
        },
      ]),
      Feedback.aggregate([
        { $match: feedbackMatch },
        { $group: { _id: "$grade", count: { $sum: 1 }, avgRating: { $avg: "$rating" } } },
      ]),
      Result.distinct("grade"),
      ActivityEvent.aggregate([
        { $match: classEventMatch },
        { $group: { _id: "$grade", users: { $addToSet: "$clerkId" } } },
      ]),
      ActivityEvent.distinct("grade", { type: { $in: ["class_chosen", "test_started"] } }),
    ]);

    const gradeMap = {};
    const ensure = (g) => {
      const key = String(g ?? "");
      if (!gradeMap[key]) {
        gradeMap[key] = {
          grade: key || "(no class)",
          signedIn: 0,
          started: 0,
          completed: 0,
          avgScore: null,
          avgTime: null,
          feedbackCount: 0,
          avgRating: null,
        };
      }
      return gradeMap[key];
    };
    // Started = has a recorded start OR has a finished test (a finished test
    // must have been started, even if the start was before starts were recorded)
    const startedSets = {};
    const addStarted = (g, ids) => {
      const key = String(g ?? "");
      if (!startedSets[key]) startedSets[key] = new Set();
      (ids || []).forEach((id) => startedSets[key].add(id));
    };
    startsByGrade.forEach((r) => addStarted(r._id, r.users));
    resultsByGrade.forEach((r) => addStarted(r._id, r.students));
    Object.keys(startedSets).forEach((key) => {
      ensure(key).started = startedSets[key].size;
    });
    resultsByGrade.forEach((r) => {
      const row = ensure(r._id);
      row.completed = r.students.length;
      row.avgScore = r.avgScore;
      row.avgTime = r.avgTime;
    });
    feedbackByGrade.forEach((r) => {
      const row = ensure(r._id);
      row.feedbackCount = r.count;
      row.avgRating = r.avgRating;
    });

    // signed in for a class = chose it, started it or finished it (each student once)
    const idsByGrade = {};
    const addIds = (g, ids) => {
      const key = String(g ?? "");
      if (!key) return;
      if (!idsByGrade[key]) idsByGrade[key] = new Set();
      (ids || []).forEach((id) => idsByGrade[key].add(id));
    };
    signedByGrade.forEach((r) => addIds(r._id, r.users));
    resultsByGrade.forEach((r) => addIds(r._id, r.students));
    Object.keys(idsByGrade).forEach((key) => {
      ensure(key).signedIn = idsByGrade[key].size;
    });

    // Everyone who signed in, mixed: real sign-in events PLUS anyone who chose,
    // started or finished a class (they must have signed in, even if that
    // sign-in was before sign-ins were recorded). Each student counted once.
    const signedSet = new Set(grade ? [] : (signedInIds || []));
    Object.values(idsByGrade).forEach((set) => set.forEach((id) => signedSet.add(id)));
    const signedInStudents = signedSet.size;

    const startedSet = new Set([...(startedIds || []), ...(completedIds || [])]);
    const startedStudents = startedSet.size;
    const completedStudents = (completedIds || []).length;

    // Per day (last N days; 14 when "all time" is chosen)
    const dayCount = days > 0 ? Math.min(days, 60) : 14;
    // one extra day at the start, so the first Indian-time day is complete
    const dayFrom = new Date(Date.now() - dayCount * 24 * 60 * 60 * 1000);
    dayFrom.setHours(0, 0, 0, 0);

    const dayFormat = { format: "%Y-%m-%d", timezone: TIMEZONE };
    const gradeFilter = grade ? { grade } : {};

    // Per day, each student once: signed in (all classes), chose a class,
    // started a test, or finished one. A student who did any of these that day
    // must have signed in.
    const dayEventMatch = grade
      ? { type: { $in: ["class_chosen", "test_started"] }, createdAt: { $gte: dayFrom }, grade }
      : { type: { $in: ["signed_in", "class_chosen", "test_started"] }, createdAt: { $gte: dayFrom } };

    const [signedEventsByDay, startsByDay, resultsByDay, resultStudentsByDay] = await Promise.all([
      ActivityEvent.aggregate([
        { $match: dayEventMatch },
        {
          $group: {
            _id: { d: { $dateToString: { date: "$createdAt", ...dayFormat } }, u: "$clerkId" },
          },
        },
      ]),
      ActivityEvent.aggregate([
        { $match: { type: "test_started", createdAt: { $gte: dayFrom }, ...gradeFilter } },
        {
          $group: {
            _id: { d: { $dateToString: { date: "$createdAt", ...dayFormat } }, u: "$clerkId" },
          },
        },
      ]),
      Result.aggregate([
        { $match: { ...gradeFilter, $expr: { $gte: [idDate, dayFrom] } } },
        { $group: { _id: { $dateToString: { date: idDate, ...dayFormat } }, n: { $sum: 1 } } },
      ]),
      Result.aggregate([
        { $match: { ...gradeFilter, $expr: { $gte: [idDate, dayFrom] } } },
        {
          $group: {
            _id: { d: { $dateToString: { date: idDate, ...dayFormat } }, u: "$userId" },
          },
        },
      ]),
    ]);

    const signedPerDay = {};
    [...signedEventsByDay, ...resultStudentsByDay].forEach((r) => {
      const d = r._id.d;
      if (!signedPerDay[d]) signedPerDay[d] = new Set();
      signedPerDay[d].add(r._id.u);
    });

    const toMap = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.n]));
    const mTests = toMap(resultsByDay);
    // finished per day = different students who finished a test that day
    const finishedPerDay = {};
    resultStudentsByDay.forEach((r) => {
      const d = r._id.d;
      finishedPerDay[d] = (finishedPerDay[d] || 0) + 1;
    });
    // started per day = recorded starts + finished tests, each student once
    const startedPerDay = {};
    [...startsByDay, ...resultStudentsByDay].forEach((r) => {
      const d = r._id.d;
      if (!startedPerDay[d]) startedPerDay[d] = new Set();
      startedPerDay[d].add(r._id.u);
    });

    const daily = [];
    for (let i = dayCount - 1; i >= 0; i--) {
      const key = dayKey(new Date(Date.now() - i * 24 * 60 * 60 * 1000));
      daily.push({
        date: key,
        signedIn: signedPerDay[key]?.size || 0,
        started: startedPerDay[key]?.size || 0,
        completed: finishedPerDay[key] || 0,
        completedTests: mTests[key] || 0,
      });
    }

    const rs = resultStats[0] || {};
    const fs = feedbackStats[0] || {};

    return res.status(200).json({
      filters: { days, grade },
      grades: Array.from(new Set([...gradeList, ...eventGrades])).filter((g) => g && g !== "default").sort(),
      totals: {
        registeredStudents: totalUsers,
        signedInStudents,
        signInCount,
        startedStudents,
        startCount: Math.max(startCount, (resultStats[0] || {}).completed || 0),
        completedStudents,
        completedTests: rs.completed || 0,
        // class by class: started a class's test but has no result for it
        notFinished: Object.values(gradeMap).reduce((sum, g) => sum + Math.max(0, g.started - g.completed), 0),
        avgScorePercent: rs.avgScore ?? null,
        avgTimeSeconds: rs.avgTime ?? null,
        feedbackCount: fs.count || 0,
        avgRating: fs.avgRating ?? null,
      },
      feedbackBreakdown: {
        rating: ratingCounts,
        difficulty: difficultyCounts,
        proctoring: proctoringCounts,
      },
      // "default" is not a class (old feedback was saved under it), so it is not listed
      byGrade: Object.values(gradeMap)
        .filter((g) => g.grade !== "default")
        .sort((a, b) => a.grade.localeCompare(b.grade)),
      daily,
    });
  } catch (err) {
    console.log("GET OVERVIEW ERROR:", err);
    return res.status(500).json({ message: err.message || "Could not load overview" });
  }
};


// ==========================================
// ADMIN: who did what (one row per student PER CLASS)
// GET /api/analytics/students?days=&grade=
//
// A student who took the tests of two classes gets two rows, one in each
// class, so every class always shows its own students.
//
// Status of each row (inside the chosen period):
//   completed       = has a saved result in that class (auto-submitted is flagged)
//   not_finished    = started that class's test, but no result
//   signed_in_only  = signed in, did not start a test. It has a class when the
//                     student chose a class, and no class otherwise
//   not_signed_in   = has an account, never signed in        (no class)
// Rows without a class only appear under "all classes".
//
// counts = number of rows (used by the filter buttons)
// people = number of different students, each counted once with the best
//          status he or she has (used by the pie chart)
// ==========================================
const AUTO_SUBMIT_REASONS = [
  "screen_navigation",
  "multiple_people",
  "forbidden_object",
  "screenshot_attempt",
  "no_person",
  "voice_detected",
];

const STATUS_RANK = { completed: 4, not_finished: 3, signed_in_only: 2, not_signed_in: 1 };

const userDisplayName = (u) =>
  clean(
    u?.name ||
      u?.fullName ||
      [u?.firstName, u?.lastName].filter(Boolean).join(" ") ||
      u?.username,
    100
  );

const newestDate = (...dates) =>
  dates.filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0] || null;

export const getStudentActivity = async (req, res) => {
  try {
    const { grade, since } = readFilters(req);

    const eventMatch = since ? { createdAt: { $gte: since } } : {};
    const resultMatch = since ? { $expr: { $gte: [idDate, since] } } : {};

    const [users, events, results] = await Promise.all([
      User.find({}).select("clerkId email role name fullName firstName lastName username").lean(),
      ActivityEvent.aggregate([
        { $match: eventMatch },
        {
          $group: {
            _id: { u: "$clerkId", t: "$type", g: "$grade" },
            last: { $max: "$createdAt" },
            count: { $sum: 1 },
          },
        },
      ]),
      Result.find(resultMatch)
        .sort({ _id: 1 })
        .select(
          "userId studentName email grade correct totalQuestions accuracy timeTaken screenViolations submissionReason"
        )
        .lean(),
    ]);

    const adminIds = new Set(users.filter((u) => u.role === "admin").map((u) => u.clerkId));

    // one record per student
    const people = new Map();
    const personOf = (id) => {
      if (!people.has(id)) {
        people.set(id, {
          clerkId: id,
          name: "",
          email: "",
          signIns: 0,
          lastSignIn: null,
          byGrade: new Map(), // class -> { attempts, lastStart, result, resultDate }
        });
      }
      return people.get(id);
    };
    const gradeOf = (person, g) => {
      if (!person.byGrade.has(g)) person.byGrade.set(g, { attempts: 0, chosen: false, lastStart: null, result: null, resultDate: null });
      return person.byGrade.get(g);
    };

    users.forEach((u) => {
      if (!u.clerkId || adminIds.has(u.clerkId)) return;
      const p = personOf(u.clerkId);
      p.name = userDisplayName(u);
      p.email = clean(u.email, 200);
    });

    // An admin account that only signed in is not a student, so it is left out.
    // But if an admin account started or finished a test (for example the
    // owner testing the portal), that test is shown like any other.
    events.forEach((e) => {
      const id = e._id.u;
      if (!id) return;
      if (e._id.t === "signed_in") {
        if (adminIds.has(id)) return;
        const p = personOf(id);
        p.signIns += e.count;
        p.lastSignIn = newestDate(p.lastSignIn, e.last);
      } else if (e._id.t === "class_chosen" && e._id.g) {
        const p = personOf(id);
        const g = gradeOf(p, e._id.g);
        g.chosen = true;
        g.lastStart = newestDate(g.lastStart, e.last);
      } else if (e._id.t === "test_started" && e._id.g) {
        const p = personOf(id);
        const g = gradeOf(p, e._id.g);
        g.attempts += e.count;
        g.lastStart = newestDate(g.lastStart, e.last);
      }
    });

    // oldest first, so the latest result of each student in each class wins
    results.forEach((x) => {
      if (!x.userId) return;
      const p = personOf(x.userId);
      const g = gradeOf(p, x.grade || "");
      g.result = x;
      g.resultDate = x._id.getTimestamp();
    });

    // name and e-mail for admin accounts that took a test (the loop above skips admins)
    const userById = new Map(users.map((u) => [u.clerkId, u]));
    people.forEach((p) => {
      if (p.name || p.email) return;
      const u = userById.get(p.clerkId);
      if (u) {
        p.name = userDisplayName(u);
        p.email = clean(u.email, 200);
      }
    });

    let rows = [];
    people.forEach((p) => {
      const make = (g, info) => {
        const x = info?.result || null;
        const status = x
          ? "completed"
          : info?.attempts
          ? "not_finished"
          : info?.chosen || p.signIns
          ? "signed_in_only"
          : "not_signed_in";
        return {
          clerkId: p.clerkId,
          name: x?.studentName || p.name || "",
          email: x?.email || p.email || "",
          grade: g,
          status,
          autoSubmitted: !!x && AUTO_SUBMIT_REASONS.includes(x.submissionReason),
          submissionReason: x?.submissionReason || "",
          lastActive: newestDate(p.lastSignIn, info?.lastStart, info?.resultDate),
          signIns: p.signIns,
          attempts: info?.attempts || 0,
          correct: x ? x.correct ?? 0 : null,
          totalQuestions: x ? x.totalQuestions ?? 0 : null,
          accuracy: x ? x.accuracy ?? null : null,
          timeTaken: x ? x.timeTaken ?? null : null,
          screenViolations: x ? x.screenViolations ?? 0 : null,
        };
      };

      if (p.byGrade.size === 0) {
        rows.push(make("", null));
      } else {
        p.byGrade.forEach((info, g) => rows.push(make(g, info)));
      }
    });

    if (grade) rows = rows.filter((s) => s.grade === grade);

    rows.sort((a, b) => {
      const ta = a.lastActive ? new Date(a.lastActive).getTime() : 0;
      const tb = b.lastActive ? new Date(b.lastActive).getTime() : 0;
      return tb - ta;
    });

    const emptyCounts = () => ({
      all: 0,
      completed: 0,
      not_finished: 0,
      signed_in_only: 0,
      not_signed_in: 0,
      auto_submitted: 0,
    });

    const counts = emptyCounts();
    rows.forEach((s) => {
      counts.all += 1;
      counts[s.status] += 1;
      if (s.autoSubmitted) counts.auto_submitted += 1;
    });

    // each different student once, with the best status he or she has
    const best = new Map();
    rows.forEach((s) => {
      const old = best.get(s.clerkId);
      if (!old || STATUS_RANK[s.status] > STATUS_RANK[old]) best.set(s.clerkId, s.status);
    });
    const peopleCounts = emptyCounts();
    best.forEach((status) => {
      peopleCounts.all += 1;
      peopleCounts[status] += 1;
    });

    return res.status(200).json({ counts, people: peopleCounts, students: rows });
  } catch (err) {
    console.log("GET STUDENT ACTIVITY ERROR:", err);
    return res.status(500).json({ message: err.message || "Could not load student activity" });
  }
};


// ==========================================
// ADMIN: all feedback
// GET /api/analytics/feedback?days=&grade=
// ==========================================
export const getFeedbackList = async (req, res) => {
  try {
    const { grade, since } = readFilters(req);
    const match = {};
    if (grade) match.grade = grade;
    if (since) match.createdAt = { $gte: since };

    const rows = await Feedback.find(match).sort({ createdAt: -1 }).limit(1000).lean();

    return res.status(200).json(
      rows.map((f) => ({
        _id: f._id,
        studentName: f.studentName,
        email: f.email,
        grade: f.grade,
        rating: f.rating,
        difficulty: f.difficulty,
        proctoring: f.proctoring,
        comment: f.comment,
        createdAt: f.createdAt,
      }))
    );
  } catch (err) {
    console.log("GET FEEDBACK ERROR:", err);
    return res.status(500).json({ message: err.message || "Could not load feedback" });
  }
};