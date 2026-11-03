// ==========================================
// Marks of a finished test, question by question, for the "My activity" page.
// The rules are an exact copy of the ones in controllers/result.js
// (that file marks the test when the student submits).
// ==========================================


const OPTION_LETTERS = ["A", "B", "C", "D"];

const isShortAnswerQuestion = (q) =>
    q.type === "short_answer" ||
    ((!q.options || q.options.length === 0) && !!q.answerText);

// Index (0-3) of the correct option, or -1 if it cannot be found
const getCorrectIndex = (q) => {
    const options = Array.isArray(q.options) ? q.options : [];
    const rawKey = String(q.answerKey ?? "").trim();
    const rawText = String(q.answerText ?? "").trim();

    const letter = rawKey.toUpperCase();
    if (OPTION_LETTERS.includes(letter)) return OPTION_LETTERS.indexOf(letter);

    if (/^\d+$/.test(rawKey)) {
        const n = Number(rawKey);
        if (n >= 0 && n < options.length) return n;
        if (n >= 1 && n <= options.length) return n - 1;
    }

    if (rawText) {
        const wanted = rawText.toLowerCase();
        let i = options.findIndex(
            (o) => String(o).trim().toLowerCase() === wanted
        );
        if (i === -1) {
            i = options.findIndex((o) => {
                const t = String(o).trim().toLowerCase();
                return t && (t.includes(wanted) || wanted.includes(t));
            });
        }
        return i;
    }

    return -1;
};

// ==========================================
// SHORT ANSWER CHECKING
// The correct answer in the quiz can list several accepted answers,
// separated by |   (for example:  7 1/2 | 7.5 | 15/2 ).
// Capital letters, spaces, commas in big numbers (1,750), the minus sign
// and numbers written as a fraction / mixed number / decimal are all treated
// as the same answer. (The test screen uses the same rules.)
// ==========================================
const splitAcceptedAnswers = (text) =>
  String(text ?? "")
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);

const cleanAnswerText = (value, keepCommas = false) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/₹/g, "")
    .replace(/\brs\.?/g, "")
    .replace(/×/g, "x")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/(\d),(?=\d{3}(?!\d))/g, (m, d) => (keepCommas ? m : d))
    .replace(/\s+/g, " ")
    .trim();

const answerAsNumber = (value) => {
  const s = cleanAnswerText(value)
    .replace(/%$/, "")
    .replace(
      /\s*(km\/h|kmph|km|cm|g|min|mins|minutes|minute|hours|hour|hrs|hr|years|year|cookies|times)\s*$/,
      "",
    )
    .trim();
  let m = s.match(/^(-?)(\d+)\s+(\d+)\/(\d+)$/);
  if (m) {
    const d = Number(m[4]);
    if (!d) return null;
    return (m[1] ? -1 : 1) * (Number(m[2]) + Number(m[3]) / d);
  }
  m = s.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (m) {
    const d = Number(m[2]);
    if (!d) return null;
    return Number(m[1]) / d;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
  return null;
};

// "12, 18, 3"  /  "12 18 3"  /  "12 and 18 and 3"  ->  [12, 18, 3]
const answerAsNumberList = (value) => {
  // commas are kept here: "162,486" is the list 162 and 486
  const s = cleanAnswerText(value, true);
  if (!/\d/.test(s)) return null;
  if (s.replace(/-?\d+(?:\.\d+)?|\band\b|[\s,;]/g, "") !== "") return null;
  const nums = s.match(/-?\d+(?:\.\d+)?/g);
  return nums && nums.length > 1 ? nums.map(Number) : null;
};

const sameNumber = (a, b) =>
  Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

const answersMatch = (userValue, correctText) => {
  const user = cleanAnswerText(userValue);
  if (!user) return false;
  const userCompact = user.replace(/\s+/g, "");
  const userNumber = answerAsNumber(userValue);
  const userList = answerAsNumberList(userValue);

  return splitAcceptedAnswers(correctText).some((alt) => {
    if (cleanAnswerText(alt).replace(/\s+/g, "") === userCompact) return true;

    const altNumber = answerAsNumber(alt);
    if (altNumber !== null && userNumber !== null && sameNumber(altNumber, userNumber)) {
      return true;
    }

    const altList = answerAsNumberList(alt);
    return (
      !!altList &&
      !!userList &&
      altList.length === userList.length &&
      altList.every((n, i) => sameNumber(n, userList[i]))
    );
  });
};

// Right / wrong / skipped for each question. storedAnswers = Result.answers
// ("A".."D" for multiple choice, the typed text for short answers, "" = skipped)
export const markEachQuestion = (quiz, storedAnswers) => {
  const questions = quiz?.questions || [];
  const answers = Array.isArray(storedAnswers) ? storedAnswers : [];

  return questions.map((q, i) => {
    const ua = answers[i];
    if (isUnanswered(ua)) return "skip";

    if (isShortAnswerQuestion(q)) {
      const correctText = String(q.answerText || "").trim();
      return correctText && answersMatch(ua, correctText) ? "ok" : "no";
    }

    const picked = OPTION_LETTERS.indexOf(String(ua).trim().toUpperCase());
    const correctIndex = getCorrectIndex(q);
    return picked >= 0 && picked === correctIndex ? "ok" : "no";
  });
};

const isUnanswered = (a) =>
  a === undefined ||
  a === null ||
  a === -1 ||
  a === "-1" ||
  (typeof a === "string" && a.trim() === "");

// The test papers are built in topic blocks (same blocks as the admin report card).
const PAPERS = {
  67: [
    ["Number Sense & Place Value", 1, 17],
    ["Mathematical Operations", 18, 41],
    ["Pattern Recognition", 42, 54],
    ["Logical Reasoning", 55, 64],
    ["Cognitive Ability", 65, 67],
  ],
  87: [
    ["Mathematical Operations", 1, 31],
    ["Logical Reasoning", 32, 44],
    ["Pattern Recognition & Mental Math", 45, 65],
    ["Cognitive Ability", 66, 72],
    ["Mathematical Excellence (Stretch)", 73, 87],
  ],
  85: [
    ["Mathematical Operations", 1, 24],
    ["Logical Reasoning", 25, 40],
    ["Pattern Recognition & Mental Math", 41, 68],
    ["Cognitive Ability", 69, 75],
    ["Mathematical Excellence (Stretch)", 76, 85],
  ],
};

// [{ name, ok, count, percent }]  - or null when the paper has no known topic blocks
export const topicScores = (marks) => {
  const paper = PAPERS[marks.length];
  if (!paper) return null;
  return paper.map(([name, from, to]) => {
    const slice = marks.slice(from - 1, to);
    const ok = slice.filter((m) => m === "ok").length;
    return { name, ok, count: slice.length, percent: slice.length ? Math.round((ok / slice.length) * 100) : 0 };
  });
};
