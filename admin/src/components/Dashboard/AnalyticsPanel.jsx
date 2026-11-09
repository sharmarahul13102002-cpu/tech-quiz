import React, { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Search } from "lucide-react";
// xlsx-js-style works exactly like "xlsx" but can also colour and space the cells.
// Install it once:  cd admin   then   npm install xlsx-js-style
import * as XLSX from "xlsx-js-style";
import { useApi } from "../../services/api/api.js";

/* =========================================================
   OVERVIEW + FEEDBACK (admin only)

   Two ways to look at the numbers (tabs at the top):
     - "All classes (mixed)"  every class together
     - one tab per class      each class on its own

   Shows numbers, a pie chart, bar charts, a "who did what" list of
   students, and what students said in their feedback.
   The Excel file has the mixed numbers AND every class separately.
   ========================================================= */

const PERIODS = [
  { value: 0, label: "All time" },
  { value: 1, label: "Last 24 hours" },
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
];

const DIFFICULTY_LABEL = {
  too_easy: "Too easy",
  just_right: "Just right",
  too_hard: "Too hard",
};

const PROCTORING_LABEL = {
  fine: "No problem",
  annoying: "A bit annoying",
  issues: "Had technical issues",
};

// A test is 30 minutes long. "Started, not finished" with recent activity = still being taken.
const IN_PROGRESS_MINUTES = 35;
const unfinishedLabel = (student) => {
  const t = student && student.lastActive ? new Date(student.lastActive).getTime() : 0;
  if (t && Date.now() - t <= IN_PROGRESS_MINUTES * 60 * 1000) return "In progress";
  return "Left unfinished";
};

const STATUS_LABEL = {
  completed: "Completed",
  not_finished: "Started, not finished",
  signed_in_only: "Signed in, did not start",
  not_signed_in: "Not signed in",
};

// chip colours: background, text
const STATUS_CHIP = {
  completed: ["#dcfce7", "#166534"],
  auto_submitted: ["#e5e7eb", "#374151"],
  not_finished: ["#fef3c7", "#92400e"],
  signed_in_only: ["#e0f2fe", "#075985"],
  not_signed_in: ["#f3f4f6", "#6b7280"],
};

const AUTO_SUBMIT_TEXT = {
  screen_navigation: "Left the test screen again after the warnings",
  multiple_people: "More than one person seen again after the warnings",
  forbidden_object: "Phone or book seen again after the warnings",
  screenshot_attempt: "Screenshot tried again after the warnings",
  no_person: "No person in the camera again after the warnings",
  voice_detected: "Another voice heard again after the warnings",
};

const COLOR = {
  signed: "#0ea5e9",
  started: "#f59e0b",
  done: "#16a34a",
  never: "#9ca3af",
};

const fmtTime = (seconds) => {
  const s = Math.round(Number(seconds));
  if (!Number.isFinite(s) || s <= 0) return "—";
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
};

