import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApi } from "../../services/api/api.js";
import { TOPICS, TOPIC_SHORT, detectTopic } from "./topicDetect.js";

/* =========================================================
   REPORT CARD (one student, one full page, "Classic" design)

   Where the data comes from:
   - the student's saved result  (answers A/B/C/D, time per question)
   - the quiz for the same class (the answer key)
   Right / wrong is worked out here with the SAME rules the server
   uses when it marks the test (see server/controllers/result).
   ========================================================= */

/* ---------- topics: the test papers are built in topic blocks ---------- */
const TOPIC_COLORS = ["#e5672b", "#2e9e6b", "#3a7bd5", "#e0a21b", "#8e5bd1", "#d6457a", "#2aa7b8"];

const PAPERS = {
  // 67 questions: Class 1-2 paper
  67: [
    ["Number Sense & Place Value", "Number Sense", 1, 17],
    ["Mathematical Operations", "Operations", 18, 41],
    ["Pattern Recognition", "Patterns", 42, 54],
    ["Logical Reasoning", "Logic", 55, 64],
    ["Cognitive Ability", "Cognitive", 65, 67],
  ],
  // 87 questions: Class 3-4 paper
  87: [
    ["Mathematical Operations", "Operations", 1, 31],
    ["Logical Reasoning", "Logic", 32, 44],
    ["Pattern Recognition & Mental Math", "Patterns", 45, 65],
    ["Cognitive Ability", "Cognitive", 66, 72],
    ["Mathematical Excellence (Stretch)", "Stretch", 73, 87],
  ],
  // 85 questions: Class 5-7 paper
  85: [
    ["Mathematical Operations", "Operations", 1, 24],
    ["Logical Reasoning", "Logic", 25, 40],
    ["Pattern Recognition & Mental Math", "Patterns", 41, 68],
    ["Cognitive Ability", "Cognitive", 69, 75],
    ["Mathematical Excellence (Stretch)", "Stretch", 76, 85],
  ],
};

const topicsFor = (total) => {
  const paper = PAPERS[total];
  if (!paper) return [{ n: "All questions", s: "All", from: 1, to: total, col: TOPIC_COLORS[0] }];
  return paper.map(([n, s, from, to], i) => ({ n, s, from, to, col: TOPIC_COLORS[i % TOPIC_COLORS.length] }));
};

/* Topics of THIS test, each with the list of its question positions (idx).
   1) the topic saved with the question (CSV "Section"/"Topic" column, or the admin's choice)
   2) else the question is read (see topicDetect.js)
   3) else the old fixed blocks of the 67 / 87 / 85 question papers
   The order of the questions in the test does not matter. */
const buildTopics = (marks, quiz) => {
  const total = marks.length;
  const qs = Array.isArray(quiz?.questions) ? quiz.questions : [];
  if (total > 0 && qs.length === total) {
    const saved = qs.map((q) => String(q?.section || "").trim());
    let names = null;
    if (saved.every(Boolean) && new Set(saved).size >= 2) names = saved;
    else {
      const auto = qs.map((q, i) => saved[i] || detectTopic(q?.question));
      if (auto.filter(Boolean).length >= total * 0.7 && new Set(auto.filter(Boolean)).size >= 2) names = auto;
    }
    if (names) {
      const map = new Map();
      names.forEach((n, i) => {
        if (!n) return;
        if (!map.has(n)) map.set(n, []);
        map.get(n).push(i);
      });
      const rank = (n) => (TOPICS.indexOf(n) === -1 ? 99 : TOPICS.indexOf(n));
      return Array.from(map.entries())
        .sort((a, b) => rank(a[0]) - rank(b[0]))
        .map(([n, idx], k) => ({ n, s: TOPIC_SHORT[n] || n, col: TOPIC_COLORS[k % TOPIC_COLORS.length], idx }));
    }
  }
  return topicsFor(total).map((t) => ({
    n: t.n,
    s: t.s,
    col: t.col,
    idx: Array.from({ length: Math.max(0, t.to - t.from + 1) }, (_, i) => t.from - 1 + i).filter((i) => i < total),
  }));
};

/* ---------- marking: same rules as the server ---------- */
const OPTION_LETTERS = ["A", "B", "C", "D"];

const isShortAnswerQuestion = (q) =>
  q.type === "short_answer" || ((!q.options || q.options.length === 0) && !!q.answerText);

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
    let i = options.findIndex((o) => String(o).trim().toLowerCase() === wanted);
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

const splitAccepted = (t) => String(t ?? "").split("|").map((x) => x.trim()).filter(Boolean);

const cleanText = (value, keepCommas = false) =>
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

