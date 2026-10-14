import React, { useEffect, useMemo, useState } from "react";
import { Download, Trophy } from "lucide-react";
// xlsx-js-style works exactly like "xlsx" but can also colour the cells.
// Install it once:  cd admin   then   npm install xlsx-js-style
import * as XLSX from "xlsx-js-style";

/* =========================================================
   RANKING IN CATEGORIES (admin only)

   Inside ONE class the students are put in this order:

   1  GREEN   Completed the test, high accuracy, LESS time
   2  ORANGE  Completed the test, high accuracy, MORE time
   3  GREY    Auto-submitted by the proctor, but answers mostly correct
   -  BLUE    Completed the test, but accuracy is below the limit
   4  DARK    Auto-submitted by the proctor and answers mostly wrong

   "High accuracy" = at least the accuracy limit (default 60%).
   "Less time"     = time at or below the class median (or a limit
                     in minutes that the admin types).
   Class median    = middle time of the students who completed the test.
   Inside each category: more correct answers first, then less time.
   ========================================================= */

/* ---------- categories ---------- */

const CATEGORIES = [
  {
    id: "green",
    title: "Category 1: High accuracy and less time",
    meaning: "Completed the test, accuracy is high and the time taken is low. Best match.",
    band: "2E7D32",
    row: "E8F5E9",
    text: "000000",
    bandText: "FFFFFF",
  },
  {
    id: "orange",
    title: "Category 2: High accuracy but more time",
    meaning: "Completed the test, accuracy is high but the time taken is above the limit.",
    band: "E65100",
    row: "FFE9D6",
    text: "000000",
    bandText: "FFFFFF",
  },
  {
    id: "grey",
    title: "Category 3: Answers mostly correct, but auto-submitted",
    meaning:
      "The proctor auto-submitted the test after repeated warnings, but the answers were mostly correct. The reason is shown for each student.",
    band: "7F7F7F",
    row: "E7E6E6",
    text: "000000",
    bandText: "FFFFFF",
  },
  {
    id: "blue",
    title: "Category 4: Completed the test, but accuracy is low",
    meaning: "Completed the test without being auto-submitted, but accuracy is below the limit.",
    band: "1F4E79",
    row: "DDEBF7",
    text: "000000",
    bandText: "FFFFFF",
  },
  {
    id: "dark",
    title: "Category 5: Auto-submitted and answers mostly wrong",
    meaning:
      "The proctor auto-submitted the test after repeated warnings and the accuracy is low. The reason is shown for each student.",
    band: "1A1A1A",
    row: "595959",
    text: "FFFFFF",
    bandText: "FFFFFF",
  },
];

/* ---------- helpers ---------- */

const AUTO_SUBMIT_TEXT = {
  screen_navigation: "Left the test screen (or connected earphones) again after the warnings",
  multiple_people: "More than one person seen again after the warnings",
  forbidden_object: "Phone / book seen again after the warnings",
  screenshot_attempt: "Took a screenshot again after the warnings",
  no_person: "No person in the camera again after the warnings",
};

const isAutoSubmitted = (r) => Object.prototype.hasOwnProperty.call(AUTO_SUBMIT_TEXT, r.submissionReason);

const accuracyOf = (r) => {
  const total = Number(r.totalQuestions) || 0;
  const correct = Number(r.correct) || 0;
  if (total > 0) return (correct / total) * 100;
  const a = Number(r.accuracy);
  return Number.isFinite(a) ? a : 0;
};

const timeOf = (r) => {
  const t = Number(r.timeTaken);
  return Number.isFinite(t) && t > 0 ? t : 0;
};

const fmtTime = (seconds) => {
  const s = Math.round(Number(seconds));
  if (!Number.isFinite(s) || s <= 0) return "—";
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
};

const median = (nums) => {
  if (nums.length === 0) return 0;
  const a = [...nums].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
};

const pct = (n) => `${Math.round(n)}%`;