const fmtPct = (v) => (v === null || v === undefined ? "—" : `${Math.round(v)}%`);
const fmtRating = (v) => (v === null || v === undefined ? "—" : Number(v).toFixed(1));
const fmtDate = (d) => {
  const x = new Date(d);
  return Number.isNaN(x.getTime())
    ? ""
    : x.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const fmtShortDate = (d) => {
  if (!d) return "—";
  const x = new Date(d);
  return Number.isNaN(x.getTime())
    ? "—"
    : x.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
};

const classLabel = (g) => (/^\d/.test(String(g)) ? `Class ${g}` : String(g));

/* =========================================================
   NUMBERS FOR ONE VIEW (mixed, or one class)

   A sign-in happens before the student picks a class, so for a single
   class "signed in" means: signed in AND chose / started / finished that
   class. The server counts this in byGrade[].signedIn.
   ========================================================= */
const cardsFor = (overview, studentData, isAll, grade) => {
  const t = overview?.totals || {};
  const list = studentData?.students || null;

  let registered = t.registeredStudents ?? 0;
  let signedIn = t.signedInStudents ?? 0;
  let signIns = t.signInCount ?? 0;

  if (!isAll) {
    registered = list ? list.length : null;
    const row = (overview?.byGrade || []).find((g) => g.grade === grade) || (overview?.byGrade || [])[0];
    signedIn = row ? row.signedIn ?? 0 : 0;
    signIns = null; // sessions are not counted per class
  }

  return {
    registered,
    signedIn,
    signIns,
    started: t.startedStudents ?? 0,
    startCount: t.startCount ?? 0,
    completed: t.completedStudents ?? 0,
    completedTests: t.completedTests ?? 0,
    notFinished: t.notFinished ?? 0,
    avgScore: t.avgScorePercent ?? null,
    avgTime: t.avgTimeSeconds ?? null,
    feedbackCount: t.feedbackCount ?? 0,
    avgRating: t.avgRating ?? null,
  };
};

/* =========================================================
   EXCEL
   ========================================================= */

const THIN = { style: "thin", color: { rgb: "BFBFBF" } };
const CELL_BORDER = { top: THIN, bottom: THIN, left: THIN, right: THIN };

/* Makes every sheet easy to read: wider columns, taller rows, centred text,
   thin borders and a bold coloured header row. */
const prettifySheet = (ws, { wrapColumns = [] } = {}) => {
  if (!ws || !ws["!ref"]) return ws;
  const range = XLSX.utils.decode_range(ws["!ref"]);
  const widths = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    let longest = 10;
    for (let r = range.s.r; r <= range.e.r; r++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.v === undefined || cell.v === null) continue;
      longest = Math.max(longest, String(cell.v).length);
    }
    widths.push({ wch: Math.min(60, longest + 6) });
  }
  ws["!cols"] = widths;
  const rows = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    rows.push({ hpx: r === range.s.r ? 34 : 26 });
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell) continue;
      const isHeader = r === range.s.r;
      const wrap = wrapColumns.includes(c) && !isHeader;
      cell.s = {
        font: isHeader ? { bold: true, color: { rgb: "FFFFFF" }, sz: 12 } : { sz: 11 },
        fill: isHeader ? { patternType: "solid", fgColor: { rgb: "1F4E79" } } : undefined,
        alignment: {
          horizontal: wrap ? "left" : "center",
          vertical: "center",
          wrapText: isHeader || wrap,
        },
        border: CELL_BORDER,
      };
    }
  }
  ws["!rows"] = rows;
  return ws;
};

const submittedAsText = (s) => {
  if (s.status !== "completed") return "";
  if (s.autoSubmitted) return `Auto-submitted: ${AUTO_SUBMIT_TEXT[s.submissionReason] || "after the warnings"}`;
  if (s.submissionReason === "time_up") return "Time over";
  return "Submitted by the student";
};

const studentRowsForExcel = (list) =>
  (list || []).map((s) => ({
    Student: s.name || "—",
    Email: s.email || "—",
    Class: s.grade || "—",
    "Last active": s.lastActive ? fmtDate(s.lastActive) : "—",
    Status:
      s.status === "completed" && s.autoSubmitted
        ? "Auto-submitted"
        : s.status === "not_finished"
          ? unfinishedLabel(s)
          : STATUS_LABEL[s.status] || s.status,
    "Submitted as": submittedAsText(s) || "—",
    Correct: s.correct ?? "—",
    "Total Questions": s.totalQuestions ?? "—",
    Accuracy: s.accuracy === null || s.accuracy === undefined ? "—" : `${Math.round(s.accuracy * 10) / 10}%`,
    "Time Taken": s.timeTaken ? fmtTime(s.timeTaken) : "—",
    "Screen Violations": s.screenViolations ?? "—",
    "Sign-ins": s.signIns,
    "Test starts": s.attempts,
  }));

/* The data of every Excel sheet, without any styling (easy to test).
   data = { all: {overview, students}, classes: [{grade, overview, students}], feedback } */
