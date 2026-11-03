// ==========================================
// Worksheets: questions, answers and marking. THE ANSWERS STAY ON THE SERVER:
// publicWorksheet() strips them before anything is sent to a child.
//
// Source: "Speed Math Session 1 Worksheets" (5 worksheets x 10 questions, 21 marks each).
// Each question has "parts" (one box per answer). A question earns its marks only if
// every part is right. "explain" boxes are optional and are not marked.
// To add worksheets for another class, add one more entry to WORKSHEETS.
// ==========================================
import { endsAt, startsAt } from "./classEngine.js";

const DIGITS = ["Ones", "Tens", "Hundreds", "Thousands", "Ten thousands"];
const num = (label, ...accept) => ({ label, kind: "number", accept });
const place = (accept) => ({ label: "Which digit place changes?", kind: "choice", options: DIGITS, accept: [accept] });
const yn = (label, accept) => ({ label, kind: "choice", options: ["Yes", "No"], accept: [accept] });
const dir = () => ({ label: "Increasing or decreasing?", kind: "choice", options: ["Increasing", "Decreasing"], accept: ["decreasing"] });
const Q = (n, level, text, parts, extra = {}) => ({ n, level, marks: { Easy: 1, Medium: 2, Hard: 3, HOTS: 3 }[level], text, parts, ...extra });
const missing = (n, level, text, ans) => Q(n, level, text, [num("Missing term", ans)]);