// If a student took the test more than once, use the latest attempt.
const latestPerStudent = (rows) => {
  const map = new Map();
  rows.forEach((r) => {
    const key = r.userId || r.email || r.studentName || String(r._id);
    const prev = map.get(key);
    const at = new Date(r.createdAt || r.startDate || 0).getTime() || 0;
    const prevAt = prev ? new Date(prev.createdAt || prev.startDate || 0).getTime() || 0 : -1;
    if (!prev || at >= prevAt) map.set(key, r);
  });
  return Array.from(map.values());
};

/* ---------- the categorising (pure function) ---------- */

// opts: { accuracyLimit (0-100), timeLimitSeconds (0 = use the class median) }
const categorise = (rows, opts) => {
  const accuracyLimit = Number(opts.accuracyLimit) || 0;
  const students = latestPerStudent(rows).map((r) => ({
    result: r,
    accuracy: accuracyOf(r),
    time: timeOf(r),
    auto: isAutoSubmitted(r),
  }));

  const completedTimes = students.filter((s) => !s.auto && s.time > 0).map((s) => s.time);
  const classMedian = median(completedTimes);
  const timeLimit = Number(opts.timeLimitSeconds) > 0 ? Number(opts.timeLimitSeconds) : classMedian;
  const limitIsMedian = !(Number(opts.timeLimitSeconds) > 0);
  const limitName = limitIsMedian ? "the class median" : "the time limit";

  const groups = {};
  CATEGORIES.forEach((c) => (groups[c.id] = []));

  students.forEach((s) => {
    const high = s.accuracy >= accuracyLimit;
    const acc = `${pct(s.accuracy)} (${s.result.correct ?? 0}/${s.result.totalQuestions ?? 0})`;
    const reasonText = AUTO_SUBMIT_TEXT[s.result.submissionReason] || "";
    let id;
    let why;

    if (s.auto && high) {
      id = "grey";
      why = `Auto-submitted: ${reasonText}. But accuracy is ${acc}, at or above ${pct(accuracyLimit)}.`;
    } else if (s.auto) {
      id = "dark";
      why = `Auto-submitted: ${reasonText}. Accuracy is ${acc}, below ${pct(accuracyLimit)}.`;
    } else if (!high) {
      id = "blue";
      why = `Completed the test, but accuracy ${acc} is below ${pct(accuracyLimit)}.`;
    } else if (s.time > 0 && s.time <= timeLimit) {
      id = "green";
      why = `Accuracy ${acc} is at or above ${pct(accuracyLimit)}, and time ${fmtTime(s.time)} is at or below ${limitName} (${fmtTime(timeLimit)}).`;
    } else if (s.time > 0) {
      id = "orange";
      why = `Accuracy ${acc} is at or above ${pct(accuracyLimit)}, but time ${fmtTime(s.time)} is above ${limitName} (${fmtTime(timeLimit)}).`;
    } else {
      id = "orange";
      why = `Accuracy ${acc} is at or above ${pct(accuracyLimit)}, but the time taken was not recorded.`;
    }

    groups[id].push({ ...s, why });
  });

  // More correct answers first, then less time
  Object.keys(groups).forEach((id) => {
    groups[id].sort((a, b) => {
      if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
      return (a.time || Infinity) - (b.time || Infinity);
    });
  });

  // One running number across the whole list
  let n = 0;
  CATEGORIES.forEach((c) => {
    groups[c.id] = groups[c.id].map((s) => ({ ...s, position: ++n }));
  });

  return { groups, classMedian, timeLimit, limitIsMedian, accuracyLimit, total: students.length };
};

/* ---------- Excel (coloured) ---------- */

const thin = { style: "thin", color: { rgb: "BFBFBF" } };
const border = { top: thin, bottom: thin, left: thin, right: thin };

const COLUMNS = [
  { head: "No.", wch: 6 },
  { head: "Student Name", wch: 24 },
  { head: "Email", wch: 32 },
  { head: "Mobile", wch: 15 },
  { head: "Correct", wch: 9 },
  { head: "Total Questions", wch: 10 },
  { head: "Accuracy", wch: 10 },
  { head: "Time Taken", wch: 12 },
  { head: "Screen Violations", wch: 11 },
  { head: "Submitted As", wch: 38 },
  { head: "Why in this category", wch: 70 },
];