const asNumber = (value) => {
  const s = cleanText(value)
    .replace(/%$/, "")
    .replace(/\s*(km\/h|kmph|km|cm|g|min|mins|minutes|minute|hours|hour|hrs|hr|years|year|cookies|times)\s*$/, "")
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

const asNumberList = (value) => {
  const s = cleanText(value, true);
  if (!/\d/.test(s)) return null;
  if (s.replace(/-?\d+(?:\.\d+)?|\band\b|[\s,;]/g, "") !== "") return null;
  const nums = s.match(/-?\d+(?:\.\d+)?/g);
  return nums && nums.length > 1 ? nums.map(Number) : null;
};

const sameNumber = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

const textMatches = (userValue, correctText) => {
  const user = cleanText(userValue);
  if (!user) return false;
  const userCompact = user.replace(/\s+/g, "");
  const userNumber = asNumber(userValue);
  const userList = asNumberList(userValue);
  return splitAccepted(correctText).some((alt) => {
    if (cleanText(alt).replace(/\s+/g, "") === userCompact) return true;
    const altNumber = asNumber(alt);
    if (altNumber !== null && userNumber !== null && sameNumber(altNumber, userNumber)) return true;
    const altList = asNumberList(alt);
    return !!altList && !!userList && altList.length === userList.length && altList.every((n, i) => sameNumber(n, userList[i]));
  });
};

/* "ok" | "no" | "skip" for every question, in order */
export const markQuestions = (result, quiz) => {
  const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
  const answers = Array.isArray(result?.answers) ? result.answers : [];
  return questions.map((q, i) => {
    const ua = answers[i];
    if (ua === undefined || ua === null || String(ua).trim() === "" || String(ua) === "-1") return "skip";
    if (isShortAnswerQuestion(q)) {
      const correctText = String(q.answerText || "").trim();
      return correctText && textMatches(ua, correctText) ? "ok" : "no";
    }
    const picked = OPTION_LETTERS.indexOf(String(ua).trim().toUpperCase());
    const ci = getCorrectIndex(q);
    return picked >= 0 && ci >= 0 && picked === ci ? "ok" : "no";
  });
};

/* ---------- batch / level (used for the e-mail and the group filter) ----------
   Topic of each question: the "Section" (or "Topic") column of the uploaded CSV, so the
   order of the questions does not matter. Tests without it use the topic blocks above. */
const OPS_WORDS = /operation|addition|subtraction|multiplication|division|arithmetic/i;

const topicTotals = (marks, quiz) =>
  buildTopics(marks, quiz).map((t) => ({ n: t.n, c: t.idx.length, ok: t.idx.filter((i) => marks[i] === "ok").length }));

const LEVELS = {
  explorers: { group: "Explorers", course: "Foundational", batch: "Explorers", meaning: "{first} will start with core numeracy and operations, step by step." },
  builders: { group: "Builders", course: "Foundational", batch: "Builders", meaning: "{first} will start with core numeracy and operations, building a strong base." },
  climbers: { group: "Climbers", course: "Foundational", batch: "Climbers", meaning: "{first} will continue at a steady pace and strengthen core operations." },
  tierA: { group: "Tier A", course: "Basic Speed Math", batch: "Tier A", meaning: "{first} is ready to start directly with speed methods for all operations." },
  tierAplus: { group: "Tier A+", course: "Basic Speed Math", batch: "Tier A+", meaning: "{first} is ready to start directly with speed methods and will be challenged with advanced techniques." },
};
export const GROUP_ORDER = ["Explorers", "Builders", "Climbers", "Tier A", "Tier A+"];
const BUILDERS_OPS_MIN = 60; // 30-50% students go to Builders only if Mathematical Operations is at least this %

export const levelOf = (marks, quiz) => {
  const total = marks.length;
  if (!total) return null;
  const ok = marks.filter((m) => m === "ok").length;
  const pct = Math.round((ok / total) * 100);
  const topics = topicTotals(marks, quiz);
  let key;
  if (pct <= 30) key = "explorers";
  else if (pct <= 50) {
    const ops = topics.filter((t) => OPS_WORDS.test(t.n));
    const opsOk = ops.reduce((a, t) => a + t.ok, 0);
    const opsC = ops.reduce((a, t) => a + t.c, 0);
    // only checked when the test also has other topics (a test that is all operations has nothing extra to check)
    const check = ops.length > 0 && ops.length < topics.length && opsC > 0;
    key = !check || Math.round((opsOk / opsC) * 100) >= BUILDERS_OPS_MIN ? "builders" : "explorers";
  } else if (pct <= 70) key = "climbers";
  else if (pct <= 85) key = "tierA";
  else key = "tierAplus";
  const best = topics
    .filter((t) => t.c >= 2 && t.ok > 0)
    .map((t) => ({ ...t, p: t.ok / t.c }))
    .sort((a, b) => b.p - a.p)
    .slice(0, 2)
    .map((t) => t.n.replace(/^[A-Za-z]\.\s+/, ""));
  return { ...LEVELS[key], pct, ok, total, strengths: topics.filter((t) => t.c >= 2).length >= 4 && best.length ? best.join(", ") : "" };
};

/* ---------- small helpers ---------- */
export const latestPerStudent = (rows) => {
  const map = new Map();
  rows.forEach((r) => {
    // one report card per student per class: the same e-mail can have a 1-2 card and a 3-4 card
    const who = r.userId || r.email || r.studentName || String(r._id);
    const key = `${who}|${String(r.grade || "").trim().toLowerCase()}`;
    const prev = map.get(key);
    const at = new Date(r.createdAt || r.startDate || 0).getTime() || 0;
    const prevAt = prev ? new Date(prev.createdAt || prev.startDate || 0).getTime() || 0 : -1;
    if (!prev || at >= prevAt) map.set(key, r);
  });
  return Array.from(map.values()).sort(
    (a, b) => (new Date(b.createdAt || 0).getTime() || 0) - (new Date(a.createdAt || 0).getTime() || 0)
  );
};

const fmtLong = (s) => {
  const t = Math.round(Number(s));
  if (!Number.isFinite(t) || t <= 0) return "—";
  return `${Math.floor(t / 60)} min ${String(t % 60).padStart(2, "0")} s`;
};

const fmtDate = (d) => {
  const x = new Date(d);
  if (isNaN(x.getTime())) return "—";
  return x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

const statusOf = (r) => {
  const why = r.submissionReason || "manual";
  if (why === "manual") return { text: "Completed ✓", color: "#2e9e6b" };
  if (why === "time_up") return { text: "Time up (auto-submitted)", color: "#b44e1f" };
  return { text: "Auto-submitted", color: "#b44e1f" };
};

/* ---------- the card's own CSS (also used for the print window) ---------- */
const CARD_CSS = `
.rc{--o:#e5672b;--navy:#1f2547;--mu:#6b7089;--line:#e6e8f0;--soft:#f6f7fb;--g:#2e9e6b;--r:#e5484d;
 width:820px;max-width:100%;margin:0 auto;background:#fff;border-radius:6px;box-shadow:0 6px 30px rgba(20,25,60,.15);overflow:hidden;
 font-family:'Quicksand',sans-serif;font-weight:500;color:var(--navy);box-sizing:border-box;text-align:left}
.rc *{box-sizing:border-box}
.rc h1,.rc h3,.rc p{margin:0}
.rc .chip{display:inline-block;border-radius:999px;padding:3px 11px;font-size:12.5px;font-weight:700}
.rc .hd{background:var(--o);color:#fff;padding:22px 34px;display:flex;justify-content:space-between;align-items:center}
.rc .logo{font-size:30px;font-weight:700;letter-spacing:-1px}
.rc .who{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:18px 34px;background:var(--soft);border-bottom:1px solid var(--line)}
.rc .who small{display:block;color:var(--mu);font-size:11.5px;text-transform:uppercase;letter-spacing:.5px}
.rc .who b{font-size:16px;word-break:break-word}
.rc .sc{display:flex;gap:30px;align-items:center;padding:24px 34px 8px}
.rc .sec{padding:22px 34px 6px}
.rc .sec h3{font-size:17px;margin-bottom:3px}
.rc .sec .s{font-size:13px;color:var(--mu);margin-bottom:12px}
.rc .two{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.rc .card2{border-radius:14px;padding:14px 16px}
.rc .bar{height:11px;border-radius:9px;background:#eceef5;overflow:hidden}
.rc .bar i{display:block;height:100%;border-radius:9px}
.rc .trow{display:grid;grid-template-columns:230px 1fr 78px;gap:12px;align-items:center;margin-bottom:11px}
.rc .qg{display:flex;flex-wrap:wrap;gap:4px}
.rc .qb{width:24px;height:24px;border-radius:6px;font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center;color:#fff}
.rc .qb.ok{background:var(--g)}.rc .qb.no{background:var(--r)}.rc .qb.skip{background:#c9ccd9}
.rc .legend{display:flex;gap:16px;flex-wrap:wrap;font-size:12.5px;color:var(--mu);margin-top:8px}
.rc .legend i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.rc .foot{padding:16px 34px 22px;font-size:12px;color:var(--mu);border-top:1px solid var(--line);margin-top:20px;display:flex;justify-content:space-between;gap:10px}
@media(max-width:760px){.rc .who{grid-template-columns:repeat(2,1fr)}.rc .two{grid-template-columns:1fr}.rc .trow{grid-template-columns:1fr 70px}.rc .trow .bar{grid-column:1 / -1;order:3}.rc .sc{flex-direction:column;align-items:flex-start}}
`;

const FONT_LINK = "https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700&display=swap";

/* ---------- charts ---------- */
function ScoreRing({ pct, ok, total, size = 160 }) {
  const r = size / 2 - 12;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eceef5" strokeWidth="14" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e5672b" strokeWidth="14" strokeLinecap="round"
        strokeDasharray={`${(c * pct) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="48%" textAnchor="middle" fontFamily="Quicksand" fontWeight="700" fontSize={size * 0.26} fill="#1f2547">{pct}%</text>
      <text x="50%" y={size * 0.67} textAnchor="middle" fontFamily="Quicksand" fontWeight="600" fontSize={size * 0.09} fill="#6b7089">{ok} of {total}</text>
    </svg>
  );
}

function JourneyChart({ marks, topics }) {
  const W = 752, H = 190, L = 38, B = 26, T = 10, R = 8;
  const total = marks.length;
  if (total < 2) return null;
  let ok = 0;
  const pts = marks.map((m, i) => {
    if (m === "ok") ok += 1;
    return [L + ((W - L - R) * i) / (total - 1), T + (H - T - B) * (1 - ok / (i + 1))];
  });
  const end = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%">
      {topics.map((t, i) => {
        const x1 = L + ((W - L - R) * t.idx[0]) / (total - 1);
        const x2 = L + ((W - L - R) * t.idx[t.idx.length - 1]) / (total - 1);
        return (
          <g key={t.n}>
            <rect x={x1} y={T} width={Math.max(x2 - x1, 2)} height={H - T - B} fill={t.col} opacity={i % 2 ? 0.08 : 0.15} />
            {topics.length > 1 && (
              <text x={(x1 + x2) / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fontFamily="Quicksand" fontWeight="700" fill={t.col}>{t.s}</text>
            )}
          </g>
        );
      })}
      {[0, 50, 100].map((v) => {
        const y = T + (H - T - B) * (1 - v / 100);
        return (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y} y2={y} stroke="#e6e8f0" />
            <text x={L - 6} y={y + 4} textAnchor="end" fontSize="10.5" fill="#6b7089" fontFamily="Quicksand">{v}%</text>
          </g>
        );
      })}
      <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#e5672b" strokeWidth="3" strokeLinejoin="round" />
      <circle cx={end[0]} cy={end[1]} r="5" fill="#e5672b" />
    </svg>
  );
}

/* ---------- the report page itself ---------- */
function ReportPage({ result, quiz, marks, statusText, remarks, editable, onToggleMark }) {
  const total = marks.length || Number(result.totalQuestions) || 0;
  const okCount = marks.filter((m) => m === "ok").length;
  const noCount = marks.filter((m) => m === "no").length;
  const skipCount = marks.filter((m) => m === "skip").length;
  const pct = total > 0 ? Math.round((okCount / total) * 100) : 0;

  const topics = buildTopics(marks, quiz).filter((t) => t.idx.length > 0);
  const stats = topics.map((t) => {
    const c = t.idx.length;
    const ok = t.idx.filter((i) => marks[i] === "ok").length;
    const run = t.idx[t.idx.length - 1] - t.idx[0] + 1 === c; // questions of this topic sit side by side
    return { ...t, c, ok, run, pct: c ? Math.round((ok / c) * 100) : 0 };
  });
  // topics with only one question are not used to name strengths / weak spots
  const rankable = stats.filter((t) => t.c >= 2);
  const sorted = [...rankable].sort((a, b) => b.pct - a.pct);
  const showSW = rankable.length >= 4;
  const chartTopics = stats.every((t) => t.run) ? stats : [];
  const strong = showSW ? sorted.slice(0, 2) : [];
  const weak = showSW ? sorted.slice(-2).reverse() : [];

  const times = Array.isArray(result.questionTimes) ? result.questionTimes : [];
  const sumTimes = times.reduce((a, q) => a + (Number(q?.timeTaken) || 0), 0);
  const totalSec = Number(result.timeTaken) > 0 ? Number(result.timeTaken) : sumTimes;
  const avg = total > 0 && totalSec > 0 ? Math.round(totalSec / total) : 0;

  const first = String(result.studentName || "The student").trim().split(/\s+/)[0];
  const baseStatus = statusOf(result);
  const status = statusText
    ? { text: statusText, color: /^completed/i.test(statusText) ? "#2e9e6b" : "#b44e1f" }
    : baseStatus;
  const when = result.startDate || result.createdAt;

  let summary;
  if (!showSW) {
    summary = `${first} got ${okCount} of ${total} questions right.`;
  } else if (weak[0].pct >= 85) {
    summary = `${first} is doing well in every topic, with a strong base in ${strong[0].n} and ${strong[1].n}.`;
  } else if (strong[0].pct < 40) {
    summary = `${first} is just getting started. Regular practice in ${weak[0].n} and ${weak[1].n} will help the most.`;
  } else {
    summary = (
      <>
        {first} has a strong base in <b>{strong[0].n}</b> and <b>{strong[1].n}</b>. With some practice in <b>{weak[0].n}</b>, the score can go up quickly.
      </>
    );
  }

  return (
    <div className="rc" id="report-card-page">
      <div className="hd">
        <div>
          <div className="logo">bhanzu</div>
          <div style={{ opacity: 0.95, fontWeight: 700 }}>Speed Math · Level Test Report</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 13, opacity: 0.9 }}>Test date</div>
          <b>{fmtDate(when)}</b>
        </div>
      </div>

      <div className="who">
        <div><small>Student</small><b>{result.studentName || "—"}</b></div>
        <div><small>Class group</small><b>{result.grade || quiz?.grade || "—"}</b></div>
        <div><small>Time taken</small><b>{fmtLong(totalSec)}</b></div>
        <div><small>Test status</small><b style={{ color: status.color }}>{status.text}</b></div>
      </div>

      <div className="sc">
        <div><ScoreRing pct={pct} ok={okCount} total={total} /></div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, color: "#6b7089", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>Final score</div>
          <h1 style={{ fontSize: 40, margin: "2px 0 8px" }}>
            {okCount} <span style={{ color: "#6b7089", fontSize: 24 }}>out of {total}</span>
          </h1>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <span className="chip" style={{ background: "#e3f5ec", color: "#1d7a52" }}>{okCount} correct</span>
            <span className="chip" style={{ background: "#fdeaea", color: "#b3262c" }}>{noCount} wrong</span>
            {skipCount > 0 && <span className="chip" style={{ background: "#eceef5", color: "#4a5072" }}>{skipCount} not answered</span>}
            {avg > 0 && <span className="chip" style={{ background: "#fff3d6", color: "#6b4e0b" }}>Avg {avg} s per question</span>}
          </div>
          <p style={{ marginTop: 12, fontSize: 14.5, lineHeight: 1.6, color: "#4a5072" }}>{summary}</p>
        </div>
      </div>

      {remarks && String(remarks).trim() && (
        <div className="sec">
          <h3>Remarks</h3>
          <div
            style={{
              fontSize: 14.5,
              lineHeight: 1.6,
              color: "#4a5072",
              whiteSpace: "pre-wrap",
              background: "#f6f7fb",
              borderRadius: 12,
              padding: "12px 16px",
              marginTop: 6,
            }}
          >
            {String(remarks).trim()}
          </div>
        </div>
      )}

      {topics.length > 1 && (
        <div className="sec">
          <h3>Performance by topic</h3>
          <div className="s">How many questions were correct in each topic.</div>
          {stats.map((t) => (
            <div className="trow" key={t.n}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{t.n}</div>
              <div className="bar"><i style={{ width: `${t.pct}%`, background: t.col }} /></div>
              <div style={{ fontSize: 13, textAlign: "right" }}>
                <b>{t.pct}%</b> <span style={{ color: "#6b7089" }}>{t.ok}/{t.c}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {showSW && (
        <div className="sec">
          <div className="two">
            <div className="card2" style={{ background: "#eaf7f0" }}>
              <h3 style={{ color: "#1d7a52" }}>💪 Strengths</h3>
              <ul style={{ margin: "8px 0 0 18px", padding: 0, fontSize: 14 }}>
                {strong.map((t) => (
                  <li key={t.n} style={{ marginBottom: 6 }}><b>{t.n}</b> — {t.pct}% correct</li>
                ))}
              </ul>
            </div>
            <div className="card2" style={{ background: "#fff1e8" }}>
              <h3 style={{ color: "#b44e1f" }}>🎯 Areas to improve</h3>
              <ul style={{ margin: "8px 0 0 18px", padding: 0, fontSize: 14 }}>
                {weak.map((t) => (
                  <li key={t.n} style={{ marginBottom: 6 }}><b>{t.n}</b> — {t.pct}% correct</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {total > 1 && (
        <div className="sec">
          <h3>Test journey</h3>
          <div className="s">Running accuracy as the test went on. A line that stays high means the student stayed accurate even in harder questions.</div>
          <JourneyChart marks={marks} topics={chartTopics} />
        </div>
      )}

      <div className="sec">
        <h3>Question map</h3>
        <div className="s">Every question, in the order it was asked.</div>
        {stats.map((t) => (
          <div key={t.n} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 5 }}>
              <span style={{ color: t.col }}>●</span> {t.n}{" "}
              <span style={{ color: "#6b7089", fontWeight: 500 }}>
                {t.run ? `(Q${t.idx[0] + 1}–Q${t.idx[t.idx.length - 1] + 1})` : `(${t.c} questions)`}
              </span>
            </div>
            <div className="qg">
              {t.idx.map((qi) => (
                <div
                  key={qi}
                  className={`qb ${marks[qi]}`}
                  onClick={editable ? () => onToggleMark(qi) : undefined}
                  title={editable ? "Click to change: correct, wrong, not answered" : undefined}
                  style={editable ? { cursor: "pointer" } : undefined}
                >
                  {qi + 1}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="legend">
          <span><i style={{ background: "#2e9e6b" }} />Correct</span>
          <span><i style={{ background: "#e5484d" }} />Wrong</span>
          {skipCount > 0 && <span><i style={{ background: "#c9ccd9" }} />Not answered</span>}
        </div>
      </div>

      <div className="foot">
        <span>Bhanzu Speed Math · This report is made from the student's test answers.</span>
        <span>Page 1 of 1</span>
      </div>
    </div>
  );
}

/* ---------- PDF (used for the e-mail) ---------- */
const H2C_URL = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const JSPDF_URL = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

const loadScript = (src) =>
  new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the PDF tool. Check the internet and try again."));
    document.head.appendChild(s);
  });

/* Takes a picture of the report card and puts it on one A4 page (the same
   look as "Download PDF / Print"). Returns the PDF as base64 text. */
const makePdfBase64 = async (box) => {
  const card = (box && box.querySelector("#report-card-page")) || box;
  if (!card) throw new Error("The report card is not on the screen.");
  if (!window.html2canvas) await loadScript(H2C_URL);
  if (!window.jspdf) await loadScript(JSPDF_URL);
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch (e) {
      /* fonts are only for looks */
    }
  }
  const canvas = await window.html2canvas(card, {
    scale: 2,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    windowWidth: 1200,
    onclone: (doc) => {
      const c = doc.getElementById("report-card-page");
      if (c) {
        c.style.boxShadow = "none";
        c.style.borderRadius = "0";
        c.style.margin = "0";
      }
    },
  });
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = 210;
  const pageH = 297;
  let w = pageW;
  let h = (canvas.height * w) / canvas.width;
  if (h > pageH) {
    h = pageH;
    w = (canvas.width * h) / canvas.height;
  }
  pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", (pageW - w) / 2, 0, w, h);
  return pdf.output("datauristring").split(",")[1];
};

const EMAIL_OK = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/* The e-mail wording. The words in { } are filled in for each student:
   {name} {first} {FIRST} {score} {total} {percent} {class}
   {course} {batch} {meaning} {strengths}   (from the level rules, see levelOf above)
   The admin can change this from the "Email to student" panel, so there is
   normally no need to edit it here. This is only the built-in wording. */
const DEFAULT_MAIL_SUBJECT = "{name}'s Speed Math Level Test Result";
const DEFAULT_MAIL_BODY = [
  "Hi,",
  "",
  "Thank you for taking the Bhanzu Speed Math Level Test. {first} gave a great effort, scoring {score} out of {total} ({percent}%).",
  "",
  "{FIRST}'S STARTING POINT",
  "{course} · {batch} batch",
  "{meaning}",
  "",
  "What {first} did well: {strengths}",
  "",
  "{first} has been placed in the {batch} batch. Our team will share the class schedule soon. The full report card is attached.",
  "",
  "Team Bhanzu",
].join("\n");

const fillTemplate = (text, vars) =>
  String(text || "").replace(/\{(name|first|FIRST|score|total|percent|class|course|batch|meaning|strengths|group)\}/g, (m, k) =>
    vars[k] !== undefined ? String(vars[k]) : m
  );

const timeOf = (r) => {
  const t = Number(r?.timeTaken);
  if (t > 0) return Math.round(t);
  const times = Array.isArray(r?.questionTimes) ? r.questionTimes : [];
  return Math.round(times.reduce((a, q) => a + (Number(q?.timeTaken) || 0), 0));
};

const toInputDate = (d) => {
  const x = new Date(d);
  if (isNaN(x.getTime())) return "";
  const m = String(x.getMonth() + 1).padStart(2, "0");
  const day = String(x.getDate()).padStart(2, "0");
  return `${x.getFullYear()}-${m}-${day}`;
};

const FIELD = "w-full rounded-xl border-2 border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#e5672b]";
const LABEL = "mb-1 block text-xs font-bold uppercase tracking-wide text-gray-500";

/* ---------- the tab ---------- */
export default function ReportCard({ results = [], quizzes = [] }) {
  const { request } = useApi();
  const students = useMemo(() => latestPerStudent(Array.isArray(results) ? results : []), [results]);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [pickedId, setPickedId] = useState("");
  const pageRef = useRef(null);

  // admin edits: kept on this page only, one set per report card.
  // They do NOT change the saved test result.
  const [edits, setEdits] = useState({});
  const [editMode, setEditMode] = useState(false);

  // e-mail panel: null = closed
  const [mail, setMail] = useState(null);
  const [mailState, setMailState] = useState({ busy: false, ok: false, msg: "" });

  // the default e-mail wording (built-in, or the one the admin saved), and its editor
  const [tpl, setTpl] = useState({ subject: DEFAULT_MAIL_SUBJECT, body: DEFAULT_MAIL_BODY, saved: false });
  const [tplEdit, setTplEdit] = useState(null);

  useEffect(() => {
    let alive = true;
    request("/admin/email-template")
      .then((d) => {
        if (alive && d && d.body) {
          setTpl({ subject: d.subject || DEFAULT_MAIL_SUBJECT, body: d.body, saved: true });
        }
      })
      .catch(() => {
        /* the built-in wording is used */
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // load the card font once
  useEffect(() => {
    if (typeof document === "undefined" || document.getElementById("rc-font")) return;
    const l = document.createElement("link");
    l.id = "rc-font";
    l.rel = "stylesheet";
    l.href = FONT_LINK;
    document.head.appendChild(l);
  }, []);

  // group of every student (from the saved result and the answer key)
  const levels = useMemo(() => {
    const map = {};
    students.forEach((r) => {
      const g = String(r.grade || "").trim().toLowerCase();
      const qz = (Array.isArray(quizzes) ? quizzes : []).find((q) => String(q.grade || "").trim().toLowerCase() === g);
      const has = !!qz && Array.isArray(qz.questions) && qz.questions.some((q) => q.answerKey || q.answerText);
      map[String(r._id)] = has ? levelOf(markQuestions(r, qz), qz) : null;
    });
    return map;
  }, [students, quizzes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((r) => {
      if (groupFilter && levels[String(r._id)]?.group !== groupFilter) return false;
      return !q || `${r.studentName || ""} ${r.email || ""} ${r.phone || ""}`.toLowerCase().includes(q);
    });
  }, [students, search, groupFilter, levels]);

  const chosen =
    students.find((r) => String(r._id) === pickedId) ||
    filtered[0] ||
    students[0] ||
    null;

  const chosenId = chosen ? String(chosen._id) : "";
  const ed = (chosenId && edits[chosenId]) || {};
  const hasEdits = Object.keys(ed).length > 0;

  // changing the student closes the e-mail panel
  useEffect(() => {
    setMail(null);
    setTplEdit(null);
    setMailState({ busy: false, ok: false, msg: "" });
  }, [chosenId]);

  const setEd = (patch) => setEdits((prev) => ({ ...prev, [chosenId]: { ...(prev[chosenId] || {}), ...patch } }));
  const resetEd = () =>
    setEdits((prev) => {
      const next = { ...prev };
      delete next[chosenId];
      return next;
    });

  // the card shows the saved result plus whatever the admin changed
  const view = useMemo(() => {
    if (!chosen) return null;
    const v = { ...chosen };
    if (ed.studentName !== undefined) v.studentName = ed.studentName;
    if (ed.email !== undefined) v.email = ed.email;
    if (ed.grade !== undefined) v.grade = ed.grade;
    if (ed.date) v.startDate = new Date(`${ed.date}T12:00:00`);
    if (ed.timeSec !== undefined && ed.timeSec !== "") v.timeTaken = Number(ed.timeSec);
    return v;
  }, [chosen, ed]);

  // the answer key is looked up with the ORIGINAL class, so the marks stay right
  const quiz = useMemo(() => {
    if (!chosen) return null;
    const g = String(chosen.grade || "").trim().toLowerCase();
    return (Array.isArray(quizzes) ? quizzes : []).find((q) => String(q.grade || "").trim().toLowerCase() === g) || null;
  }, [chosen, quizzes]);

  const hasKey = !!quiz && Array.isArray(quiz.questions) && quiz.questions.some((q) => q.answerKey || q.answerText);
  const computedMarks = useMemo(() => (chosen && quiz && hasKey ? markQuestions(chosen, quiz) : []), [chosen, quiz, hasKey]);
  const marks = ed.marks || computedMarks;

  const computedOk = computedMarks.filter((m) => m === "ok").length;
  const mismatch = chosen && !ed.marks && computedMarks.length > 0 && Number(chosen.correct) !== computedOk;

  const toggleMark = (i) => {
    const base = ed.marks || computedMarks;
    const next = [...base];
    next[i] = next[i] === "ok" ? "no" : next[i] === "no" ? "skip" : "ok";
    setEd({ marks: next });
  };

  const printCard = () => {
    const el = pageRef.current;
    if (!el) return;
    const w = window.open("", "_blank");
    if (!w) {
      alert("Please allow pop-ups for this site, then click again.");
      return;
    }
    const name = String(view?.studentName || "student").replace(/[^\w\- ]+/g, "").trim();
    w.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>Report Card - ${name}</title>` +
        `<link href="${FONT_LINK}" rel="stylesheet">` +
        `<style>@page{size:A4;margin:0}html,body{margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}` +
        `${CARD_CSS}.rc{box-shadow:none;border-radius:0;width:820px;margin:0}</style></head><body>` +
        `${el.outerHTML}</body></html>`
    );
    w.document.close();
    const go = () => {
      const page = w.document.getElementById("report-card-page");
      const k = Math.min(1, 793 / 820, 1122 / Math.max(1, page.offsetHeight));
      w.document.body.style.zoom = String(k);
      w.focus();
      w.print();
    };
    const fonts = w.document.fonts;
    if (fonts && fonts.ready) {
      Promise.race([fonts.ready, new Promise((r) => setTimeout(r, 1500))]).then(() => setTimeout(go, 200));
    } else {
      setTimeout(go, 800);
    }
  };

  /* ----- e-mail ----- */
  const openMail = () => {
    if (!view) return;
    const okCount = marks.filter((m) => m === "ok").length;
    const total = marks.length;
    const pct = total > 0 ? Math.round((okCount / total) * 100) : 0;
    const first = String(view.studentName || "").trim().split(/\s+/)[0] || "Student";
    const lv = levelOf(marks, quiz);
    const vars = {
      name: String(view.studentName || first).trim(),
      first,
      FIRST: first.toUpperCase(),
      course: lv ? lv.course : "",
      batch: lv ? lv.batch : "",
      group: lv ? lv.group : "",
      meaning: lv ? lv.meaning.replace("{first}", first) : "",
      strengths: lv && lv.strengths ? lv.strengths : "a strong effort across the whole test",
      score: okCount,
      total,
      percent: pct,
      class: view.grade || "-",
    };
    setMailState({ busy: false, ok: false, msg: "" });
    setMail({
      to: String(view.email || "").trim(),
      subject: fillTemplate(tpl.subject, vars),
      body: fillTemplate(tpl.body, vars),
    });
  };

  /* ----- the default wording ----- */
  const openTplEdit = () => setTplEdit({ subject: tpl.subject, body: tpl.body, busy: false, ok: false, msg: "" });

  const saveTpl = async (reset) => {
    if (!tplEdit || tplEdit.busy) return;
    if (!reset && (!tplEdit.subject.trim() || tplEdit.body.trim().length < 10)) {
      setTplEdit({ ...tplEdit, ok: false, msg: "Please write a subject and a message." });
      return;
    }
    try {
      setTplEdit({ ...tplEdit, busy: true, ok: false, msg: "Saving..." });
      if (reset) {
        await request("/admin/email-template", "PUT", { reset: true });
        setTpl({ subject: DEFAULT_MAIL_SUBJECT, body: DEFAULT_MAIL_BODY, saved: false });
        setTplEdit({ subject: DEFAULT_MAIL_SUBJECT, body: DEFAULT_MAIL_BODY, busy: false, ok: true, msg: "Back to the built-in message." });
      } else {
        await request("/admin/email-template", "PUT", { subject: tplEdit.subject, body: tplEdit.body });
        setTpl({ subject: tplEdit.subject, body: tplEdit.body, saved: true });
        setTplEdit({ ...tplEdit, busy: false, ok: true, msg: "Saved. It will be used from the next e-mail." });
      }
    } catch (e) {
      setTplEdit({ ...tplEdit, busy: false, ok: false, msg: e?.message || "Could not save." });
    }
  };

  const sendMail = async () => {
    if (!mail || mailState.busy) return;
    const to = mail.to.trim();
    if (!EMAIL_OK.test(to)) {
      setMailState({ busy: false, ok: false, msg: "Please enter one valid e-mail address." });
      return;
    }
    try {
      setMailState({ busy: true, ok: false, msg: "Making the PDF..." });
      const pdfBase64 = await makePdfBase64(pageRef.current);
      setMailState({ busy: true, ok: false, msg: "Sending the e-mail..." });
      const safeName = String(view?.studentName || "student").replace(/[^\w\- ]+/g, "").trim() || "student";
      await request("/admin/email-report-card", "POST", {
        to,
        subject: mail.subject,
        message: mail.body,
        fileName: `Report Card - ${safeName}.pdf`,
        pdfBase64,
      });
      setMailState({ busy: false, ok: true, msg: `Sent to ${to}` });
    } catch (e) {
      setMailState({ busy: false, ok: false, msg: e?.message || "Could not send the e-mail." });
    }
  };

  if (students.length === 0) {
    return (
      <div className="mt-6 rounded-2xl bg-white p-10 text-center shadow-xl">
        <div className="text-5xl">{"\u{1F393}"}</div>
        <h2 className="mt-3 text-xl font-bold text-gray-800">Report Cards</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">
          No student has taken the test yet. When a result comes in, the report card will show up here.
        </p>
      </div>
    );
  }

  const canAct = !!chosen && marks.length > 0;
  const secNow = view ? timeOf(view) : 0;
  const statusDefault = chosen ? statusOf(chosen).text : "";

  return (
    <div className="mt-6">
      <style>{CARD_CSS}</style>

      {/* PICKER */}
      <div className="mb-5 rounded-2xl bg-white p-4 shadow-xl">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-gray-500">Search student</label>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, email or phone"
              className="w-full rounded-xl border-2 border-gray-200 px-3 py-2 text-sm outline-none focus:border-[#e5672b]"
            />
          </div>
          <div className="min-w-[150px]">
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-gray-500">Group</label>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="w-full rounded-xl border-2 border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#e5672b]"
            >
              <option value="">All groups</option>
              {GROUP_ORDER.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div className="min-w-[260px] flex-[2]">
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-gray-500">
              Student ({filtered.length})
            </label>
            <select
              value={chosen ? String(chosen._id) : ""}
              onChange={(e) => setPickedId(e.target.value)}
              className="w-full rounded-xl border-2 border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#e5672b]"
            >
              {filtered.length === 0 && <option value="">No student found</option>}
              {filtered.map((r) => (
                <option key={String(r._id)} value={String(r._id)}>
                  {r.studentName} · {r.grade} · {levels[String(r._id)] ? `${levels[String(r._id)].pct}% · ${levels[String(r._id)].group}` : `${Number(r.accuracy) || 0}%`}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={printCard}
            disabled={!canAct}
            className="rounded-xl bg-[#e5672b] px-4 py-2 text-sm font-bold text-white shadow disabled:cursor-not-allowed disabled:opacity-40"
          >
            Download PDF / Print
          </button>
          <button
            type="button"
            onClick={openMail}
            disabled={!canAct}
            className="rounded-xl bg-[#1f2547] px-4 py-2 text-sm font-bold text-white shadow disabled:cursor-not-allowed disabled:opacity-40"
          >
            Email to student
          </button>
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            disabled={!canAct}
            className={`rounded-xl border-2 px-4 py-2 text-sm font-bold shadow disabled:cursor-not-allowed disabled:opacity-40 ${
              editMode ? "border-[#e5672b] bg-orange-50 text-[#e5672b]" : "border-gray-300 bg-white text-gray-700"
            }`}
          >
            {editMode ? "Done editing" : "Edit report card"}
          </button>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          If a student took the same class test more than once, the latest attempt of that class is shown. A student who took more than one class gets one card for each class. In the print window, choose "Save as PDF".
        </p>
      </div>

      {/* EDIT PANEL (admin only: this whole tab is behind the admin sign-in) */}
      {editMode && chosen && (
        <div className="mb-5 rounded-2xl border-2 border-orange-200 bg-white p-4 shadow-xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-gray-800">Edit this report card</h3>
            <button
              type="button"
              onClick={resetEd}
              disabled={!hasEdits}
              className="rounded-lg border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 disabled:opacity-40"
            >
              Reset to original
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className={LABEL}>Student name</label>
              <input className={FIELD} value={view.studentName || ""} onChange={(e) => setEd({ studentName: e.target.value })} />
            </div>
            <div>
              <label className={LABEL}>Student e-mail (used for "Email to student")</label>
              <input className={FIELD} value={view.email || ""} onChange={(e) => setEd({ email: e.target.value })} />
            </div>
            <div>
              <label className={LABEL}>Class group</label>
              <input className={FIELD} value={view.grade || ""} onChange={(e) => setEd({ grade: e.target.value })} />
            </div>
            <div>
              <label className={LABEL}>Test date</label>
              <input
                type="date"
                className={FIELD}
                value={ed.date ?? toInputDate(chosen.startDate || chosen.createdAt)}
                onChange={(e) => setEd({ date: e.target.value })}
              />
            </div>
            <div>
              <label className={LABEL}>Time taken</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  className={FIELD}
                  value={Math.floor(secNow / 60)}
                  onChange={(e) => setEd({ timeSec: Math.max(0, Number(e.target.value) || 0) * 60 + (secNow % 60) })}
                />
                <span className="text-sm text-gray-500">min</span>
                <input
                  type="number"
                  min="0"
                  max="59"
                  className={FIELD}
                  value={secNow % 60}
                  onChange={(e) =>
                    setEd({ timeSec: Math.floor(secNow / 60) * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0)) })
                  }
                />
                <span className="text-sm text-gray-500">sec</span>
              </div>
            </div>
            <div>
              <label className={LABEL}>Test status</label>
              <input
                className={FIELD}
                value={ed.statusText ?? statusDefault}
                onChange={(e) => setEd({ statusText: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className={LABEL}>Remarks (shown on the card)</label>
              <textarea
                rows={3}
                className={FIELD}
                placeholder="For example: Great start! Practise a little every day."
                value={ed.remarks ?? ""}
                onChange={(e) => setEd({ remarks: e.target.value })}
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-gray-500">
            <b>Scores:</b> click any question box in the "Question map" on the card to change it (correct → wrong → not
            answered). The score, topic bars and graph change with it. These edits are only on this card. They do not
            change the saved test result, and they are cleared when you refresh the page.
          </p>
        </div>
      )}

      {/* E-MAIL PANEL */}
      {mail && (
        <div className="mb-5 rounded-2xl border-2 border-indigo-200 bg-white p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-gray-800">E-mail this report card as a PDF</h3>
            <button
              type="button"
              onClick={() => {
                setMail(null);
                setTplEdit(null);
              }}
              disabled={mailState.busy}
              className="rounded-lg border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 disabled:opacity-40"
            >
              Close
            </button>
          </div>
          <div className="grid gap-3">
            <div>
              <label className={LABEL}>To</label>
              <input className={FIELD} value={mail.to} onChange={(e) => setMail({ ...mail, to: e.target.value })} />
            </div>
            <div>
              <label className={LABEL}>Subject</label>
              <input className={FIELD} value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} />
            </div>
            <div>
              <label className={LABEL}>Message (the PDF is attached automatically)</label>
              <textarea
                rows={11}
                className={FIELD}
                value={mail.body}
                onChange={(e) => setMail({ ...mail, body: e.target.value })}
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={sendMail}
              disabled={mailState.busy}
              className="rounded-xl bg-[#1f2547] px-5 py-2 text-sm font-bold text-white shadow disabled:cursor-not-allowed disabled:opacity-50"
            >
              {mailState.busy ? "Please wait..." : "Send e-mail"}
            </button>
            {mailState.msg && (
              <span
                className={`text-sm font-semibold ${
                  mailState.ok ? "text-green-700" : mailState.busy ? "text-gray-600" : "text-red-600"
                }`}
              >
                {mailState.ok ? "✓ " : ""}
                {mailState.msg}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-gray-500">
            The PDF shows the card exactly as it is on the screen now, including any edits you made. To test, put your
            own e-mail in "To" first.
          </p>
          <button
            type="button"
            onClick={openTplEdit}
            disabled={mailState.busy}
            className="mt-2 text-xs font-bold text-indigo-700 underline disabled:opacity-40"
          >
            Change the default message for every student
          </button>
        </div>
      )}

      {/* DEFAULT MESSAGE EDITOR */}
      {mail && tplEdit && (
        <div className="mb-5 rounded-2xl border-2 border-green-200 bg-white p-4 shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-gray-800">
              Default e-mail message {tpl.saved ? "(your saved wording)" : "(built-in wording)"}
            </h3>
            <button
              type="button"
              onClick={() => setTplEdit(null)}
              disabled={tplEdit.busy}
              className="rounded-lg border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 disabled:opacity-40"
            >
              Close
            </button>
          </div>
          <p className="mb-3 text-xs text-gray-500">
            Write the message once. These words are filled in for each student:{" "}
            <b>{"{name}"}</b> full name, <b>{"{first}"}</b> first name, <b>{"{score}"}</b> correct answers,{" "}
            <b>{"{total}"}</b> questions, <b>{"{percent}"}</b> percentage, <b>{"{class}"}</b> class group. The
            e-mail box above is not changed. The new wording is used from the next e-mail you open.
          </p>
          <div className="grid gap-3">
            <div>
              <label className={LABEL}>Subject</label>
              <input
                className={FIELD}
                value={tplEdit.subject}
                onChange={(e) => setTplEdit({ ...tplEdit, subject: e.target.value })}
              />
            </div>
            <div>
              <label className={LABEL}>Message</label>
              <textarea
                rows={11}
                className={FIELD}
                value={tplEdit.body}
                onChange={(e) => setTplEdit({ ...tplEdit, body: e.target.value })}
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => saveTpl(false)}
              disabled={tplEdit.busy}
              className="rounded-xl bg-green-700 px-5 py-2 text-sm font-bold text-white shadow disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save as default
            </button>
            <button
              type="button"
              onClick={() => saveTpl(true)}
              disabled={tplEdit.busy || !tpl.saved}
              className="rounded-xl border-2 border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Go back to the built-in message
            </button>
            {tplEdit.msg && (
              <span className={`text-sm font-semibold ${tplEdit.ok ? "text-green-700" : tplEdit.busy ? "text-gray-600" : "text-red-600"}`}>
                {tplEdit.ok ? "✓ " : ""}
                {tplEdit.msg}
              </span>
            )}
          </div>
        </div>
      )}

      {!chosen ? null : !quiz ? (
        <div className="rounded-2xl bg-white p-8 text-center shadow-xl text-sm text-gray-600">
          No test was found for <b>{chosen.grade}</b>, so the question-wise report cannot be made.
        </div>
      ) : !hasKey ? (
        <div className="rounded-2xl bg-white p-8 text-center shadow-xl text-sm text-gray-600">
          The answer key is not available for <b>{chosen.grade}</b>, so right and wrong questions cannot be shown.
        </div>
      ) : (
        <>
          {mismatch && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              The test for this class may have been changed after this student took it. The saved score was{" "}
              <b>{chosen.correct}</b> correct, but the current answer key gives <b>{computedOk}</b>. The report below
              uses the current answer key.
            </div>
          )}
          <div ref={pageRef}>
            <ReportPage
              result={view}
              quiz={quiz}
              marks={marks}
              statusText={ed.statusText ? ed.statusText : undefined}
              remarks={ed.remarks}
              editable={editMode}
              onToggleMark={toggleMark}
            />
          </div>
        </>
      )}
    </div>
  );
}