const buildSheetsData = (data) => {
  const { all, classes, feedback } = data;
  const sheets = [];

  // 1. Summary: mixed numbers and every class side by side
  const views = [
    { name: "All classes (mixed)", cards: cardsFor(all.overview, all.students, true, "") },
    ...classes.map((c) => ({ name: classLabel(c.grade), cards: cardsFor(c.overview, c.students, false, c.grade) })),
  ];
  const items = [
    ["Registered students (class columns: students who started or finished that class's test)", (c) => c.registered],
    ["Students who signed in (class columns: signed in and chose that class)", (c) => c.signedIn],
    ["Sign-ins (sessions)", (c) => c.signIns],
    ["Students who started a test", (c) => c.started],
    ["Test starts", (c) => c.startCount],
    ["Students who completed a test", (c) => c.completed],
    ["Completed tests", (c) => c.completedTests],
    ["Started but not finished", (c) => c.notFinished],
    ["Average score (%)", (c) => (c.avgScore === null ? "" : Math.round(c.avgScore))],
    ["Average time taken", (c) => fmtTime(c.avgTime)],
    ["Feedback received", (c) => c.feedbackCount],
    ["Average rating (out of 5)", (c) => (c.avgRating === null ? "" : Number(c.avgRating.toFixed(2)))],
  ];
  sheets.push({
    name: "Summary",
    rows: items.map(([label, get]) => {
      const row = { Item: label };
      views.forEach((v) => {
        const value = get(v.cards);
        row[v.name] = value === null || value === undefined ? "—" : value;
      });
      return row;
    }),
    wrapColumns: [0],
  });

  // 2. By class
  sheets.push({
    name: "By Class",
    rows: (all.overview.byGrade || []).map((g) => ({
      Class: g.grade,
      "Students signed in": g.signedIn ?? 0,
      "Students started": g.started,
      "Students completed": g.completed,
      "Average score (%)": g.avgScore === null ? "" : Math.round(g.avgScore),
      "Average time": fmtTime(g.avgTime),
      "Feedback received": g.feedbackCount,
      "Average rating": g.avgRating === null ? "" : Number(g.avgRating.toFixed(2)),
    })),
  });

  // 3. Day by day: mixed, plus started and completed for each class
  const dailyRows = (all.overview.daily || []).map((d, i) => {
    const row = {
      Date: d.date,
      "All classes: signed in": d.signedIn,
      "All classes: started": d.started,
      "All classes: completed (students)": d.completed,
      "All classes: tests finished": d.completedTests ?? d.completed,
    };
    classes.forEach((c) => {
      const cd = c.overview.daily?.[i] || {};
      row[`${classLabel(c.grade)}: signed in`] = cd.signedIn ?? 0;
      row[`${classLabel(c.grade)}: started`] = cd.started ?? 0;
      row[`${classLabel(c.grade)}: completed (students)`] = cd.completed ?? 0;
      row[`${classLabel(c.grade)}: tests finished`] = cd.completedTests ?? cd.completed ?? 0;
    });
    return row;
  });
  sheets.push({ name: "Daily", rows: dailyRows });

  // 4. Students: everyone mixed, then one sheet per class
  if (all.students) {
    sheets.push({ name: "Students (all)", rows: studentRowsForExcel(all.students.students), wrapColumns: [5] });
    classes.forEach((c) => {
      if (!c.students) return;
      sheets.push({
        name: `Students ${c.grade}`,
        rows: studentRowsForExcel(c.students.students),
        wrapColumns: [5],
      });
    });
  }

  // 5. Feedback
  sheets.push({
    name: "Feedback",
    rows: (feedback || []).map((f) => ({
      Date: fmtDate(f.createdAt),
      Student: f.studentName,
      Email: f.email,
      Class: f.grade,
      Rating: f.rating,
      Difficulty: DIFFICULTY_LABEL[f.difficulty] || "",
      "Camera / monitoring": PROCTORING_LABEL[f.proctoring] || "",
      Comment: f.comment,
    })),
    wrapColumns: [7],
  });

  return sheets;
};