const submittedAs = (r) =>
  isAutoSubmitted(r)
    ? `Auto-submitted: ${AUTO_SUBMIT_TEXT[r.submissionReason]}`
    : r.submissionReason === "time_up"
    ? "Time over"
    : "Submitted by the student";

const buildClassSheet = (grade, result) => {
  const { groups, classMedian, timeLimit, limitIsMedian, accuracyLimit, total } = result;
  const cols = COLUMNS.length;
  const aoa = [];
  const styles = []; // style per row: { fill, color, bold, size, height, merge }
  const merges = [];

  const addRow = (cells, style = {}) => {
    const padded = [...cells];
    while (padded.length < cols) padded.push("");
    aoa.push(padded);
    styles.push(style);
    if (style.merge) merges.push({ s: { r: aoa.length - 1, c: 0 }, e: { r: aoa.length - 1, c: cols - 1 } });
  };

  addRow([`Ranking: ${grade}`], { fill: "FFFFFF", color: "000000", bold: true, size: 16, height: 26, merge: true, noBorder: true });
  addRow(
    [
      `${total} student${total === 1 ? "" : "s"}.  High accuracy = at least ${pct(accuracyLimit)}.  Less time = at or below ${
        limitIsMedian ? "the class median" : "the time limit"
      } (${fmtTime(timeLimit)}${limitIsMedian ? `, median of students who completed the test` : ""}).  Inside each category: more correct answers first, then less time.`,
    ],
    { fill: "FFFFFF", color: "404040", size: 10, height: 32, merge: true, wrap: true, noBorder: true }
  );
  addRow([""], { merge: true, noBorder: true, height: 8 });

  CATEGORIES.forEach((cat) => {
    const list = groups[cat.id];
    addRow([`${cat.title}   (${list.length} student${list.length === 1 ? "" : "s"})`], {
      fill: cat.band, color: cat.bandText, bold: true, size: 13, height: 24, merge: true,
    });
    addRow([cat.meaning], { fill: cat.row, color: cat.text, size: 10, height: 30, merge: true, wrap: true, italic: true });
    addRow(COLUMNS.map((c) => c.head), { fill: cat.band, color: cat.bandText, bold: true, size: 10, height: 30, wrap: true, header: true });

    if (list.length === 0) {
      addRow(["No students in this category."], { fill: cat.row, color: cat.text, size: 10, merge: true, italic: true });
    } else {
      list.forEach((s) => {
        const r = s.result;
        addRow(
          [
            s.position,
            r.studentName || "—",
            r.email || "—",
            r.phone || "—",
            r.correct ?? 0,
            r.totalQuestions ?? 0,
            `${Math.round(s.accuracy * 10) / 10}%`,
            fmtTime(s.time),
            r.screenViolations ?? 0,
            submittedAs(r),
            s.why,
          ],
          { fill: cat.row, color: cat.text, size: 10, height: 40, wrap: true, dataRow: true }
        );
      });
    }
    addRow([""], { merge: true, noBorder: true, height: 10 });
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  aoa.forEach((row, r) => {
    const st = styles[r];
    for (let c = 0; c < cols; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!ws[addr]) ws[addr] = { t: "s", v: "" };
      if (!st.fill) continue;
      ws[addr].s = {
        fill: { patternType: "solid", fgColor: { rgb: st.fill } },
        font: { name: "Calibri", sz: st.size || 10, bold: !!st.bold, italic: !!st.italic, color: { rgb: st.color || "000000" } },
        alignment: {
          vertical: "center",
          horizontal: st.dataRow && c !== 1 && c !== 2 && c !== 9 && c !== 10 ? "center" : "left",
          wrapText: !!st.wrap || !!st.dataRow,
        },
        ...(st.noBorder ? {} : { border }),
      };
    }
  });

  ws["!merges"] = merges;
  ws["!cols"] = COLUMNS.map((c) => ({ wch: c.wch }));
  ws["!rows"] = styles.map((st) => (st.height ? { hpt: st.height } : {}));
  return ws;
};

const buildLegendSheet = () => {
  const aoa = [
    ["How the ranking works"],
    [""],
    ["Category", "Meaning"],
    ...CATEGORIES.map((c) => [c.title, c.meaning]),
    [""],
    ["High accuracy = at least the accuracy limit chosen for that class (shown at the top of each class sheet)."],
    ["Less time = time taken is at or below the class median (middle time of students who completed that class's test), or the time limit typed for that class."],
    ["Every class has its own sheet, its own limits and its own median, because each class has a different question paper."],
    ["Auto-submitted = the proctor submitted the test after the student ignored the warnings."],
    ["Students are ranked only inside their own class. If a student took the test more than once, the latest attempt is used."],
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 58 }, { wch: 110 }];
  ws["A1"].s = { font: { bold: true, sz: 14 } };
  ["A3", "B3"].forEach((a) => (ws[a].s = { font: { bold: true }, fill: { patternType: "solid", fgColor: { rgb: "D9D9D9" } } }));
  CATEGORIES.forEach((c, i) => {
    const a = `A${4 + i}`;
    ws[a].s = {
      fill: { patternType: "solid", fgColor: { rgb: c.band } },
      font: { bold: true, color: { rgb: c.bandText } },
      alignment: { vertical: "center", wrapText: true },
    };
    const b = `B${4 + i}`;
    ws[b].s = {
      fill: { patternType: "solid", fgColor: { rgb: c.row } },
      font: { color: { rgb: c.text } },
      alignment: { vertical: "center", wrapText: true },
    };
  });
  return ws;
};