export const WORKSHEETS = [
  {
    id: "g34-c4-w1", title: "Worksheet 1", classGroup: "3-4", classNo: 4,
    questions: [
      missing(1, "Easy", "Find the missing term: 215, 225, 235, 245, ___", "255"),
      missing(2, "Easy", "Find the missing term: 790, 780, 770, ___, 750", "760"),
      Q(3, "Easy", "Add 1,000 to 3,426. Which digit moves, and what is the new number?", [place("thousands"), num("New number", "4426")]),
      missing(4, "Medium", "Find the missing term: 2,994, 2,996, 2,998, ___, 3,002", "3000"),
      missing(5, "Medium", "A pattern starts 5, 15, 45, ___. Each number is 3 times the one before. Find the missing term.", "135"),
      Q(6, "Medium", "Is the pattern 90, 84, 78, 72 increasing or decreasing? State the jump and write the next two terms.", [dir(), num("Jump", "-6", "6"), num("Next term", "66"), num("Term after that", "60")]),
      missing(7, "Hard", "Find the next term: 8, 9, 11, 14, 18, ___", "23"),
      missing(8, "Hard", "The jump alternates between two values. Find the next term: 12, 20, 15, 23, 18, ___", "26"),
      Q(9, "Hard", "The pattern has a constant jump. Find both missing terms: 1,500, ___, ___, 900", [num("First missing term", "1300"), num("Second missing term", "1100")]),
      Q(10, "HOTS", "The pattern 9, 14, 19, 24, … goes on forever. Without writing out every term, find the 30th term.", [num("30th term", "154")]),
    ],
  },
  {
    id: "g34-c4-w2", title: "Worksheet 2", classGroup: "3-4", classNo: 4,
    questions: [
      missing(1, "Easy", "Find the missing term: 1,230, 1,240, 1,250, ___, 1,270", "1260"),
      missing(2, "Easy", "Find the missing term: 64, 61, 58, 55, ___", "52"),
      Q(3, "Easy", "What is 100 less than 4,305? Which digit moves?", [num("Answer", "4205"), place("hundreds")]),
      missing(4, "Medium", "Find the missing term: 7,992, 7,996, 8,000, ___, 8,008", "8004"),
      missing(5, "Medium", "Each term is double the one before. Find the missing term: 6, 12, 24, 48, ___", "96"),
      Q(6, "Medium", "The numbers 16, 25, 36, 49 are square numbers. Write the next two square numbers.", [num("Next square number", "64"), num("Square number after that", "81")]),
      missing(7, "Hard", "The jump itself grows. Find the next term: 2, 3, 6, 11, 18, ___", "27"),
      missing(8, "Hard", "This pattern is falling and its jump gets smaller each time. Find the next term: 1,000, 900, 810, 730, ___", "660"),
      Q(9, "Hard", "A pattern has a constant jump of +7 and its 4th term is 30. Find the 1st term and the 10th term.", [num("1st term", "9"), num("10th term", "72")]),
      Q(10, "HOTS", "The pattern 6, 14, 22, 30, … goes on forever. Can 250 ever appear in it? Justify your answer in one or two lines.", [yn("Can 250 appear?", "no")], { explain: true }),
    ],
  },
  {
    id: "g34-c4-w3", title: "Worksheet 3", classGroup: "3-4", classNo: 4,
    questions: [
      missing(1, "Easy", "Find the missing term: 6,000, 6,100, 6,200, ___", "6300"),
      missing(2, "Easy", "Find the missing term: ___, 57, 60, 63, 66", "54"),
      Q(3, "Easy", "Is the pattern 88, 80, 72, 64 increasing or decreasing? What is the jump?", [dir(), num("Jump", "-8", "8")]),
      missing(4, "Medium", "Find the missing term: 5,950, 5,975, 6,000, ___, 6,050", "6025"),
      missing(5, "Medium", "Each term is 3 times the one before. Find the missing term: 4, 12, 36, 108, ___", "324"),
      Q(6, "Medium", "Find both missing terms: 3,200, 3,400, ___, 3,800, ___", [num("First missing term", "3600"), num("Second missing term", "4000")]),
      missing(7, "Hard", "The jump grows by 3 each time. Find the next term: 2, 5, 11, 20, 32, ___", "47"),
      missing(8, "Hard", "The jump alternates between two values. Find the next term: 40, 35, 45, 40, 50, 45, ___", "55"),
      Q(9, "Hard", "The pattern has a constant jump. Find the three missing terms: 27, ___, ___, ___, 63", [num("First missing term", "36"), num("Second missing term", "45"), num("Third missing term", "54")]),
      Q(10, "HOTS", "In the pattern 8, 16, 24, 32, …, which term number is 200? Explain how you know without listing every term.", [num("Term number", "25", "25th")], { explain: true }),
    ],
  },
  {
    id: "g34-c4-w4", title: "Worksheet 4", classGroup: "3-4", classNo: 4,
    questions: [
      missing(1, "Easy", "Find the missing term: 715, 720, 725, 730, ___", "735"),
      missing(2, "Easy", "Find the missing term: 96, 92, 88, ___, 80", "84"),
      Q(3, "Easy", "Start at 3,780 and keep adding 100. Write the next three numbers.", [num("First number", "3880"), num("Second number", "3980"), num("Third number", "4080")]),
      missing(4, "Medium", "Find the missing term: 4,020, 4,010, 4,000, ___, 3,980", "3990"),
      missing(5, "Medium", "Each term is double the one before. Find the missing term: 7, 14, 28, 56, ___", "112"),
      Q(6, "Medium", "Which number does not belong with the others: 4, 9, 16, 20, 25? Explain.", [num("The odd one out", "20")], { explain: true }),
      missing(7, "Hard", "The pattern is falling and the jump grows. Find the next term: 500, 495, 485, 470, ___", "450"),
      Q(8, "Hard", "The pattern has a constant jump. Find the 1st and 3rd terms: ___, 44, ___, 74", [num("1st term", "29"), num("3rd term", "59")]),
      Q(9, "Hard", "A pattern starts at 10 and its jumps alternate +12, −7, +12, −7, … Find the 7th term.", [num("7th term", "25")]),
      Q(10, "HOTS", "A falling pattern starts 150, 143, 136, 129, … Without writing out every term, find the 15th term.", [num("15th term", "52")]),
    ],
  },
  {
    id: "g34-c4-w5", title: "Worksheet 5", classGroup: "3-4", classNo: 4,
    questions: [
      missing(1, "Easy", "Find the missing term: 3,450, 3,455, 3,460, ___", "3465"),
      missing(2, "Easy", "Find the missing term: ___, 410, 405, 400", "415"),
      Q(3, "Easy", "Add 10 to 5,632. Which digit moves, and what is the new number?", [place("tens"), num("New number", "5642")]),
      Q(4, "Medium", "Find both missing terms: 1,950, ___, 2,050, 2,100, ___", [num("First missing term", "2000"), num("Second missing term", "2150")]),
      Q(5, "Medium", "A pattern starts at 9 and multiplies by 10 each time. Write the first four terms.", [num("1st term", "9"), num("2nd term", "90"), num("3rd term", "900"), num("4th term", "9000")]),
      Q(6, "Medium", "Write all the square numbers between 50 and 150, smallest first.", [num("1st", "64"), num("2nd", "81"), num("3rd", "100"), num("4th", "121"), num("5th", "144")]),
      missing(7, "Hard", "The jump grows by 2 each time. Find the next term: 10, 12, 16, 22, 30, ___", "40"),
      Q(8, "Hard", "The jumps alternate +20, −8, +20, −8, … Find the next two terms: 30, 50, 42, 62, 54, ___, ___", [num("Next term", "74"), num("Term after that", "66")]),
      Q(9, "Hard", "Mina starts at 1,000 and adds 250 each time. How many jumps does she need to reach 3,000?", [num("Number of jumps", "8")]),
      Q(10, "HOTS", "The pattern 4, 11, 18, 25, … goes on forever. Does 249 appear in it? If yes, which term is it? Justify your answer.", [yn("Does 249 appear?", "yes"), num("Which term number?", "36", "36th")], { explain: true }),
    ],
  },
];