const safeSheetName = (name, used) => {
  const clean = String(name).replace(/[\\/?*[\]:]/g, "-").trim() || "Sheet";
  let out = clean.slice(0, 31);
  let n = 2;
  while (used.has(out.toLowerCase())) {
    const suffix = ` (${n++})`;
    out = clean.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(out.toLowerCase());
  return out;
};

const buildWorkbook = (data) => {
  const wb = XLSX.utils.book_new();
  const used = new Set();
  buildSheetsData(data).forEach((sheet) => {
    // an empty sheet still gets its header row
    const ws = XLSX.utils.json_to_sheet(sheet.rows.length ? sheet.rows : [{ Info: "No data yet" }]);
    XLSX.utils.book_append_sheet(wb, prettifySheet(ws, { wrapColumns: sheet.wrapColumns }), safeSheetName(sheet.name, used));
  });
  return wb;
};

/* =========================================================
   SMALL SCREEN PARTS
   ========================================================= */

const StatCard = ({ label, value, hint, color }) => (
  <div className="rounded-xl border border-gray-200 bg-white p-4">
    <p className="text-xs font-medium text-gray-500">{label}</p>
    <p className="mt-1 text-3xl font-bold text-gray-800" style={color ? { color } : undefined}>
      {value}
    </p>
    {hint ? <p className="mt-0.5 text-xs text-gray-400">{hint}</p> : null}
  </div>
);

const Bar = ({ label, value, max, color = "bg-indigo-500" }) => (
  <div className="flex items-center gap-3 text-sm">
    <span className="w-40 shrink-0 text-gray-600">{label}</span>
    <div className="h-3 flex-1 overflow-hidden rounded-full bg-gray-100">
      <div
        className={`h-full rounded-full ${color}`}
        style={{ width: `${max > 0 ? Math.round((value / max) * 100) : 0}%` }}
      />
    </div>
    <span className="w-10 text-right font-semibold text-gray-700">{value}</span>
  </div>
);

/* Pie chart (donut) with the numbers beside it */
const DonutChart = ({ parts, centerLabel }) => {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const r = 70;
  const cx = 90;
  const cy = 90;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-6">
      <svg width="180" height="180" viewBox="0 0 180 180" className="shrink-0">
        {total === 0 ? (
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e5e7eb" strokeWidth="30" />
        ) : (
          parts
            .filter((p) => p.value > 0)
            .map((p) => {
              const len = (circ * p.value) / total;
              const el = (
                <circle
                  key={p.label}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={p.color}
                  strokeWidth="30"
                  strokeDasharray={`${len} ${circ - len}`}
                  strokeDashoffset={-offset}
                  transform={`rotate(-90 ${cx} ${cy})`}
                />
              );
              offset += len;
              return el;
            })
        )}
        <text x={cx} y={cy - 2} textAnchor="middle" fontSize="30" fontWeight="700" fill="#111827">
          {total}
        </text>
        <text x={cx} y={cy + 18} textAnchor="middle" fontSize="12" fill="#6b7280">
          {centerLabel}
        </text>
      </svg>
      <div className="min-w-[220px] flex-1">
        {parts.map((p) => (
          <div key={p.label} className="my-2 flex items-center gap-2 text-sm">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: p.color }} />
            <span className="flex-1 text-gray-700">
              {p.label}
              {p.note ? <span className="ml-2 text-xs font-medium text-gray-400">({p.note})</span> : null}
            </span>
            <b className="text-gray-800">{p.value}</b>
            <span className="w-10 text-right text-gray-500">{total > 0 ? Math.round((p.value * 100) / total) : 0}%</span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* Bar chart: groups of bars, the number is printed on every bar */
const GroupedBars = ({ groups, series, height = 230 }) => {
  const W = 640;
  const pl = 36;
  const pr = 8;
  const pt = 18;
  const pb = 34;
  const ch = height - pt - pb;
  const rawMax = Math.max(1, ...groups.flatMap((g) => g.values));
  const step = Math.max(1, Math.ceil(rawMax / 4));
  const ticks = [];
  for (let v = 0; v <= rawMax + step - 1; v += step) ticks.push(v);
  const top = ticks[ticks.length - 1];
  const gw = (W - pl - pr) / Math.max(1, groups.length);
  const n = series.length;
  const barW = Math.max(3, Math.min(40, (gw * 0.72) / n - 4));
  const showValues = barW >= 14;
  const labelEvery = Math.max(1, Math.ceil(groups.length / 10));

  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-4 text-xs text-gray-600">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${height}`} className="h-auto w-full">
        {ticks.map((v) => {
          const y = pt + ch - (ch * v) / top;
          return (
            <g key={v}>
              <line x1={pl} x2={W - pr} y1={y} y2={y} stroke="#e5e7eb" />
              <text x={pl - 6} y={y + 4} textAnchor="end" fontSize="11" fill="#6b7280">
                {v}
              </text>
            </g>
          );
        })}
        {groups.map((g, gi) => {
          const groupWidth = n * (barW + 4) - 4;
          const x0 = pl + gw * gi + gw / 2 - groupWidth / 2;
          return (
            <g key={g.label + gi}>
              {g.values.map((v, si) => {
                const h = Math.max(0, (ch * v) / top);
                const x = x0 + si * (barW + 4);
                const y = pt + ch - h;
                return (
                  <g key={si}>
                    <rect x={x} y={y} width={barW} height={h} rx="3" fill={series[si].color} />
                    {showValues && (
                      <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#111827">
                        {v}
                      </text>
                    )}
                  </g>
                );
              })}
              {gi % labelEvery === 0 && (
                <text x={pl + gw * gi + gw / 2} y={height - 10} textAnchor="middle" fontSize="12" fill="#374151">
                  {g.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const StatusChip = ({ student }) => {
  const key = student.status === "completed" && student.autoSubmitted ? "auto_submitted" : student.status;
  const [bg, fg] =
    (unfinishedLabel(student) === "In progress" && key === "not_finished"
      ? ["#dbeafe", "#1e40af"]
      : STATUS_CHIP[key]) || STATUS_CHIP.not_signed_in;
  const unfinished = key === "not_finished" ? unfinishedLabel(student) : "";
  const text = key === "auto_submitted" ? "Auto-submitted" : unfinished || STATUS_LABEL[student.status] || student.status;
  const title =
    key === "auto_submitted"
      ? AUTO_SUBMIT_TEXT[student.submissionReason] || ""
      : unfinished === "In progress"
        ? "Test started and active in the last 35 minutes - the student may still be taking it"
        : unfinished
          ? "Test started but not submitted, and no activity for over 35 minutes"
          : "";
  return (
    <span
      title={title}
      className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{ background: bg, color: fg }}
    >
      {text}
    </span>
  );
};

/* =========================================================
   THE PANEL
   ========================================================= */

const STUDENT_PAGE = 15;

const AnalyticsPanel = () => {
  const { request } = useApi();

  const [days, setDays] = useState(0);
  const [grade, setGrade] = useState(""); // "" = all classes (mixed)
  const [overview, setOverview] = useState(null);
  const [studentData, setStudentData] = useState(null);
  const [feedback, setFeedback] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [showAllFeedback, setShowAllFeedback] = useState(false);
  const [studentFilter, setStudentFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showAllStudents, setShowAllStudents] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      setError("");
      const qs = `days=${days}&grade=${encodeURIComponent(grade)}`;
      const [o, f, s] = await Promise.all([
        request(`/analytics/overview?${qs}`),
        request(`/analytics/feedback?${qs}`),
        // if the server is not updated yet, the rest of the page still works
        request(`/analytics/students?${qs}`).catch(() => null),
      ]);
      setOverview(o);
      setFeedback(Array.isArray(f) ? f : []);
      setStudentData(s && Array.isArray(s.students) ? s : null);
    } catch (e) {
      setError(e?.message || "Could not load the overview");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, grade]);

  useEffect(() => {
    setStudentFilter("all");
    setShowAllStudents(false);
  }, [grade]);

  const isAll = grade === "";
  const t = overview?.totals;
  const fb = overview?.feedbackBreakdown;
  const cards = useMemo(() => (overview ? cardsFor(overview, studentData, isAll, grade) : null), [overview, studentData, isAll, grade]);

  const ratingMax = Math.max(...[1, 2, 3, 4, 5].map((n) => fb?.rating?.[n] || 0), 1);
  const difficultyMax = Math.max(...Object.keys(DIFFICULTY_LABEL).map((k) => fb?.difficulty?.[k] || 0), 1);
  const proctoringMax = Math.max(...Object.keys(PROCTORING_LABEL).map((k) => fb?.proctoring?.[k] || 0), 1);

  const counts = studentData?.counts;
  // the pie counts every different student once
  const pie = studentData?.people || counts;
  // A student who took two different classes is one student but two tests.
  // When the two numbers differ, the number of tests is printed next to the label.
  const testsNote = (key) =>
    counts && pie && counts[key] !== pie[key] ? `${counts[key]} tests` : "";
  const pieParts = pie
    ? isAll
      ? [
          { label: "Completed the test", value: pie.completed, color: COLOR.done, note: testsNote("completed") },
          { label: "Started, not finished", value: pie.not_finished, color: COLOR.started, note: testsNote("not_finished") },
          { label: "Signed in, did not start", value: pie.signed_in_only, color: COLOR.signed },
          { label: "No sign-in recorded", value: pie.not_signed_in, color: COLOR.never },
        ]
      : [
          { label: "Completed the test", value: pie.completed, color: COLOR.done },
          { label: "Started, not finished", value: pie.not_finished, color: COLOR.started },
        ]
    : null;

  const classBars = (overview?.byGrade || []).map((g) => ({
    label: classLabel(g.grade),
    values: [g.signedIn ?? 0, g.started, g.completed],
  }));
  const dailyBars = (overview?.daily || []).map((d) => ({
    label: d.date.slice(5),
    values: [d.signedIn, d.started, d.completed],
  }));

  const visibleStudents = useMemo(() => {
    const list = studentData?.students || [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      if (studentFilter === "auto_submitted" ? !s.autoSubmitted : studentFilter !== "all" && s.status !== studentFilter) {
        return false;
      }
      if (!q) return true;
      return `${s.name} ${s.email}`.toLowerCase().includes(q);
    });
  }, [studentData, studentFilter, search]);

  const shownStudents = showAllStudents ? visibleStudents : visibleStudents.slice(0, STUDENT_PAGE);

  const downloadExcel = async () => {
    if (!overview) return;
    try {
      setExporting(true);
      setError("");
      const qsFor = (g) => `days=${days}&grade=${encodeURIComponent(g)}`;
      const gradeList = overview.grades || [];

      const [allOverview, allStudents, allFeedback, ...classData] = await Promise.all([
        request(`/analytics/overview?${qsFor("")}`),
        request(`/analytics/students?${qsFor("")}`).catch(() => null),
        request(`/analytics/feedback?${qsFor("")}`),
        ...gradeList.map(async (g) => ({
          grade: g,
          overview: await request(`/analytics/overview?${qsFor(g)}`),
          students: await request(`/analytics/students?${qsFor(g)}`).catch(() => null),
        })),
      ]);

      const wb = buildWorkbook({
        all: { overview: allOverview, students: allStudents },
        classes: classData,
        feedback: Array.isArray(allFeedback) ? allFeedback : [],
      });
      XLSX.writeFile(wb, `TeCH_overview_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) {
      setError(e?.message || "Could not prepare the Excel file");
    } finally {
      setExporting(false);
    }
  };

  const visibleFeedback = showAllFeedback ? feedback : feedback.slice(0, 8);

  const tabClass = (active) =>
    `rounded-full border px-4 py-1.5 text-sm font-medium transition ${
      active ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
    }`;

  const filterTabs = [
    { key: "all", label: "All", count: counts?.all },
    { key: "completed", label: "Completed", count: counts?.completed },
    { key: "auto_submitted", label: "Auto-submitted", count: counts?.auto_submitted },
    { key: "not_finished", label: "Not finished", count: counts?.not_finished },
    ...(isAll
      ? [
          { key: "signed_in_only", label: "Signed in only", count: counts?.signed_in_only },
          { key: "not_signed_in", label: "Not signed in", count: counts?.not_signed_in },
        ]
      : []),
  ];

  return (
    <div className="mt-6 overflow-hidden rounded-2xl bg-white shadow-xl">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Overview and Feedback</h2>
          <p className="mt-1 text-sm text-gray-500">
            Who signed in, who started, who finished the test, and what students said about it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700"
          >
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            onClick={downloadExcel}
            disabled={!overview || exporting}
            className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            <Download size={16} />
            {exporting ? "Preparing..." : "Excel"}
          </button>
        </div>
      </div>

      {/* VIEW: all classes mixed, or one class */}
      <div className="flex flex-wrap gap-2 px-5 pb-4">
        <button onClick={() => setGrade("")} className={tabClass(isAll)}>
          All classes (mixed)
        </button>
        {(overview?.grades || []).map((g) => (
          <button key={g} onClick={() => setGrade(g)} className={tabClass(grade === g)}>
            {classLabel(g)}
          </button>
        ))}
      </div>

      {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}

      {!overview && !error && <p className="px-5 pb-6 text-sm text-gray-400">Loading...</p>}

      {overview && cards && (
        <div className="space-y-8 px-5 pb-6">
          <p className="text-sm text-gray-500">
            {isAll
              ? "Showing every class together."
              : `Showing ${classLabel(grade)} only. Other classes are not included in these numbers.`}
          </p>

          {/* NUMBERS */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard
              label={isAll ? "Registered" : "Students in this class"}
              value={cards.registered ?? "—"}
              hint={isAll ? "accounts created" : "started or finished this test"}
            />
            <StatCard
              label="Signed in"
              value={cards.signedIn ?? "—"}
              hint={cards.signIns === null ? "signed in and chose this class" : `${cards.signIns} sign-ins`}
              color={COLOR.signed}
            />
            <StatCard label="Started test" value={cards.started} hint={`${cards.startCount} attempts`} color="#d97706" />
            <StatCard label="Completed" value={cards.completed} hint={`${cards.completedTests} tests`} color={COLOR.done} />
            <StatCard label="Not finished" value={cards.notFinished} hint="started, no result" />
            <StatCard label="Average score" value={fmtPct(cards.avgScore)} hint="of completed tests" />
            <StatCard label="Average time" value={fmtTime(cards.avgTime)} hint="per test" />
            <StatCard
              label="Average rating"
              value={cards.avgRating === null ? "—" : `${fmtRating(cards.avgRating)} / 5`}
              hint={`${cards.feedbackCount} feedback`}
            />
          </div>
          <p className="-mt-5 text-xs text-gray-400">
            Sign-ins and test starts are counted from the day this feature went live. A student signs in before choosing
            a class, so for one class "Signed in" means: signed in and chose (or started, or finished) that class.
            Completed tests include earlier tests, so "completed" can be higher than "started" for older tests.
          </p>

          {/* PIE + BARS */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-700">
                {isAll ? "Where every student stands" : "Completed and not finished"}
              </h3>
              {pieParts ? (
                <DonutChart parts={pieParts} centerLabel="students" />
              ) : (
                <p className="mt-3 text-sm text-gray-400">
                  The student list is not available yet. Update the server to see this chart.
                </p>
              )}
              {!isAll && (
                <p className="mt-2 text-xs text-gray-400">
                  Students who never started a test have no class, so they appear only under "All classes (mixed)".
                </p>
              )}
            </div>

            <div className="rounded-xl border border-gray-200 p-5">
              <h3 className="mb-1 text-sm font-semibold text-gray-700">
                {isAll ? "Signed in, started and completed, class by class" : "Signed in, started and completed"}
              </h3>
              {classBars.length === 0 ? (
                <p className="mt-3 text-sm text-gray-400">No data yet.</p>
              ) : (
                <GroupedBars
                  groups={classBars}
                  series={[
                    { label: "Signed in", color: COLOR.signed },
                    { label: "Started", color: COLOR.started },
                    { label: "Completed", color: COLOR.done },
                  ]}
                />
              )}
            </div>
          </div>

          {/* DAILY */}
          <div className="rounded-xl border border-gray-200 p-5">
            <h3 className="mb-1 text-sm font-semibold text-gray-700">Day by day ({overview.daily.length} days)</h3>
            <GroupedBars
              groups={dailyBars}
              height={210}
              series={[
                { label: "Signed in", color: COLOR.signed },
                { label: "Started", color: COLOR.started },
                { label: "Completed", color: COLOR.done },
              ]}
            />
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium text-indigo-600">Show the numbers as a table</summary>
              <div className="mt-2 max-h-72 overflow-auto">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <thead className="sticky top-0 bg-white text-xs uppercase text-gray-500">
                    <tr>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Signed in</th>
                      <th className="py-2 pr-3">Started</th>
                      <th className="py-2 pr-3">Completed (students)</th>
                      <th className="py-2 pr-3">Tests finished</th>
                    </tr>
                  </thead>
                  <tbody className="text-gray-700">
                    {[...overview.daily].reverse().map((d) => (
                      <tr key={d.date} className="border-t border-gray-100">
                        <td className="py-2 pr-3">{d.date}</td>
                        <td className="py-2 pr-3">{d.signedIn}</td>
                        <td className="py-2 pr-3">{d.started}</td>
                        <td className="py-2 pr-3">{d.completed}</td>
                        <td className="py-2 pr-3">{d.completedTests ?? d.completed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>

          {/* BY CLASS TABLE */}
          <div className="rounded-xl border border-gray-200 p-5">
            <h3 className="mb-3 text-sm font-semibold text-gray-700">By class</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="text-xs uppercase text-gray-500">
                  <tr>
                    <th className="py-2 pr-3">Class</th>
                    <th className="py-2 pr-3">Signed in</th>
                    <th className="py-2 pr-3">Started</th>
                    <th className="py-2 pr-3">Completed</th>
                    <th className="py-2 pr-3">Avg score</th>
                    <th className="py-2 pr-3">Avg time</th>
                    <th className="py-2 pr-3">Avg rating</th>
                  </tr>
                </thead>
                <tbody className="text-gray-700">
                  {overview.byGrade.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-3 text-gray-400">
                        No data yet.
                      </td>
                    </tr>
                  )}
                  {overview.byGrade.map((g) => (
                    <tr key={g.grade} className="border-t border-gray-100">
                      <td className="py-2 pr-3 font-medium">{g.grade}</td>
                      <td className="py-2 pr-3">{g.signedIn ?? 0}</td>
                      <td className="py-2 pr-3">{g.started}</td>
                      <td className="py-2 pr-3">{g.completed}</td>
                      <td className="py-2 pr-3">{fmtPct(g.avgScore)}</td>
                      <td className="py-2 pr-3">{fmtTime(g.avgTime)}</td>
                      <td className="py-2 pr-3">
                        {g.avgRating === null ? "—" : `${fmtRating(g.avgRating)} (${g.feedbackCount})`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* WHO DID WHAT */}
          <div className="rounded-xl border border-gray-200 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-gray-700">Student activity: who did what</h3>
                <p className="mt-0.5 text-xs text-gray-400">One row per student, most recent first.</p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2">
                <Search size={14} className="text-gray-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or email"
                  className="w-48 bg-transparent text-sm text-gray-700 outline-none"
                />
              </div>
            </div>

            {!studentData ? (
              <p className="mt-3 text-sm text-gray-400">
                The student list is not available yet. Update the server to see it.
              </p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap gap-2">
                  {filterTabs.map((f) => (
                    <button
                      key={f.key}
                      onClick={() => {
                        setStudentFilter(f.key);
                        setShowAllStudents(false);
                      }}
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${
                        studentFilter === f.key
                          ? "border-gray-900 bg-gray-900 text-white"
                          : "border-gray-300 text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      {f.label} {f.count ?? 0}
                    </button>
                  ))}
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs text-gray-500">
                      <tr>
                        <th className="px-3 py-2.5">Student</th>
                        <th className="px-3 py-2.5">Class</th>
                        <th className="px-3 py-2.5">Last active</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Correct</th>
                        <th className="px-3 py-2.5">Accuracy</th>
                        <th className="px-3 py-2.5">Time</th>
                        <th className="px-3 py-2.5">Warnings</th>
                      </tr>
                    </thead>
                    <tbody className="text-gray-700">
                      {shownStudents.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-3 py-4 text-gray-400">
                            No students here.
                          </td>
                        </tr>
                      )}
                      {shownStudents.map((s, rowNo) => (
                        <tr key={`${s.clerkId}-${s.grade}-${rowNo}`} className="border-t border-gray-100">
                          <td className="px-3 py-3">
                            <p className="font-semibold text-gray-800">{s.name || s.email || "Student"}</p>
                            {s.name && s.email ? <p className="text-xs text-gray-400">{s.email}</p> : null}
                          </td>
                          <td className="px-3 py-3">{s.grade || "—"}</td>
                          <td className="px-3 py-3">{fmtShortDate(s.lastActive)}</td>
                          <td className="px-3 py-3">
                            <StatusChip student={s} />
                          </td>
                          <td className="px-3 py-3">{s.correct === null ? "—" : `${s.correct}/${s.totalQuestions}`}</td>
                          <td className="px-3 py-3">
                            {s.accuracy === null || s.accuracy === undefined ? "—" : `${Math.round(s.accuracy)}%`}
                          </td>
                          <td className="px-3 py-3">{s.timeTaken ? fmtTime(s.timeTaken) : "—"}</td>
                          <td className="px-3 py-3">{s.screenViolations ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {visibleStudents.length > STUDENT_PAGE && (
                  <button
                    onClick={() => setShowAllStudents((v) => !v)}
                    className="mt-3 text-sm font-medium text-indigo-600 hover:underline"
                  >
                    {showAllStudents ? "Show fewer" : `Show all ${visibleStudents.length}`}
                  </button>
                )}
              </>
            )}
          </div>

          {/* FEEDBACK SUMMARY */}
          <div className="grid gap-6 sm:grid-cols-3">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-gray-700">Rating</h3>
              <div className="space-y-2">
                {[5, 4, 3, 2, 1].map((n) => (
                  <Bar key={n} label={`${"★".repeat(n)}`} value={fb?.rating?.[n] || 0} max={ratingMax} color="bg-amber-400" />
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-3 text-sm font-semibold text-gray-700">Difficulty</h3>
              <div className="space-y-2">
                {Object.entries(DIFFICULTY_LABEL).map(([k, label]) => (
                  <Bar key={k} label={label} value={fb?.difficulty?.[k] || 0} max={difficultyMax} />
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-3 text-sm font-semibold text-gray-700">Camera and monitoring</h3>
              <div className="space-y-2">
                {Object.entries(PROCTORING_LABEL).map(([k, label]) => (
                  <Bar key={k} label={label} value={fb?.proctoring?.[k] || 0} max={proctoringMax} color="bg-rose-400" />
                ))}
              </div>
            </div>
          </div>

          {/* FEEDBACK LIST */}
          <div>
            <h3 className="mb-3 text-sm font-semibold text-gray-700">Student feedback ({feedback.length})</h3>
            {feedback.length === 0 ? (
              <p className="text-sm text-gray-400">No feedback yet.</p>
            ) : (
              <>
                <ul className="space-y-3">
                  {visibleFeedback.map((f) => (
                    <li key={f._id} className="rounded-xl border border-gray-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-gray-800">
                          {f.studentName || "Student"}{" "}
                          <span className="font-normal text-gray-400">
                            {f.email ? `· ${f.email}` : ""} {f.grade ? `· ${f.grade}` : ""}
                          </span>
                        </p>
                        <p className="text-sm text-amber-500">
                          {"★".repeat(f.rating)}
                          <span className="text-gray-300">{"★".repeat(5 - f.rating)}</span>
                        </p>
                      </div>
                      <p className="mt-1 text-xs text-gray-500">
                        {fmtDate(f.createdAt)}
                        {f.difficulty ? ` · Difficulty: ${DIFFICULTY_LABEL[f.difficulty]}` : ""}
                        {f.proctoring ? ` · Camera: ${PROCTORING_LABEL[f.proctoring]}` : ""}
                      </p>
                      {f.comment ? <p className="mt-2 text-sm text-gray-700">{f.comment}</p> : null}
                    </li>
                  ))}
                </ul>
                {feedback.length > 8 && (
                  <button
                    onClick={() => setShowAllFeedback((v) => !v)}
                    className="mt-3 text-sm font-medium text-indigo-600 hover:underline"
                  >
                    {showAllFeedback ? "Show fewer" : `Show all ${feedback.length}`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AnalyticsPanel;