const safeSheetName = (name, used) => {
  const clean = String(name).replace(/[\\/?*[\]:]/g, "-").trim();
  let out = `Rank ${clean}`.slice(0, 31);
  let n = 2;
  while (used.has(out.toLowerCase())) {
    const suffix = ` (${n++})`;
    out = `Rank ${clean}`.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(out.toLowerCase());
  return out;
};

const downloadWorkbook = (gradeList, resultsByGrade, optionsFor, fileLabel) => {
  const wb = XLSX.utils.book_new();
  const used = new Set(["how it works"]);
  gradeList.forEach((g) => {
    const result = categorise(resultsByGrade(g), optionsFor(g));
    XLSX.utils.book_append_sheet(wb, buildClassSheet(g, result), safeSheetName(g, used));
  });
  XLSX.utils.book_append_sheet(wb, buildLegendSheet(), "How it works");
  XLSX.writeFile(wb, `RANKING_${fileLabel}_${new Date().toISOString().slice(0, 10)}.xlsx`);
};

/* ---------- component ---------- */

const RankingPanel = ({ results = [] }) => {
  const [grade, setGrade] = useState("");
  // Every class has its own limits (each class has its own question paper).
  // accuracy = high-accuracy limit in %, minutes = "less time" limit (empty = class median)
  const [settings, setSettings] = useState({});
  const settingsOf = (g) => ({ accuracy: 60, minutes: "", ...(settings[g] || {}) });
  const setSetting = (g, key, value) =>
    setSettings((prev) => ({ ...prev, [g]: { ...settingsOf(g), [key]: value } }));
  const optionsFor = (g) => {
    const st = settingsOf(g);
    return {
      accuracyLimit: Math.min(100, Math.max(0, Number(st.accuracy) || 0)),
      timeLimitSeconds: (Number(st.minutes) || 0) * 60,
    };
  };

  const all = Array.isArray(results) ? results : [];

  const grades = useMemo(() => {
    const set = new Set();
    all.forEach((r) => {
      const g = String(r.grade || "").trim();
      if (g) set.add(g);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [all]);

  useEffect(() => {
    if (grades.length > 0 && !grades.includes(grade)) setGrade(grades[0]);
  }, [grades, grade]);

  const rowsFor = (g) => all.filter((r) => String(r.grade || "").trim() === g);
  const current = settingsOf(grade);
  const result = useMemo(
    () => (grade ? categorise(rowsFor(grade), optionsFor(grade)) : null),
    [all, grade, settings]
  );

  return (
    <div className="mt-6 bg-white rounded-2xl shadow-xl overflow-hidden">
      <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-100">
        <div className="flex items-start gap-3">
          <Trophy className="mt-1 text-amber-500" size={22} />
          <div>
            <h2 className="text-xl font-bold text-gray-800">Ranking by Accuracy and Time</h2>
            <p className="text-sm text-gray-500 mt-1">
              Students are listed in 4 colour-coded categories, class by class, with the reason for each.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadWorkbook([grade], rowsFor, optionsFor, grade.replace(/[^a-z0-9-]+/gi, "_"))}
            disabled={!result || result.total === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-gray-300"
          >
            <Download size={16} />
            Download this class
          </button>
          <button
            type="button"
            onClick={() => downloadWorkbook(grades, rowsFor, optionsFor, "ALL_CLASSES")}
            disabled={grades.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-indigo-600 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
          >
            <Download size={16} />
            Download all classes (separate sheets)
          </button>
        </div>
      </div>

      {grades.length === 0 ? (
        <p className="p-5 text-sm text-gray-500">
          No results yet. The ranking appears here after students submit the test.
        </p>
      ) : (
        <div className="p-5 space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Class</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {grades.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGrade(g)}
                  className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
                    g === grade
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-gray-300 text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-400">
              Each class is ranked on its own, with its own limits, because each class has a different question
              paper. Showing only {grade}
              {result ? ` (${result.total} student${result.total === 1 ? "" : "s"})` : ""}.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500">
                High accuracy = at least (%), for {grade}
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={current.accuracy}
                onChange={(e) => setSetting(grade, "accuracy", e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500">
                Less time = up to (minutes), for {grade}
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={current.minutes}
                placeholder={result && result.classMedian ? `Class median: ${fmtTime(result.classMedian)}` : "Class median"}
                onChange={(e) => setSetting(grade, "minutes", e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-gray-400">Leave empty to use the class median.</p>
            </div>
          </div>

          {result &&
            CATEGORIES.map((cat) => {
              const list = result.groups[cat.id];
              return (
                <div key={cat.id} className="overflow-hidden rounded-xl border border-gray-200">
                  <div style={{ backgroundColor: `#${cat.band}`, color: `#${cat.bandText}` }} className="px-4 py-2">
                    <p className="text-sm font-bold">
                      {cat.title} <span className="font-normal">({list.length})</span>
                    </p>
                    <p className="text-xs opacity-90">{cat.meaning}</p>
                  </div>
                  {list.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-gray-400">No students in this category.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-sm" style={{ backgroundColor: `#${cat.row}`, color: `#${cat.text}` }}>
                        <thead className="text-left text-xs uppercase tracking-wide opacity-80">
                          <tr>
                            <th className="px-3 py-2">No.</th>
                            <th className="px-3 py-2">Student</th>
                            <th className="px-3 py-2">Correct</th>
                            <th className="px-3 py-2">Accuracy</th>
                            <th className="px-3 py-2">Time</th>
                            <th className="px-3 py-2">Why in this category</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((s) => (
                            <tr key={s.position} className="border-t border-black/10 align-top">
                              <td className="px-3 py-2 font-bold">{s.position}</td>
                              <td className="px-3 py-2">
                                <div className="font-medium">{s.result.studentName || "—"}</div>
                                <div className="text-xs opacity-70">{s.result.email || ""}</div>
                              </td>
                              <td className="px-3 py-2">
                                {s.result.correct ?? 0} / {s.result.totalQuestions ?? 0}
                              </td>
                              <td className="px-3 py-2">{pct(s.accuracy)}</td>
                              <td className="px-3 py-2">{fmtTime(s.time)}</td>
                              <td className="px-3 py-2 text-xs">{s.why}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}

          <p className="text-xs text-gray-400">
            Inside each category: more correct answers first, then less time. If a student took the test more
            than once, the latest attempt is used. The download is a coloured Excel file with one sheet per
            class.
          </p>
        </div>
      )}
    </div>
  );
};

export default RankingPanel;