export const LEVELS = ["Easy", "Medium", "Hard", "HOTS"];
export const worksheetsFor = (group) => WORKSHEETS.filter((w) => w.classGroup === group);
export const findWorksheet = (id) => WORKSHEETS.find((w) => w.id === id) || null;
export const maxMarks = (w) => w.questions.reduce((a, q) => a + q.marks, 0);

// What a child may see: no answers
export const publicWorksheet = (w) => ({
  id: w.id,
  title: w.title,
  classNo: w.classNo,
  maxMarks: maxMarks(w),
  questions: w.questions.map((q) => ({
    n: q.n, level: q.level, marks: q.marks, text: q.text, explain: !!q.explain,
    parts: q.parts.map((p) => ({ label: p.label, kind: p.kind, options: p.options || undefined })),
  })),
});

const norm = (v) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/[,\s]/g, "")
    .replace(/\.0+$/, "");

const partOk = (p, given) => {
  const g = norm(given);
  if (!g) return false;
  return p.accept.some((a) => norm(a) === g);
};

// answers: { "1": ["255"], "3": ["Thousands", "4426"], ... }  (one value per part)
export function gradeWorksheet(w, answers = {}) {
  let score = 0;
  const byLevel = Object.fromEntries(LEVELS.map((l) => [l, { got: 0, max: 0, right: 0, total: 0 }]));
  const perQuestion = w.questions.map((q) => {
    const given = Array.isArray(answers?.[q.n]) ? answers[q.n] : [];
    const ok = q.parts.every((p, i) => partOk(p, given[i]));
    const lv = byLevel[q.level];
    lv.max += q.marks;
    lv.total += 1;
    if (ok) { score += q.marks; lv.got += q.marks; lv.right += 1; }
    return { n: q.n, level: q.level, ok };
  });
  return { score, max: maxMarks(w), byLevel, perQuestion };
}

// Deadline = the start of the next class (class number + 1) of the same group. null if that class is not scheduled yet.
export const deadlineFor = (w, liveClasses) => {
  const next = liveClasses.find((c) => c.classGroup === w.classGroup && c.classNo === w.classNo + 1);
  return next ? startsAt(next) : null;
};
// A worksheet opens when its own class has ended.
export const opensAt = (w, liveClasses) => {
  const own = liveClasses.find((c) => c.classGroup === w.classGroup && c.classNo === w.classNo);
  return own ? endsAt(own) : null;
};

// How many worksheets of each module the student has finished.
// doneIds = Set of worksheet ids the student submitted. Returns Map(moduleNum -> { done, total }).
export const moduleWorksheetCounts = (group, doneIds, curriculum) => {
  const out = new Map();
  const mods = curriculum[group]?.modules || [];
  for (const w of worksheetsFor(group)) {
    const m = mods.find((x) => w.classNo >= x.from && w.classNo <= x.to);
    if (!m) continue;
    const cur = out.get(m.num) || { done: 0, total: 0 };
    cur.total += 1;
    if (doneIds.has(w.id)) cur.done += 1;
    out.set(m.num, cur);
  }
  return out;
};