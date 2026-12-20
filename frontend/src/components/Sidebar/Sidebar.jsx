import React, { useEffect, useState, useRef } from "react";
import {
  BookOpen,
  Code,
  Database,
  Coffee,
  Cpu,
  Globe,
  Layout,
  ChevronRight,
  ChevronDown,
  CheckCircle,
  XCircle,
  Award,
  Terminal,
  Star,
  Trophy,
  Sparkles,
  Zap,
  Target,
  Menu,
  X,
  RotateCcw,
  ArrowLeft,
  ArrowRight,
  Clock,
  AlertCircle,
  Eye,
  BarChart3,
  HelpCircle,
  PlayCircle,
  Brain,
  FileText,
  Flag,
  VideoOff,
} from "lucide-react";
import { useApi } from "../../services/api/api.js";
import DetailsScreen from "../DetailsScreen/DetailsScreen";
import InstructionsScreen from "../InstructionsScreen/InstructionsScreen";
import WelcomeHero from "../WelcomeHero/WelcomeHero";
import PostLoginLoader from "../WelcomeHero/PostLoginLoader";
import SelfieCheck from "./SelfieCheck.jsx";
import { dedupeBoxes,
  createTracker,
  updateTracker,
  countLiveExtras,
  mouthOpening,
  lipsAreMoving,
  voiceShare,
} from "./liveTracker";
import { useUser, useClerk, useAuth } from "@clerk/react";
import {
  sidebarStyles,
  cssStyles,
  colorSchemes,
  getTimeColor,
  getQuestionStatusColor,
  getOptionButtonStyle,
} from "../../assets/dummyStyles";

// Server address (used for the proctoring photo upload). Falls back to local server.
const API_ORIGIN = import.meta.env.VITE_API_URL || "http://localhost:8080";

// Mapping of technology to icons (using lucide-react icons as placeholders; replace with actual tech icons as needed)
const techIconMap = {
  html: Code,
  css: Layout,
  javascript: Zap,
  react: Cpu,
  node: Terminal,
  mongodb: Database,
  java: Coffee,
  python: Globe,
};
// For , Basic , Intermediate , Advance icon
const levelIconMap = {
  basic: Target,
  intermediate: Zap,
  advanced: Trophy,
};
// color
const levelColorMap = {
  basic: "bg-gradient-to-r from-green-50 to-emerald-50 border-green-200",
  intermediate: "bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200",
  advanced: "bg-gradient-to-r from-amber-50 to-orange-50 border-amber-200",
};
// ------------------------------------------------------------------
// FULL SCREEN HELPERS (work in Chrome, Edge, Firefox, Safari / iPad)
// iPhone Safari does not support full screen for web pages; there the
// test continues without the full screen rule.
// ------------------------------------------------------------------
// ONE RULE FOR EVERY PROCTOR CHECK: the student gets 3 warnings and the 4th
// time the test is submitted automatically. Change this one number to change
// the rule for all checks below.
const WARNINGS_BEFORE_AUTO_SUBMIT = 3;
// Leaving the test screen (tab switch, window switch, leaving full screen,
// connecting earphones): warnings 1-3 warn, the 4th violation ends the test.
const MAX_SCREEN_VIOLATIONS = WARNINGS_BEFORE_AUTO_SUBMIT + 1;
// Multiple people in front of the camera: this many warnings, then auto-submit.
const MAX_MULTIPLE_PEOPLE_WARNINGS = WARNINGS_BEFORE_AUTO_SUBMIT;
// Another voice heard while the student's own lips are not moving.
const MAX_VOICE_WARNINGS = WARNINGS_BEFORE_AUTO_SUBMIT;
// Phone / book seen in the camera view.
const MAX_OBJECT_WARNINGS = WARNINGS_BEFORE_AUTO_SUBMIT;
// No person in the camera (test is paused each time).
const MAX_NO_PERSON_WARNINGS = WARNINGS_BEFORE_AUTO_SUBMIT;
// Screenshot keys.
const MAX_SCREENSHOT_WARNINGS = WARNINGS_BEFORE_AUTO_SUBMIT;

// Text shown in a warning: how many warnings are left.
// A sum written one number under the other (a question text with line breaks):
//   20,581
// + 24,515
// The sign stays on the left, the numbers line up on the right, and a line is
// drawn under the last number. A one-line question is shown exactly as before.
const StackedText = ({ text }) => {
  const raw = String(text ?? "");
  if (!raw.includes("\n")) return raw;
  const rows = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^([+\u2212\u00D7\u00F7-])\s+(.+)$/);
      return m ? { op: m[1], num: m[2] } : { op: "", num: l };
    });
  if (rows.length < 2) return raw.replace(/\s+/g, " ").trim();
  return (
    <span style={{ display: "inline-block", textAlign: "left", lineHeight: 1.6 }}>
      <span
        style={{
          display: "grid",
          gridTemplateColumns: "auto auto",
          columnGap: "0.8em",
          justifyContent: "start",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {rows.map((r, i) => (
          <React.Fragment key={i}>
            <span>{r.op}</span>
            <span style={{ textAlign: "right" }}>{r.num}</span>
          </React.Fragment>
        ))}
      </span>
      <span style={{ display: "block", borderTop: "2px solid currentColor", marginTop: "4px" }} />
    </span>
  );
};

const afterWarningText = (used, total) =>
  used >= total
    ? "This was your last warning. If it happens again, your test will be submitted automatically."
    : `You have ${total - used} more warning${total - used === 1 ? "" : "s"} before your test is submitted automatically.`;

// TIMER SWITCH: true = the green "Time Remaining" timer is shown and the test
// is submitted automatically when the time ends. The time is the "time limit"
// (minutes) saved on each class's quiz in the admin Quiz Creation page.
// Change to false to hide the timer and stop auto-submit.
const SHOW_TIMER = true;

// Only these class groups are open to candidates right now.
// To open another group later, add it here (for example ["1-2", "3-4", "5-7"]).
const ALLOWED_GROUPS = ["3-4"];
const normalizeGroupName = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/[\u2012-\u2015\u2212]/g, "-")
    .replace(/grade|class|std|standard/g, "")
    .replace(/\s*(to)\s*/g, "-")
    .replace(/\s+/g, "");

// A personal test link (?t=...) is sent for ONE test that the admin picked in
// Send Test. The link page (InviteGate) saves that test's name in this tab.
// With such a link only that test is open. Without it, the open class group
// above works as before.
const getInviteTest = () => {
  try {
    return sessionStorage.getItem("inviteTest") || "";
  } catch {
    return "";
  }
};
const isInviteTest = (name) => {
  const t = getInviteTest();
  return !!t && normalizeGroupName(name) === normalizeGroupName(t);
};
const isOpenForCandidate = (name) =>
  getInviteTest()
    ? isInviteTest(name)
    : ALLOWED_GROUPS.includes(normalizeGroupName(name));

// Must be the same version as the installed @mediapipe/tasks-vision package
// (check with: npm ls @mediapipe/tasks-vision). Installed: 1.0.1
const MEDIAPIPE_WASM_BASE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm";

// TESTING MODE: while this is true, a student can take the same test again and
// again (the "already submitted" result is not restored).
// It is ON only when frontend/.env has:  VITE_ALLOW_RETAKE=true
// On the live site (Netlify) that value does not exist, so it is OFF.
const ALLOW_RETAKE_FOR_TESTING = import.meta.env.VITE_ALLOW_RETAKE === "true";

// ---------------------------------------------------------------
// ANSWER KEYS ARE NOT SENT TO THE BROWSER DURING THE TEST.
// The server marks the test. After the student submits, the server sends the
// correct answers back and they are kept here only for the review screen.
// ---------------------------------------------------------------
// A random id for THIS browser tab. The server uses it to know which tab / device
// is the active one when the student has the test open in more than one place.
// It is kept in sessionStorage so a refresh of the SAME tab keeps the same id
// (the student is not locked out of their own test), while a NEW tab gets a
// new id and is refused while the first tab is still open.
const makeTestSessionId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now()) + Math.random().toString(36).slice(2);

const TEST_SESSION_ID = (() => {
  try {
    const saved = sessionStorage.getItem("techTestTabId");
    if (saved) return saved;
    const fresh = makeTestSessionId();
    sessionStorage.setItem("techTestTabId", fresh);
    return fresh;
  } catch {
    return makeTestSessionId();
  }
})();

// ---------------------------------------------------------------
// SHORT ANSWER CHECKING
// The correct answer in the quiz can list several accepted answers,
// separated by |   (for example:  7 1/2 | 7.5 | 15/2 ).
// Capital letters, spaces, commas in big numbers (1,750), the minus sign
// and numbers written as a fraction / mixed number / decimal are all treated
// as the same answer. The server uses the same rules when it marks the test.
// ---------------------------------------------------------------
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

// The first accepted answer is the one shown to the student in the review.
const showAcceptedAnswer = (text) => splitAcceptedAnswers(text)[0] || "";

// ---------------------------------------------------------------
// SCREENS
// Questions that have the same "group" in the CSV are shown together on ONE
// screen. A question without a group is a screen of its own.
// Returns a list of screens; each screen is a list of question positions.
// ---------------------------------------------------------------
const buildScreens = (questions) => {
  const screens = [];
  const byGroup = {};
  (questions || []).forEach((q, i) => {
    const g = String(q?.group ?? "").trim();
    if (!g) {
      screens.push([i]);
      return;
    }
    if (byGroup[g] === undefined) {
      byGroup[g] = screens.length;
      screens.push([i]);
    } else {
      screens[byGroup[g]].push(i);
    }
  });
  return screens;
};

// ---------------------------------------------------------------
// QUESTION TIMES FOR SAVING
// All questions of one screen are visible together, so the time cannot be
// measured for each of them alone. The time spent on a screen is shared
// equally between its questions (whole seconds, the few left over go to the
// first questions), so the total of the screen stays exact and no question of
// a screen is saved as "0s" just because it was not the first one.
// ---------------------------------------------------------------
const buildQuestionTimes = (questions, timesByIndex) => {
  const shared = [];
  buildScreens(questions).forEach((screen) => {
    const total = screen.reduce((sum, i) => sum + (Number(timesByIndex?.[i]) || 0), 0);
    const each = Math.floor(total / screen.length);
    let extra = total - each * screen.length;
    screen.forEach((i) => {
      shared[i] = each + (extra > 0 ? 1 : 0);
      if (extra > 0) extra -= 1;
    });
  });
  return (questions || []).map((_, index) => ({
    questionNumber: index + 1,
    timeTaken: shared[index] || 0,
  }));
};

// ---------------------------------------------------------------
// FEEDBACK FORM
// Shown on the "Test Submitted" screen. The student can skip it.
// ---------------------------------------------------------------
const FEEDBACK_OPTIONS = {
  difficulty: [
    { value: "too_easy", label: "Too easy" },
    { value: "just_right", label: "Just right" },
    { value: "too_hard", label: "Too hard" },
  ],
  proctoring: [
    { value: "fine", label: "No problem" },
    { value: "annoying", label: "A bit annoying" },
    { value: "issues", label: "Had technical issues" },
  ],
};

// ---------------------------------------------------------------
// PICTURE OF A QUESTION
// A question can have a picture (the "Image" column of the CSV). It is shown
// above the answer. If the picture cannot be loaded the student is told, so
// nobody is left looking at a question without its picture.
// ---------------------------------------------------------------
const QuestionImage = ({ src }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src) return null;

  if (failed) {
    return (
      <p className="my-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
        The picture for this question could not be loaded. Please check your
        internet and refresh the page.
      </p>
    );
  }

  return (
    <div className="my-4 flex justify-center">
      <img
        src={src}
        alt="Picture for this question"
        draggable={false}
        onError={() => setFailed(true)}
        className="max-h-96 max-w-full rounded-xl border border-slate-200 bg-white object-contain p-2"
      />
    </div>
  );
};

// ---------------------------------------------------------------
// FLASH CARDS (memory question)
// The WHOLE sequence of numbers is shown together, all at once, for `seconds`
// seconds (2 by default) and only ONCE. Then it disappears and the answer box
// opens. "seen" is saved by the test screen as soon as Start is pressed, so
// refreshing or coming back to the question never shows the numbers again.
// `children` is the answer box; it stays hidden until the numbers are gone.
// ---------------------------------------------------------------
const FlashCards = ({ items, seconds, seen, disabled, locked, onStart, children }) => {
  const secs = Math.max(1, Number(seconds) || 2);
  const list = Array.isArray(items) ? items : [];
  const [phase, setPhase] = useState("idle"); // idle | ready | show | done
  const timers = useRef([]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    },
    [],
  );

  // After the test is submitted (or in review) there is nothing to flash.
  if (locked || list.length === 0) return children;

  const answerOpen = phase === "done" || (phase === "idle" && seen);

  const start = () => {
    if (disabled || seen || phase !== "idle") return;
    onStart();
    setPhase("ready");
    timers.current.push(
      setTimeout(() => {
        setPhase("show");
        timers.current.push(setTimeout(() => setPhase("done"), secs * 1000));
      }, 900),
    );
  };

  if (answerOpen) {
    return (
      <div className="w-full space-y-3">
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {phase === "done"
            ? "The numbers are hidden now. "
            : "The numbers were already shown and cannot be shown again. "}
          Write the numbers the way the question asks, with a{" "}
          <b>comma after each number</b> - for example{" "}
          <b>12, 30, 5</b> (this is only an example).
        </p>
        {children}
      </div>
    );
  }

  if (phase === "idle") {
    return (
      <div className="w-full rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center">
        <p className="text-base font-semibold text-slate-800">Memory question</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          {list.length} numbers will appear together for {secs}{" "}
          {secs === 1 ? "second" : "seconds"} and then disappear. You can watch
          them only once, so look carefully.
        </p>
        <button
          type="button"
          onClick={start}
          disabled={disabled}
          className="mt-4 rounded-xl bg-green-600 px-8 py-3 text-base font-bold text-white shadow transition hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
        >
          Start
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex w-full flex-col items-center justify-center rounded-2xl px-5 py-6 text-center text-white"
      style={{
        minHeight: 190,
        background: "linear-gradient(135deg, #16A34A 0%, #22C55E 100%)",
      }}
    >
      {phase === "ready" && <p className="text-3xl font-extrabold">Get ready...</p>}
      {phase === "show" && (
        <>
          <p
            className="text-5xl font-extrabold leading-tight"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              columnGap: 28,
              rowGap: 8,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {list.map((n, i) => (
              <span key={i}>{n}</span>
            ))}
          </p>
          <div className="mt-4 h-1.5 w-2/3 overflow-hidden rounded-full bg-white/30">
            <div
              className="h-full rounded-full bg-white"
              style={{ animation: `flashbar ${secs}s linear forwards` }}
            />
          </div>
          <style>{"@keyframes flashbar{from{width:100%}to{width:0%}}"}</style>
        </>
      )}
    </div>
  );
};

// ---------------------------------------------------------------
// TIMED CHALLENGE (for example "solve all 6 within 90 seconds")
// The questions of the screen stay hidden until the student presses Start,
// are shown for `seconds` seconds with a countdown, and then disappear. The
// answers typed so far stay saved. The start time is kept (in the browser), so
// refreshing the page or leaving the screen does not restart the countdown.
// `children` is the normal question area of the screen.
// ---------------------------------------------------------------
const TimedChallenge = ({ seconds, startedAt, disabled, locked, onStart, children }) => {
  const secs = Number(seconds) || 0;
  const [, setTick] = useState(0); // only used to redraw the countdown

  useEffect(() => {
    if (!startedAt) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [startedAt]);

  // Not a timed screen, or the test is over (review): show the questions.
  if (secs <= 0 || locked) return children;

  if (!startedAt) {
    return (
      <div className="w-full rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center">
        <p className="text-base font-semibold text-slate-800">Timed challenge</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          When you press Start, the questions appear and the countdown begins.
          You have {secs} seconds. When the time is over, the questions
          disappear and your answers are saved.
        </p>
        <button
          type="button"
          onClick={onStart}
          disabled={disabled}
          className="mt-4 rounded-xl bg-green-600 px-8 py-3 text-base font-bold text-white shadow transition hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
        >
          Start
        </button>
      </div>
    );
  }

  const left = Math.max(0, Math.ceil((startedAt + secs * 1000 - Date.now()) / 1000));

  if (left <= 0) {
    return (
      <div className="w-full rounded-2xl border border-amber-200 bg-amber-50 px-5 py-6 text-center">
        <p className="text-base font-semibold text-amber-900">Time is up!</p>
        <p className="mt-1 text-sm text-amber-800">
          The questions are hidden now. Your answers are saved. Press Next to continue.
        </p>
      </div>
    );
  }

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <div className="w-full space-y-4">
      <div
        className="flex items-center justify-between rounded-xl px-4 py-3 text-white"
        style={{ background: left <= 10 ? "#e11d48" : "linear-gradient(135deg, #16A34A 0%, #22C55E 100%)" }}
      >
        <span className="text-sm font-semibold uppercase tracking-wide">Time left for this challenge</span>
        <span className="text-2xl font-extrabold" style={{ fontVariantNumeric: "tabular-nums" }}>
          {mm}:{ss}
        </span>
      </div>
      {children}
    </div>
  );
};

const FeedbackForm = ({ grade }) => {
  const { request } = useApi();
  const doneKey = `techFeedbackDone:${grade || ""}`;

  const [done, setDone] = useState(() => {
    try {
      return localStorage.getItem(doneKey) === "1";
    } catch {
      return false;
    }
  });
  const [rating, setRating] = useState(0);
  const [difficulty, setDifficulty] = useState("");
  const [proctoring, setProctoring] = useState("");
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const markDone = () => {
    try {
      localStorage.setItem(doneKey, "1");
    } catch {
      /* ignore */
    }
    setDone(true);
  };

  const send = async () => {
    if (!rating) {
      setError("Please choose a star rating first.");
      return;
    }
    setError("");
    setSending(true);
    try {
      await request("/analytics/feedback", "POST", {
        grade,
        rating,
        difficulty,
        proctoring,
        comment: comment.trim(),
      });
      markDone();
    } catch (e) {
      setError(e?.message || "Could not send feedback. Please try again.");
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <p className="mt-8 rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
        Thank you for your feedback!
      </p>
    );
  }

  const choice = (name, current, setter, options) => (
    <div className="flex flex-wrap justify-center gap-2">
      {options.map((o) => (
        <button
          key={`${name}-${o.value}`}
          type="button"
          onClick={() => setter(current === o.value ? "" : o.value)}
          className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${
            current === o.value
              ? "border-indigo-600 bg-indigo-600 text-white"
              : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="mt-8 border-t border-gray-200 pt-6 text-left">
      <h3 className="text-center text-lg font-semibold text-gray-800">
        How was your experience?
      </h3>
      <p className="mt-1 text-center text-sm text-gray-500">
        Your feedback helps us make the test better. It takes 20 seconds.
      </p>

      <div className="mt-4 flex justify-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setRating(n)}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            className={`text-4xl leading-none transition ${
              n <= rating ? "text-amber-400" : "text-gray-300 hover:text-amber-200"
            }`}
          >
            ★
          </button>
        ))}
      </div>

      <p className="mt-5 text-center text-sm font-medium text-gray-700">
        How was the difficulty of the test?
      </p>
      <div className="mt-2">
        {choice("difficulty", difficulty, setDifficulty, FEEDBACK_OPTIONS.difficulty)}
      </div>

      <p className="mt-5 text-center text-sm font-medium text-gray-700">
        How was the camera and monitoring?
      </p>
      <div className="mt-2">
        {choice("proctoring", proctoring, setProctoring, FEEDBACK_OPTIONS.proctoring)}
      </div>

      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value.slice(0, 500))}
        rows={3}
        placeholder="Anything else you want to tell us? (optional)"
        className="mt-5 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 focus:border-indigo-500 focus:outline-none"
      />

      {error && <p className="mt-2 text-center text-sm text-red-600">{error}</p>}

      <div className="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={send}
          disabled={sending}
          className="rounded-lg bg-indigo-600 px-6 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {sending ? "Sending..." : "Send feedback"}
        </button>
        <button
          type="button"
          onClick={markDone}
          disabled={sending}
          className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-500 hover:bg-gray-50"
        >
          Skip
        </button>
      </div>
    </div>
  );
};

const REVEAL_KEY = "techAnswerRevealV1";

const readSavedReveals = () => {
  try {
    return JSON.parse(localStorage.getItem(REVEAL_KEY) || "{}") || {};
  } catch {
    return {};
  }
};

const writeSavedReveal = (tech, reveal) => {
  try {
    const all = readSavedReveals();
    all[tech] = reveal;
    localStorage.setItem(REVEAL_KEY, JSON.stringify(all));
  } catch {
    /* storage can be blocked - the review still works in this session */
  }
};

const clearSavedReveal = (tech) => {
  try {
    const all = readSavedReveals();
    delete all[tech];
    localStorage.setItem(REVEAL_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
};

const withReveal = (question, r) =>
  r
    ? {
        ...question,
        correctAnswer: Number.isInteger(r.correctIndex) ? r.correctIndex : -1,
        correctAnswerText: r.answerText || "",
        answerText: r.answerText || "",
      }
    : question;

const withoutReveal = (question) => ({
  ...question,
  correctAnswer: -1,
  correctAnswerText: "",
  answerText: "",
});

const isFullscreenSupported = () =>
  typeof document !== "undefined" &&
  !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);

const getFullscreenElement = () =>
  typeof document === "undefined"
    ? null
    : document.fullscreenElement || document.webkitFullscreenElement || null;

const enterFullscreen = async () => {
  try {
    const el = document.documentElement;
    if (el.requestFullscreen) await el.requestFullscreen();
    else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    else return false;
    return !!getFullscreenElement();
  } catch (error) {
    console.error("FULLSCREEN ERROR:", error);
    return false;
  }
};

const exitFullscreen = async () => {
  try {
    if (!getFullscreenElement()) return;
    if (document.exitFullscreen) await document.exitFullscreen();
    else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
  } catch (error) {
    console.error("EXIT FULLSCREEN ERROR:", error);
  }
};

const Sidebar = () => {
  // Auth & User
  const { request } = useApi();
  const { isSignedIn, user } = useUser();
  const { openSignIn } = useClerk();
  const { getToken } = useAuth();
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showStudentDetailsModal, setShowStudentDetailsModal] = useState(false);

  // IMPORTANT: keep quiz progress isolated per Clerk user.
  const STORAGE_KEY = `techQuizMasterProgress_${user?.id || "guest"}`;

  // Flash card (memory) questions: which ones have already been shown.
  // Saved in the browser, so a refresh does not give a second look.
  const FLASH_KEY = `techFlashSeen_${user?.id || "guest"}`;
  const [flashSeen, setFlashSeen] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(FLASH_KEY) || "{}") || {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      setFlashSeen(JSON.parse(localStorage.getItem(FLASH_KEY) || "{}") || {});
    } catch {
      setFlashSeen({});
    }
  }, [FLASH_KEY]);
  const markFlashSeen = (id) =>
    setFlashSeen((prev) => {
      const next = { ...prev, [id]: true };
      try {
        localStorage.setItem(FLASH_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked - the flash still works in this session */
      }
      return next;
    });
  const clearFlashSeen = () => {
    setFlashSeen({});
    try {
      localStorage.removeItem(FLASH_KEY);
    } catch {
      /* ignore */
    }
  };

  // Timed challenge screens ("solve all within 90 seconds"): when the student
  // pressed Start. Saved in the browser so a refresh does not restart the time.
  const TIMED_KEY = `techTimedStart_${user?.id || "guest"}`;
  const [timedStarts, setTimedStarts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(TIMED_KEY) || "{}") || {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      setTimedStarts(JSON.parse(localStorage.getItem(TIMED_KEY) || "{}") || {});
    } catch {
      setTimedStarts({});
    }
  }, [TIMED_KEY]);
  const markTimedStart = (id) =>
    setTimedStarts((prev) => {
      if (prev[id]) return prev;
      const next = { ...prev, [id]: Date.now() };
      try {
        localStorage.setItem(TIMED_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked - the countdown still works in this session */
      }
      return next;
    });
  const clearTimedStarts = () => {
    setTimedStarts({});
    try {
      localStorage.removeItem(TIMED_KEY);
    } catch {
      /* ignore */
    }
  };

  // Student details are collected from the popup. Clerk is used only for authentication.
  const [studentInfo, setStudentInfo] = useState({
    name: "",
    email: "",
    phone: "",
  });

  // Details are never copied from the sign-in account.
  // Every student types their own name, email and mobile number.
  useEffect(() => {
    setStudentInfo({ name: "", email: "", phone: "" });
  }, [user?.id]);

  const getStudentDetails = () => ({
    name: String(studentInfo.name || "").trim(),
    email: String(studentInfo.email || "").trim(),
    phone: String(studentInfo.phone || "").trim(),
  });

  // Entry form (first screen): name, email, mobile and class group.
  const [entryForm, setEntryForm] = useState({
    name: "",
    email: "",
    phone: "",
    group: "",
  });
  const [entryErrors, setEntryErrors] = useState({});

  // Start with an empty form for every sign-in (no auto-fill).
  useEffect(() => {
    setEntryForm({ name: "", email: "", phone: "", group: "" });
    setEntryErrors({});
  }, [user?.id]);

  // Camera + anti-navigation monitoring
  // IMPORTANT: these refs/state must be declared BEFORE any camera function uses them.
  const cameraStreamRef = useRef(null);
  const cameraVideoRef = useRef(null);
  const screenViolationCountRef = useRef(0);
  const [cameraStream, setCameraStream] = useState(null);
  const [screenViolationCount, setScreenViolationCount] = useState(0);
  const [showNavigationWarning, setShowNavigationWarning] = useState(false);

  // Full screen rule: when the student leaves full screen during the test,
  // this blocking screen hides the questions until they return.
  const [showFullscreenPrompt, setShowFullscreenPrompt] = useState(false);
  const lastScreenViolationAtRef = useRef(0);
  // Short quiet time right after the test opens, so nothing is counted while
  // the screen is still settling into full screen.
  const testGraceUntilRef = useRef(0);
  const micStreamRef = useRef(null);
  // Focus-loss log: every time the student leaves the test tab or clicks another
  // window (visibilitychange + blur). Only logged and sent to the server.
  const focusLossEventsRef = useRef([]);
  const focusEpisodeRef = useRef(null);
  // Screen & device log: extra screen (HDMI / second monitor) and camera / mic
  // plugged in or removed during the test. Only logged and sent to the server.
  const deviceEventsRef = useRef([]);
  const extraScreenAtStartRef = useRef(null); // null = not checked, "yes" | "no" | "unknown"
  const [showExtraScreenWarning, setShowExtraScreenWarning] = useState(false);
  const [deviceWarning, setDeviceWarning] = useState("");
  // Phone / book seen: warnings 1-3 = blocking warning with OK, 4th time = auto-submit
  const [forbiddenObjectNotice, setForbiddenObjectNotice] = useState(null);
  const forbiddenObjectCountRef = useRef(0);
  // Screenshot keys (Print Screen, Win+Shift+S, Mac Cmd+Shift+3/4/5):
  // 1st to 3rd time = warning (test keeps running), 4th time = auto-submit
  const [screenshotNotice, setScreenshotNotice] = useState(null);
  const screenshotCountRef = useRef(0);
  const lastScreenshotAtRef = useRef(0);
  // Blocked actions during the test (copy / paste / right-click / shortcut keys)
  const blockedCountRef = useRef(0);
  const blockedTypeCountsRef = useRef({});
  const blockedNoticeTimerRef = useRef(null);
  // One test session per student: true when another tab / device took over
  const [sessionLost, setSessionLost] = useState(false);
  const sessionLostRef = useRef(false);
  const freshStartRef = useRef(false);
  const [blockedNotice, setBlockedNotice] = useState("");
  // Camera lost during the test -> the test is blocked until it comes back
  const cameraLostRef = useRef(false);
  const cameraLostAtRef = useRef(0);
  const cameraRetryingRef = useRef(false);
  const [cameraLost, setCameraLost] = useState(false);
  // "stopped" = unplugged / off, "covered" = lens covered or camera shutter closed
  const cameraLostKindRef = useRef("stopped");
  const [cameraLostKind, setCameraLostKind] = useState("stopped");
  const frameCanvasRef = useRef(null);
  const coveredStrikesRef = useRef(0);
  const uncoveredStrikesRef = useRef(0);
  // Always points to the newest confirmSubmit so automatic submission sends the
  // student's latest answers (not the answers from when the test started).
  const confirmSubmitRef = useRef(null);

  // Proctoring: periodic evidence + event-based evidence.
  // Images are uploaded only as individual snapshots; raw camera/audio is never uploaded.
  const proctoringIntervalRef = useRef(null);
  const faceCheckIntervalRef = useRef(null);
  const voiceCheckIntervalRef = useRef(null);
  const faceDetectorRef = useRef(null);
  const audioContextRef = useRef(null);
  const audioAnalyserRef = useRef(null);
  const audioSourceRef = useRef(null);
  const proctoringSessionIdRef = useRef(null);
  const proctoringActiveRef = useRef(false);
  const proctoringEventCooldownRef = useRef({});
  // Max number of event photos (not counting the 30-second photos) per test
  const eventPhotoCountRef = useRef(0);

  // Extra camera checks: different person, phone / book in view
  const faceApiRef = useRef(null);
  const objectDetectorRef = useRef(null);
  const objectCheckIntervalRef = useRef(null);
  const identityCheckIntervalRef = useRef(null);
  const identityRefTimerRef = useRef(null);
  const referenceDescriptorRef = useRef(null);
  const identityBusyRef = useRef(false);
  const identityStrikesRef = useRef(0);
  const differentPersonIncidentRef = useRef(false);
  const lastFaceCountRef = useRef(0);
  // No person in the camera: test is paused after 4 seconds.
  // 1st to 3rd time = paused until the student is back, 4th time = auto-submit.
  const lastCountLogRef = useRef("");
  const personMultipleRef = useRef(false);
  const personStreakRef = useRef(0);
  // Real person or a picture on the wall: faces / people are followed over time.
  const faceTrackerRef = useRef(createTracker());
  const personTrackerRef = useRef(createTracker());
  // Voice: warnings given, and how much the student's lips moved while sound was heard.
  const voiceWarningCountRef = useRef(0);
  const lipSamplesRef = useRef([]);
  const lipTimerRef = useRef(null);
  // Selfie taken before the test.
  const selfieBlobRef = useRef(null);
  const selfieFaceFracRef = useRef(0);
  const selfieDescriptorRef = useRef(null);
  const [selfieUrl, setSelfieUrl] = useState("");
  const [showSelfieStep, setShowSelfieStep] = useState(false);
  const singlePersonStreakRef = useRef(0);
  const noFaceStreakRef = useRef(0);
  const faceBackStreakRef = useRef(0);
  const noPersonIncidentRef = useRef(false);
  const noPersonCountRef = useRef(0);
  const [noPersonNotice, setNoPersonNotice] = useState(null);
  const objectStateRef = useRef({});
  const lastEarphoneAtRef = useRef(0);

  // Multiple-person detection is counted by INCIDENT, not by every detector tick.
  // While multiple faces remain visible, only one warning is counted. The next
  // warning can happen only after the detector sees fewer than 2 faces again.
  const multiplePeopleIncidentRef = useRef(false);
  const multiplePeopleWarningCountRef = useRef(0);
  const multiplePeopleWarningTimeoutRef = useRef(null);
  const [multiplePeopleWarningCount, setMultiplePeopleWarningCount] = useState(0);
  const [showMultiplePeopleWarning, setShowMultiplePeopleWarning] = useState(false);
  const [multiplePeopleWarningMessage, setMultiplePeopleWarningMessage] = useState("");

  const proctoringConsentAtRef = useRef(null);
    const [proctoringConsent, setProctoringConsent] = useState(false);
  const [proctoringStatus, setProctoringStatus] = useState("Ready");
  const [cameraError, setCameraError] = useState("");
  const [isStartingTest, setIsStartingTest] = useState(false);
  // Screen 3 -> test: banner-only loading screen (4 seconds) after "Ready to Start".
  const [showStartLoading, setShowStartLoading] = useState(false);
  const [consentError, setConsentError] = useState("");

  const getProctoringSessionId = () => {
    if (!proctoringSessionIdRef.current) {
      proctoringSessionIdRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }
    return proctoringSessionIdRef.current;
  };

  const canCaptureProctoringEvent = (eventType, cooldownMs = 15000) => {
    const now = Date.now();
    const lastCaptured = proctoringEventCooldownRef.current[eventType] || 0;
    if (now - lastCaptured < cooldownMs) return false;
    proctoringEventCooldownRef.current[eventType] = now;
    return true;
  };

  const captureProctoringSnapshot = async (eventType = "periodic", readyBlob = null) => {
    // Do not use isQuizStarted here. React state updates are asynchronous, and
    // this function is also called from the start sequence before the next render.
    // proctoringActiveRef is the authoritative guard for an active evidence session.
    if (!proctoringActiveRef.current || cameraLostRef.current || !cameraStreamRef.current || (!readyBlob && !cameraVideoRef.current)) {
      console.warn("PROCTORING SNAPSHOT SKIPPED: camera/session not ready", {
        eventType,
        active: proctoringActiveRef.current,
        hasStream: !!cameraStreamRef.current,
        hasVideo: !!cameraVideoRef.current,
      });
      return false;
    }

    const video = cameraVideoRef.current;
    if (!readyBlob && (!video.videoWidth || !video.videoHeight)) return;

    try {
      let blob = readyBlob;
      if (!blob) {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.72)
        );
      }
      if (!blob) return;

      const token = await getToken();
      const formData = new FormData();
      formData.append("snapshot", blob, `${eventType}_${Date.now()}.jpg`);
      formData.append("sessionId", getProctoringSessionId());
      formData.append("eventType", eventType);
      formData.append("capturedAt", new Date().toISOString());
      formData.append("elapsedTime", String(calculateElapsedTime()));
      formData.append("screenViolations", String(screenViolationCountRef.current));
      formData.append("studentName", getStudentDetails().name);
      formData.append("grade", selectedTech || "");
      formData.append("questionNumber", String(currentQuestion + 1));
      if (proctoringConsentAtRef.current) {
        formData.append("consentAt", proctoringConsentAtRef.current);
      }

      const response = await fetch(`${API_ORIGIN}/api/proctoring/upload-snapshot`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "Proctoring snapshot upload failed.");
      }

      console.log("PROCTORING SNAPSHOT UPLOADED:", {
        eventType,
        sessionId: getProctoringSessionId(),
      });

      setProctoringStatus(
        eventType === "periodic" ? "Evidence captured" : `Evidence: ${eventType}`
      );
      return true;
    } catch (error) {
      console.error("PROCTORING SNAPSHOT ERROR:", error);
      setProctoringStatus("Evidence upload failed");
      return false;
    }
  };

  const MAX_EVENT_PHOTOS = 60;

  const recordProctoringEvent = async (eventType) => {
    if (!proctoringActiveRef.current) return;
    if (eventPhotoCountRef.current >= MAX_EVENT_PHOTOS) return;
    if (!canCaptureProctoringEvent(eventType)) return;
    eventPhotoCountRef.current += 1;
    await captureProctoringSnapshot(eventType);
  };

  const initializeFaceDetection = async () => {
    try {
      if (faceDetectorRef.current) return faceDetectorRef.current;

      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(
        MEDIAPIPE_WASM_BASE
      );

      const FACE_MODEL_URLS = [
        "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite",
        "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
      ];

      const makeDetector = (modelAssetPath, delegate) =>
        FaceDetector.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5,
        });

      // Try each model address; for each one try the GPU, then the normal processor.
      let lastError = null;
      for (const url of FACE_MODEL_URLS) {
        for (const delegate of ["GPU", "CPU"]) {
          try {
            faceDetectorRef.current = await makeDetector(url, delegate);
            break;
          } catch (err) {
            lastError = err;
            console.warn(`FACE DETECTOR FAILED (${delegate}):`, err);
          }
        }
        if (faceDetectorRef.current) break;
      }
      if (!faceDetectorRef.current) throw lastError || new Error("Face detector could not be loaded");

      return faceDetectorRef.current;
    } catch (error) {
      console.error("FACE DETECTION INIT ERROR:", error);
      return null;
    }
  };

  // ---------- Extra camera checks ----------
  // Face matching uses the face-api library and its small models, loaded from the
  // internet when the test starts. If they cannot be loaded the check is skipped
  // and the test goes on normally.
  const FACE_API_BASE = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.12";
  const DIFFERENT_PERSON_DISTANCE = 0.65; // above this the face is not the same person
  const DIFFERENT_PERSON_STRIKES = 3; // checks in a row (8 seconds apart)

  const loadFaceApi = async () => {
    try {
      if (faceApiRef.current) return faceApiRef.current;
      if (!window.faceapi) {
        await new Promise((resolve, reject) => {
          const el = document.createElement("script");
          el.src = `${FACE_API_BASE}/dist/face-api.js`;
          el.async = true;
          el.onload = resolve;
          el.onerror = () => reject(new Error("face-api script could not be loaded"));
          document.head.appendChild(el);
        });
      }
      const api = window.faceapi;
      if (!api) return null;
      await api.nets.tinyFaceDetector.loadFromUri(`${FACE_API_BASE}/model`);
      await api.nets.faceLandmark68TinyNet.loadFromUri(`${FACE_API_BASE}/model`);
      await api.nets.faceRecognitionNet.loadFromUri(`${FACE_API_BASE}/model`);
      faceApiRef.current = api;
      return api;
    } catch (error) {
      console.error("FACE MATCH INIT ERROR:", error);
      return null;
    }
  };

  const computeFaceDescriptor = async (api) => {
    const video = cameraVideoRef.current;
    if (!api || !video || !video.videoWidth) return null;
    const found = await api
      .detectSingleFace(
        video,
        new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 })
      )
      .withFaceLandmarks(true)
      .withFaceDescriptor();
    return found?.descriptor || null;
  };

  const initializeObjectDetector = async () => {
    try {
      if (objectDetectorRef.current) return objectDetectorRef.current;
      const { ObjectDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(
        MEDIAPIPE_WASM_BASE
      );
      const makeObjectDetector = (delegate) =>
        ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
            delegate,
          },
          runningMode: "VIDEO",
          scoreThreshold: 0.5,
          categoryAllowlist: ["cell phone", "book", "person"],
        });
      try {
        objectDetectorRef.current = await makeObjectDetector("GPU");
      } catch (gpuError) {
        console.warn("OBJECT DETECTOR GPU FAILED, TRYING CPU:", gpuError);
        objectDetectorRef.current = await makeObjectDetector("CPU");
      }
      return objectDetectorRef.current;
    } catch (error) {
      console.error("OBJECT DETECTION INIT ERROR:", error);
      return null;
    }
  };

  const handleDifferentPerson = (distance) => {
    if (differentPersonIncidentRef.current) return;
    differentPersonIncidentRef.current = true;
    addDeviceEvent(
      "different_person",
      `Face does not match the face at test start (difference ${distance.toFixed(2)})`
    );
    setDeviceWarning(
      "A different person seems to be taking this test. Only the registered student may take it. This has been recorded."
    );
  };

  // 1st to 3rd time: the test is blocked by a warning until the student presses OK.
  // 4th time: the test is submitted automatically.
  const handleForbiddenObject = async (eventType, label, what) => {
    if (
      !proctoringActiveRef.current ||
      hasAutoSubmittedRef.current ||
      autoSubmissionInProgressRef.current
    ) {
      return;
    }

    const count = forbiddenObjectCountRef.current + 1;
    forbiddenObjectCountRef.current = count;
    addDeviceEvent(eventType, `${label} seen in the camera view (time ${count})`);

    if (count <= MAX_OBJECT_WARNINGS) {
      setDeviceWarning("");
      setForbiddenObjectNotice({
        final: false,
        text: `${what} was seen in the camera view. Phones and books are not allowed during the test. Please remove it now and press OK to continue. This is warning ${count} of ${MAX_OBJECT_WARNINGS}. ${afterWarningText(count, MAX_OBJECT_WARNINGS)} This has been recorded.`,
      });
      return;
    }

    // One time more than the allowed warnings: lock everything and submit
    hasAutoSubmittedRef.current = true;
    autoSubmissionInProgressRef.current = true;
    setShowNavigationWarning(false);
    setShowStudentDetailsModal(false);
    setShowSubmitModal(false);
    setDeviceWarning("");
    setForbiddenObjectNotice({
      final: true,
      text: `${what} was seen in the camera view again. Your test is being submitted automatically.`,
    });

    // Evidence photo of the second time, even if the normal cooldown blocks it
    await captureProctoringSnapshot(eventType);
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (confirmSubmitRef.current) {
      await confirmSubmitRef.current("forbidden_object");
    }
  };

  const acknowledgeForbiddenObject = () => {
    setForbiddenObjectNotice(null);
    // If the phone / book is still in view, it counts as a new sighting
    // (after 2 more checks) and uses up the next warning.
    const state = objectStateRef.current || {};
    Object.keys(state).forEach((key) => {
      state[key].incident = false;
      state[key].hits = 0;
      state[key].lastSeen = 0;
    });
  };

  const startExtraCameraChecks = async () => {
    // A) Phone / book in the camera view (checked every 3 seconds)
    initializeObjectDetector().then((detector) => {
      if (!detector || !proctoringActiveRef.current) return;
      objectStateRef.current = {
        phone: { hits: 0, incident: false, lastSeen: 0 },
        book: { hits: 0, incident: false, lastSeen: 0 },
      };
      objectCheckIntervalRef.current = setInterval(() => {
        if (!proctoringActiveRef.current || cameraLostRef.current || !cameraVideoRef.current) return;
        try {
          const result = detector.detectForVideo(cameraVideoRef.current, Date.now());
          const names = (result?.detections || []).flatMap((d) =>
            (d.categories || []).map((c) => c.categoryName)
          );
          const now = Date.now();

          // People (whole body / head and shoulders) big enough to be a real
          // person in front of the camera, not a small picture on the wall.
          // They are followed over time: a person in a photo frame never
          // moves, a real second person does.
          const vw = cameraVideoRef.current.videoWidth || 640;
          const vh = cameraVideoRef.current.videoHeight || 480;
          const personBoxes = (result?.detections || [])
            .filter(
              (d) =>
                (d.categories || []).some((c) => c.categoryName === "person") &&
                (d.boundingBox?.width ?? vw) >= vw * 0.12 &&
                (d.boundingBox?.height ?? vh) >= vh * 0.2
            )
            .map((d) => {
              const bb = d.boundingBox || {};
              const x0 = bb.originX ?? 0;
              const y0 = bb.originY ?? 0;
              const w = bb.width ?? vw;
              const h = bb.height ?? vh;
              return { x0, y0, x1: x0 + w, y1: y0 + h, h, cx: x0 + w / 2, cy: y0 + h / 2, w };
            })
            .sort((a, b) => b.w * b.h - a.w * a.h);
          // One body can be reported twice (head-and-shoulders and whole
          // body): a box whose centre is inside a bigger box is the same person.
          const personsOnce = [];
          personBoxes.forEach((b) => {
            if (!personsOnce.some((o) => b.cx > o.x0 && b.cx < o.x1 && b.cy > o.y0 && b.cy < o.y1)) {
              personsOnce.push(b);
            }
          });
          const personNow = Date.now();
          updateTracker(personTrackerRef.current, personsOnce, personNow, vw);
          const livePeople = countLiveExtras(personTrackerRef.current, personNow, vw, {
            activeMs: 7000,
            minSamples: 3,
            minMotion: 0.02,
            stillBigMs: 30000,
            stillBigSamples: 8,
            minStreak: 2,
          });
          personStreakRef.current = livePeople.extras;
          personMultipleRef.current = livePeople.extras >= 1;
          [
            ["phone", "cell phone", "phone_detected", "A mobile phone was seen in the camera view. Phones are not allowed during the test. This has been recorded."],
            ["book", "book", "book_detected", "A book or notebook was seen in the camera view. Books are not allowed during the test. This has been recorded."],
          ].forEach(([key, label, eventType]) => {
            const st = objectStateRef.current[key];
            if (names.includes(label)) {
              st.hits += 1;
              st.lastSeen = now;
              // seen in 2 checks in a row = real, not a flicker
              if (st.hits >= 2 && !st.incident) {
                st.incident = true;
                handleForbiddenObject(
                  eventType,
                  label,
                  key === "phone" ? "A mobile phone" : "A book or notebook"
                );
              }
            } else {
              st.hits = 0;
              // gone for 10 seconds = the next sighting is a new incident
              if (st.incident && now - st.lastSeen > 10000) st.incident = false;
            }
          });
        } catch (error) {
          console.error("OBJECT DETECTION ERROR:", error);
        }
      }, 3000);
    });

    // B) Same person all the way through the test
    const api = await loadFaceApi();
    if (!api || !proctoringActiveRef.current) return;

    // Remember the face seen at the start (average of 4 clear views).
    // The picture is not stored; only 128 numbers are kept in memory.
    const samples = [];
    let tries = 0;
    const gather = async () => {
      if (!proctoringActiveRef.current) return;
      tries += 1;
      try {
        if (lastFaceCountRef.current === 1 && !cameraLostRef.current) {
          const d = await computeFaceDescriptor(api);
          if (d) samples.push(Array.from(d));
        }
      } catch (error) {
        console.error("FACE REFERENCE ERROR:", error);
      }
      if (samples.length >= 4) {
        const avg = new Array(samples[0].length).fill(0);
        samples.forEach((v) => v.forEach((x, i) => { avg[i] += x / samples.length; }));
        referenceDescriptorRef.current = new Float32Array(avg);
        return;
      }
      if (tries < 25) identityRefTimerRef.current = setTimeout(gather, 800);
    };
    if (selfieDescriptorRef.current) {
      // The clear selfie is the reference for "same person all the way through"
      referenceDescriptorRef.current = selfieDescriptorRef.current;
    } else {
      gather();
    }

    identityCheckIntervalRef.current = setInterval(async () => {
      if (!proctoringActiveRef.current || cameraLostRef.current || identityBusyRef.current) return;
      if (!referenceDescriptorRef.current || lastFaceCountRef.current !== 1) return;
      identityBusyRef.current = true;
      try {
        const d = await computeFaceDescriptor(api);
        if (!d) return;
        const distance = api.euclideanDistance(referenceDescriptorRef.current, d);
        if (distance > DIFFERENT_PERSON_DISTANCE) {
          identityStrikesRef.current += 1;
          if (identityStrikesRef.current >= DIFFERENT_PERSON_STRIKES) handleDifferentPerson(distance);
        } else {
          identityStrikesRef.current = 0;
          differentPersonIncidentRef.current = false;
        }
      } catch (error) {
        console.error("FACE MATCH ERROR:", error);
      } finally {
        identityBusyRef.current = false;
      }
    }, 8000);
  };

  // Asks for the microphone. The browser's permission box takes focus away from
  // the page, and that must NOT be counted as leaving the test. So nothing is
  // counted while the box is open, and for 4 seconds after it is answered.
  const requestMicrophone = async () => {
    const existing = micStreamRef.current;
    if (existing && existing.getAudioTracks().some((t) => t.readyState === "live")) {
      return existing;
    }
    if (!navigator.mediaDevices?.getUserMedia) return null;

    const before = testGraceUntilRef.current;
    testGraceUntilRef.current = Math.max(before, Date.now() + 60000);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      micStreamRef.current = stream;
      return stream;
    } finally {
      testGraceUntilRef.current = Math.max(before, Date.now() + 4000);
    }
  };

  // Another voice was heard while the student's lips were not moving.
  // Warning 1-3: a message. 4th time: the test is submitted automatically.
  // Only refs are used here because this runs from a timer started earlier.
  const handleVoiceIncident = async (lipsNotMeasured) => {
    const count = voiceWarningCountRef.current + 1;
    voiceWarningCountRef.current = count;
    addDeviceEvent(
      "voice_detected",
      lipsNotMeasured
        ? `Voices heard, lips not measured (time ${count})`
        : `Another voice heard while the student's lips were not moving (time ${count})`
    );

    if (count <= MAX_VOICE_WARNINGS) {
      setDeviceWarning(
        `${lipsNotMeasured ? "Talking or voices were heard." : "Another voice was heard while your lips were not moving."} Please stay silent and be alone during the test. This is warning ${count} of ${MAX_VOICE_WARNINGS}. ${afterWarningText(count, MAX_VOICE_WARNINGS)} This has been recorded.`
      );
      return;
    }

    hasAutoSubmittedRef.current = true;
    autoSubmissionInProgressRef.current = true;
    setShowNavigationWarning(false);
    setShowStudentDetailsModal(false);
    setShowSubmitModal(false);
    setDeviceWarning(
      "Another voice was heard again. This has been recorded. Your test is being submitted automatically."
    );
    try {
      await captureProctoringSnapshot("voice_detected");
    } catch {
      /* the photo never stops the submit */
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
    if (confirmSubmitRef.current) {
      await confirmSubmitRef.current("voice_detected");
    }
  };

  const startVoiceMonitoring = async () => {
    try {
      if (!cameraStreamRef.current || voiceCheckIntervalRef.current) return;

      const audioStream = await requestMicrophone();
      if (!audioStream) return;
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      const audioContext = new AudioContextClass();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.8;
      const source = audioContext.createMediaStreamSource(audioStream);
      source.connect(analyser);

      audioContextRef.current = audioContext;
      audioAnalyserRef.current = analyser;
      audioSourceRef.current = { source, stream: audioStream };

      const data = new Uint8Array(analyser.fftSize);
      const freq = new Uint8Array(analyser.frequencyBinCount);
      const binHz = audioContext.sampleRate / analyser.fftSize;
      // Another voice = a human voice in at least 5 of the last 8 seconds
      // while the student's own lips are NOT moving.
      // Only the loudness and the sound shape are measured. Nothing is recorded or stored.
      const loudSeconds = [];
      let lastVoiceWarningAt = 0;
      let lastLoudAt = 0;
      lipSamplesRef.current = [];
      voiceWarningCountRef.current = 0;
      let lipBusy = false;

      // Measures how much the mouth opens (only while there is sound, so it
      // costs nothing when the room is quiet).
      const sampleLip = async () => {
        const api = faceApiRef.current;
        const video = cameraVideoRef.current;
        if (lipBusy || !api || !video || !video.videoWidth) return;
        if (!proctoringActiveRef.current || cameraLostRef.current) return;
        lipBusy = true;
        try {
          const found = await api
            .detectSingleFace(video, new api.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 }))
            .withFaceLandmarks(true);
          const mar = found ? mouthOpening(found.landmarks.positions) : null;
          if (mar !== null) {
            lipSamplesRef.current.push({ t: Date.now(), mar });
            if (lipSamplesRef.current.length > 60) lipSamplesRef.current.shift();
          }
        } catch (error) {
          /* a missed measurement is fine */
        } finally {
          lipBusy = false;
        }
      };

      voiceCheckIntervalRef.current = setInterval(() => {
        if (!proctoringActiveRef.current) return;
        analyser.getByteTimeDomainData(data);
        analyser.getByteFrequencyData(freq);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const normalized = (data[i] - 128) / 128;
          sum += normalized * normalized;
        }
        const rms = Math.sqrt(sum / data.length);
        if (rms > 0.08) recordProctoringEvent("voice_activity");

        const now = Date.now();
        const loud = rms > 0.06;
        if (loud) {
          lastLoudAt = now;
          if (!lipTimerRef.current) lipTimerRef.current = setInterval(sampleLip, 500);
        } else if (lipTimerRef.current && now - lastLoudAt > 5000) {
          clearInterval(lipTimerRef.current);
          lipTimerRef.current = null;
        }

        // a human voice: loud AND the sound sits in the speech range
        loudSeconds.push(loud && voiceShare(freq, binHz) >= 0.3);
        if (loudSeconds.length > 8) loudSeconds.shift();
        const loudCount = loudSeconds.filter(Boolean).length;
        if (
          loudSeconds.length >= 8 &&
          loudCount >= 5 &&
          now - lastVoiceWarningAt > 30000 &&
          !hasAutoSubmittedRef.current &&
          !autoSubmissionInProgressRef.current
        ) {
          // true = the student's own lips were moving (own voice), false = lips
          // still (someone else is talking), null = could not be measured
          const lipsMoving = lipsAreMoving(lipSamplesRef.current, now);
          if (lipsMoving === true) return;
          lastVoiceWarningAt = now;
          handleVoiceIncident(lipsMoving === null);
        }
      }, 1000);
    } catch (error) {
      console.error("VOICE MONITORING ERROR:", error);
      // Microphone is optional for now; the webcam evidence continues if mic is unavailable.
    }
  };

  const stopProctoring = () => {
    proctoringActiveRef.current = false;

    if (multiplePeopleWarningTimeoutRef.current) {
      clearTimeout(multiplePeopleWarningTimeoutRef.current);
      multiplePeopleWarningTimeoutRef.current = null;
    }

    multiplePeopleIncidentRef.current = false;
    setShowMultiplePeopleWarning(false);

    if (proctoringIntervalRef.current) clearInterval(proctoringIntervalRef.current);
    if (faceCheckIntervalRef.current) clearInterval(faceCheckIntervalRef.current);
    if (voiceCheckIntervalRef.current) clearInterval(voiceCheckIntervalRef.current);
    proctoringIntervalRef.current = null;
    faceCheckIntervalRef.current = null;
    voiceCheckIntervalRef.current = null;
    if (lipTimerRef.current) clearInterval(lipTimerRef.current);
    lipTimerRef.current = null;

    if (faceDetectorRef.current) {
      try { faceDetectorRef.current.close(); } catch (error) { console.error(error); }
      faceDetectorRef.current = null;
    }

    if (audioSourceRef.current?.stream) {
      audioSourceRef.current.stream.getTracks().forEach((track) => track.stop());
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
    }
    audioSourceRef.current = null;
    audioAnalyserRef.current = null;
    audioContextRef.current = null;
    if (objectCheckIntervalRef.current) clearInterval(objectCheckIntervalRef.current);
    if (identityCheckIntervalRef.current) clearInterval(identityCheckIntervalRef.current);
    if (identityRefTimerRef.current) clearTimeout(identityRefTimerRef.current);
    objectCheckIntervalRef.current = null;
    identityCheckIntervalRef.current = null;
    identityRefTimerRef.current = null;
    referenceDescriptorRef.current = null;
    identityBusyRef.current = false;
    identityStrikesRef.current = 0;
    differentPersonIncidentRef.current = false;
    if (objectDetectorRef.current) {
      try { objectDetectorRef.current.close(); } catch (error) { console.error(error); }
      objectDetectorRef.current = null;
    }
    forbiddenObjectCountRef.current = 0;
    setForbiddenObjectNotice(null);
    setProctoringStatus("Stopped");
  };

  // Handle one NEW multiple-person incident. The face detector runs every 2.5s,
  // so this function deliberately ignores repeated detections until the number
  // of visible faces goes below 2 again.
  // Nobody was seen in the camera for 4 seconds.
  // 1st to 3rd time: the test is paused until the student sits back.
  // 4th time: the test is submitted automatically.
  const handleNoPerson = async () => {
    const count = noPersonCountRef.current + 1;
    noPersonCountRef.current = count;
    addDeviceEvent("no_face", `No person seen in the camera for 4 seconds (time ${count})`);

    if (count <= MAX_NO_PERSON_WARNINGS) {
      setDeviceWarning("");
      setNoPersonNotice({
        final: false,
        text: `No person is visible in the camera, so the test is paused. Please sit in front of the camera. This is warning ${count} of ${MAX_NO_PERSON_WARNINGS}. ${afterWarningText(count, MAX_NO_PERSON_WARNINGS)} This has been recorded.`,
      });
      return;
    }

    // One time more than the allowed warnings: lock everything and submit
    hasAutoSubmittedRef.current = true;
    autoSubmissionInProgressRef.current = true;
    setShowNavigationWarning(false);
    setShowStudentDetailsModal(false);
    setShowSubmitModal(false);
    setDeviceWarning("");
    setNoPersonNotice({
      final: true,
      text: "No person was visible in the camera again. This has been recorded. Your test is being submitted automatically.",
    });

    try {
      await captureProctoringSnapshot("no_face");
    } catch {
      /* the photo never stops the submit */
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (confirmSubmitRef.current) {
      await confirmSubmitRef.current("no_person");
    }
  };

  const handleMultiplePeopleDetected = async () => {
    // Only refs are used here. This function is started once at the beginning
    // of the test, so state values like isQuizStarted would be old (false).
    if (
      !proctoringActiveRef.current ||
      hasAutoSubmittedRef.current ||
      autoSubmissionInProgressRef.current ||
      multiplePeopleIncidentRef.current
    ) {
      return;
    }

    // Lock this incident immediately so overlapping detector calls cannot count
    // the same incident more than once.
    multiplePeopleIncidentRef.current = true;

    const nextWarningCount = multiplePeopleWarningCountRef.current + 1;
    multiplePeopleWarningCountRef.current = nextWarningCount;
    setMultiplePeopleWarningCount(nextWarningCount);

    if (nextWarningCount <= MAX_MULTIPLE_PEOPLE_WARNINGS) {
      setMultiplePeopleWarningMessage(
        `⚠️ Warning ${nextWarningCount} of ${MAX_MULTIPLE_PEOPLE_WARNINGS}: Multiple people detected. Please ensure only the candidate is visible. ` +
          afterWarningText(nextWarningCount, MAX_MULTIPLE_PEOPLE_WARNINGS)
      );
      setShowMultiplePeopleWarning(true);

      // Keep the first warning visible briefly, then allow the test to continue.
      if (multiplePeopleWarningTimeoutRef.current) {
        clearTimeout(multiplePeopleWarningTimeoutRef.current);
      }
      multiplePeopleWarningTimeoutRef.current = setTimeout(() => {
        setShowMultiplePeopleWarning(false);
        multiplePeopleWarningTimeoutRef.current = null;
      }, 6000);

      await recordProctoringEvent("multiple_people");
      return;
    }

    // One incident more than the allowed warnings: lock submission immediately.
    hasAutoSubmittedRef.current = true;
    autoSubmissionInProgressRef.current = true;
    setShowNavigationWarning(false);
    setShowStudentDetailsModal(false);
    setShowSubmitModal(false);
    setMultiplePeopleWarningMessage(
      "⚠️ Multiple people were detected again after all warnings. Your test has been automatically submitted."
    );
    setShowMultiplePeopleWarning(true);

    // Always capture the second violation as evidence, even if the normal
    // event cooldown would otherwise block another multiple_people snapshot.
    await captureProctoringSnapshot("multiple_people");

    // Give the student a moment to see the final warning before submission.
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (confirmSubmitRef.current) {
      await confirmSubmitRef.current("multiple_people");
    }
  };

  const proctoringWarningStillActive = () => {
    return (
      proctoringActiveRef.current &&
      !isSubmitted &&
      isQuizStarted &&
      !reviewMode
    );
  };

  const startProctoring = async () => {
    if (!cameraStreamRef.current || !proctoringConsent) return;

    proctoringActiveRef.current = true;
    proctoringSessionIdRef.current =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    proctoringEventCooldownRef.current = {};
    eventPhotoCountRef.current = 0;
    forbiddenObjectCountRef.current = 0;
    screenshotCountRef.current = 0;
    setScreenshotNotice(null);
    setForbiddenObjectNotice(null);
    referenceDescriptorRef.current = null;
    identityStrikesRef.current = 0;
    differentPersonIncidentRef.current = false;
    lastFaceCountRef.current = 0;
    personMultipleRef.current = false;
    personStreakRef.current = 0;
    faceTrackerRef.current = createTracker();
    personTrackerRef.current = createTracker();
    voiceWarningCountRef.current = 0;
    lipSamplesRef.current = [];
    singlePersonStreakRef.current = 0;
    noFaceStreakRef.current = 0;
    faceBackStreakRef.current = 0;
    noPersonIncidentRef.current = false;
    noPersonCountRef.current = 0;
    setNoPersonNotice(null);
    multiplePeopleIncidentRef.current = false;
    multiplePeopleWarningCountRef.current = 0;
    setMultiplePeopleWarningCount(0);
    setShowMultiplePeopleWarning(false);
    setMultiplePeopleWarningMessage("");
    setProctoringStatus("Monitoring");

    // The registered (selfie) photo is saved first, so the admin sees it at the top.
    if (selfieBlobRef.current) {
      try {
        await captureProctoringSnapshot("registered_photo", selfieBlobRef.current);
      } catch {
        /* the photo never stops the test */
      }
    }

    // Mandatory first evidence image. Wait for the upload to finish before
    // starting the 30-second periodic timer. This guarantees 1 test_start image.
    await captureProctoringSnapshot("test_start");

    // Every 30 seconds, capture exactly 1 periodic evidence photo.
    // No burst and no extra periodic photos.
    if (proctoringIntervalRef.current) {
      clearInterval(proctoringIntervalRef.current);
    }
    proctoringIntervalRef.current = setInterval(() => {
      if (proctoringActiveRef.current) {
        captureProctoringSnapshot("periodic");
      }
    }, 30000);

    const detector = await initializeFaceDetection();
    if (detector) {
      faceCheckIntervalRef.current = setInterval(async () => {
        if (!proctoringActiveRef.current || cameraLostRef.current || !cameraVideoRef.current) return;
        try {
          const result = detector.detectForVideo(cameraVideoRef.current, Date.now());
          // Only a real, big enough face counts. Small "faces" such as a photo
          // on the wall or a pattern on a curtain are ignored.
          const videoWidth = cameraVideoRef.current.videoWidth || 640;
          const allFaces = result?.detections || [];
          const faceSize = (d) => d?.boundingBox?.width ?? videoWidth;
          const faceScore = (d) => d?.categories?.[0]?.score ?? 1;
          // Strict: used to decide "nobody is there" (wall photos are ignored).
          // With the selfie, a face that is much smaller than the student's own
          // face (a small picture on the wall, under half its size) is not counted either.
          const selfieFaceW = selfieFaceFracRef.current > 0 ? selfieFaceFracRef.current * videoWidth : 0;
          const minFaceW = Math.max(videoWidth * 0.08, selfieFaceW * 0.5);
          const count = allFaces.filter(
            (d) => faceScore(d) >= 0.6 && faceSize(d) >= minFaceW
          ).length;
          // Loose: used to decide "more than one person" (smaller / turned
          // faces of a second person also count).
          const looseCount = allFaces.filter(
            (d) => faceScore(d) >= 0.5 && faceSize(d) >= videoWidth * 0.06
          ).length;
          lastFaceCountRef.current = count;

          // Follow every face over time. Only a REAL, LIVING second person
          // counts: not a photo on the wall (still), not a small face.
          const trackNow = Date.now();
          updateTracker(
            faceTrackerRef.current,
            dedupeBoxes(
              allFaces
                .filter((d) => faceScore(d) >= 0.5 && faceSize(d) >= videoWidth * 0.06)
                .map((d) => ({
                  cx: (d.boundingBox?.originX ?? 0) + faceSize(d) / 2,
                  cy: (d.boundingBox?.originY ?? 0) + (d.boundingBox?.height ?? 0) / 2,
                  w: faceSize(d),
                }))
            ),
            trackNow,
            videoWidth
          );
          const liveFaces = countLiveExtras(faceTrackerRef.current, trackNow, videoWidth);

          // Console help: shows when the number of faces / people changes.
          const countKey = `${allFaces.length}-${count}-${looseCount}-${liveFaces.extras}-${personStreakRef.current}`;
          if (countKey !== lastCountLogRef.current) {
            lastCountLogRef.current = countKey;
            console.log("PROCTOR CHECK", {
              facesSeen: allFaces.length,
              realFaces: count,
              looseFaces: looseCount,
              liveSecondFaces: liveFaces.extras,
              liveSecondPeople: personStreakRef.current,
            });
          }

          // A covered camera is handled by the "camera covered" check, so it is
          // not counted here as "no person".
          const frameLooksCovered = isCoveredFrame(measureCameraFrame());

          // ---- Nobody in front of the camera ----
          if (frameLooksCovered) {
            noFaceStreakRef.current = 0;
          } else if (count === 0) {
            faceBackStreakRef.current = 0;
            noFaceStreakRef.current += 1;
            // 4 checks in a row (about 4 seconds) = nobody is there
            if (
              noFaceStreakRef.current >= 4 &&
              !noPersonIncidentRef.current &&
              !hasAutoSubmittedRef.current &&
              !autoSubmissionInProgressRef.current
            ) {
              noPersonIncidentRef.current = true;
              await handleNoPerson();
            }
          } else {
            noFaceStreakRef.current = 0;
            // The student is back (seen 2 checks in a row): test continues.
            if (noPersonIncidentRef.current) {
              faceBackStreakRef.current += 1;
              if (faceBackStreakRef.current >= 2) {
                noPersonIncidentRef.current = false;
                faceBackStreakRef.current = 0;
                setNoPersonNotice((prev) => (prev && !prev.final ? null : prev));
              }
            }
          }

          // More than one person: a second LIVE face, or a second LIVE person
          // (body) seen by the object detector.
          if (liveFaces.extras >= 1 || personMultipleRef.current) {
            singlePersonStreakRef.current = 0;
            await handleMultiplePeopleDetected();
          } else {
            // The incident ends only after 5 seconds with one person or less,
            // so a face that flickers cannot count as a new warning.
            singlePersonStreakRef.current += 1;
            if (singlePersonStreakRef.current >= 5) {
              multiplePeopleIncidentRef.current = false;
            }
          }
        } catch (error) {
          console.error("FACE DETECTION ERROR:", error);
        }
      }, 1000);
    }

    await startVoiceMonitoring();

    // Different-person, phone and book checks run in the background
    startExtraCameraChecks().catch((error) => console.error("EXTRA CAMERA CHECKS ERROR:", error));
  };

  const waitForCameraReady = async (timeoutMs = 5000) => {
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
      const video = cameraVideoRef.current;
      if (video && video.videoWidth > 0 && video.videoHeight > 0) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    return false;
  };

  const startCamera = async () => {
    try {
      setCameraError("");
      setProctoringStatus("Requesting camera...");

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Camera access is not supported by this browser.");
      }

      // An old stream whose camera was unplugged is not good enough: ask again.
      if (cameraStreamRef.current) {
        if (isCameraTrackLive(cameraStreamRef.current)) return true;
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
        setCameraStream(null);
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      cameraStreamRef.current = stream;
      setCameraStream(stream);
      setCameraError("");
      setProctoringStatus("Camera ready");

      watchCameraStream(stream);

      // Ask for the microphone right now (before the test starts), so its
      // permission box does not appear in the middle of the test.
      requestMicrophone().catch(() => {});

      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = stream;
        cameraVideoRef.current.muted = true;
        cameraVideoRef.current.playsInline = true;
        cameraVideoRef.current.setAttribute("playsinline", "true");
        await cameraVideoRef.current.play().catch(() => {});
      }

      return true;
    } catch (error) {
      console.error("CAMERA ACCESS ERROR:", error);

      const message =
        error?.name === "NotAllowedError"
          ? "Camera permission was denied. Please allow camera access in the browser and try again."
          : error?.name === "NotFoundError"
          ? "No camera was found. Please connect a working webcam and try again."
          : error?.message ||
            "Camera could not be started. Please check your camera and browser permissions.";

      setCameraError(message);
      setProctoringStatus("Camera required");
      return false;
    }
  };

  const stopCamera = () => {
    stopProctoring();
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }

    setCameraStream(null);

    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
  };

  // ---------- Camera must stay on during the test ----------
  const isCameraTrackLive = (stream) => {
    const track = stream?.getVideoTracks?.()[0];
    return !!track && track.readyState === "live" && !track.muted;
  };

  // The camera stopped while the test is running: block the test.
  const markCameraLost = (reason, kind = "stopped") => {
    if (!proctoringActiveRef.current) return; // only while a test is running
    if (cameraLostRef.current) return;
    cameraLostRef.current = true;
    cameraLostAtRef.current = Date.now();
    cameraLostKindRef.current = kind;
    setCameraLostKind(kind);
    uncoveredStrikesRef.current = 0;
    setCameraLost(true);
    addDeviceEvent(kind === "covered" ? "camera_covered" : "proctor_camera_stopped", reason);
    try {
      document.activeElement?.blur?.();
    } catch {
      /* ignore */
    }
  };

  // The camera is back: let the student continue.
  const markCameraBack = () => {
    if (!cameraLostRef.current) return;
    const seconds = Math.round((Date.now() - cameraLostAtRef.current) / 1000);
    const wasCovered = cameraLostKindRef.current === "covered";
    cameraLostRef.current = false;
    coveredStrikesRef.current = 0;
    uncoveredStrikesRef.current = 0;
    setCameraLost(false);
    addDeviceEvent(
      wasCovered ? "camera_uncovered" : "proctor_camera_restored",
      wasCovered
        ? `Camera was covered for ${seconds} seconds`
        : `Camera was off for ${seconds} seconds`,
    );
  };

  const watchCameraStream = (stream) => {
    const track = stream?.getVideoTracks?.()[0];
    if (!track) return;

    track.addEventListener("ended", () => {
      if (proctoringActiveRef.current) {
        markCameraLost("Camera was unplugged or turned off");
      } else if (cameraStreamRef.current) {
        setCameraError("Camera disconnected. Please reconnect the camera.");
        setProctoringStatus("Camera disconnected");
      }
    });
    track.addEventListener("mute", () => markCameraLost("Camera stopped sending video"));
    track.addEventListener("unmute", () => {
      if (isCameraTrackLive(stream)) markCameraBack();
    });
  };

  // Looks at the live picture: is it (almost) completely black?
  // That happens when the lens is covered or the camera shutter is closed.
  const measureCameraFrame = () => {
    const video = cameraVideoRef.current;
    if (!video || !video.videoWidth || video.readyState < 2) return null;
    try {
      let canvas = frameCanvasRef.current;
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.width = 32;
        canvas.height = 24;
        frameCanvasRef.current = canvas;
      }
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, 32, 24);
      const data = ctx.getImageData(0, 0, 32, 24).data;
      const pixels = data.length / 4;
      let sum = 0;
      let sumSquares = 0;
      for (let i = 0; i < data.length; i += 4) {
        const light = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        sum += light;
        sumSquares += light * light;
      }
      const mean = sum / pixels;
      const std = Math.sqrt(Math.max(0, sumSquares / pixels - mean * mean));
      return { mean, std };
    } catch {
      return null;
    }
  };

  // A hand or object over the lens gives a dark or flat picture: not fully
  // black, but with almost no detail. A real face and room have more detail.
  const isCoveredFrame = (m) =>
    !!m && ((m.mean < 45 && m.std < 14) || m.std < 4);
  const isClearFrame = (m) => !!m && m.std >= 16 && m.mean >= 20;

  // Student pressed "Try camera again" (or the camera has to be restarted)
  const retryCamera = async () => {
    if (cameraLostKindRef.current === "covered") {
      const m = measureCameraFrame();
      if (isClearFrame(m)) markCameraBack();
      return;
    }
    await restartCameraAfterLoss();
  };

  // Try to switch the camera on again (runs by itself every 3 seconds while
  // the test is blocked, and also from the "Try camera again" button).
  const restartCameraAfterLoss = async () => {
    if (cameraRetryingRef.current) return false;
    cameraRetryingRef.current = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) return false;

      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      cameraStreamRef.current = stream;
      setCameraStream(stream);
      watchCameraStream(stream);

      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = stream;
        cameraVideoRef.current.muted = true;
        cameraVideoRef.current.playsInline = true;
        await cameraVideoRef.current.play().catch(() => {});
      }

      const ready = await waitForCameraReady(4000);
      if (ready && isCameraTrackLive(stream)) {
        markCameraBack();
        return true;
      }
      return false;
    } catch {
      return false; // camera still not available
    } finally {
      cameraRetryingRef.current = false;
    }
  };

  // Api call
  // Variables and state
  const [questionsData, setQuestionsData] = useState({});
  const [technologies, setTechnologies] = useState([]);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showRestartModal, setShowRestartModal] = useState(false);
  const timerRef = useRef(null);
  const hasAutoSubmittedRef = useRef(false);
  const autoSubmissionInProgressRef = useRef(false);

  // handle book button
  const handleHomeClick = () => {
    // A running test cannot be abandoned by clicking the logo.
    if (isQuizStarted && !isSubmitted) return;

    stopCamera();
    screenViolationCountRef.current = 0;
    setScreenViolationCount(0);
    setShowNavigationWarning(false);

    // Reset all states to show the initial "Select Technology" screen
    setSelectedTech(null);
    setSelectedLevel(null);
    setCurrentQuestion(0);
    setUserAnswers({});
    setShowResults(false);
    setIsQuizStarted(false);
    setReviewMode(false);
    questionStartedAtRef.current = null;

    // Stop timer if it's running
    if (isTimerRunning) {
      stopTimer();
    }
  };

  // Load saved state from localStorage (with migration support)
  const loadSavedState = () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);

        // Migrate old structure to new structure if needed
        if (parsed && !parsed.progressByTech) {
          if (parsed.selectedTech && parsed.selectedLevel) {
            const migrated = {
              progressByTech: {
                [parsed.selectedTech]: {
                  [parsed.selectedLevel]: {
                    currentQuestion: parsed.currentQuestion || 0,
                    userAnswers: parsed.userAnswers || {},
                    showResults: parsed.showResults || false,
                    completedQuestions: parsed.completedQuestions || [],
                    isSubmitted: parsed.isSubmitted || false,
                    reviewMode: parsed.reviewMode || false,
                    timeLeft: parsed.timeLeft || 0,
                    timerStartedAt: parsed.timerStartedAt || null,
                    elapsedTime: parsed.elapsedTime || 0,
                    isQuizStarted: parsed.isQuizStarted || false,
                    questionTimes: parsed.questionTimes || {},
                  },
                },
              },
              currentTech: parsed.selectedTech,
              currentLevel: parsed.selectedLevel,
              timestamp: new Date().toISOString(),
            };
            return migrated;
          }
        }
        return parsed;
      }
    } catch (error) {
      console.error("Error loading saved state:", error);
    }
    return null;
  };

  const savedState = loadSavedState();

  // track window width for responsive behavior
  const [windowWidth, setWindowWidth] = useState(
    typeof window !== "undefined" ? window.innerWidth : 1024,
  );

  // Selected tech & level
  // New flow: every visit starts at the entry form (details + class group),
  // so nothing is restored from an earlier visit here.
  const [selectedTech, setSelectedTech] = useState(null);

  const [selectedLevel, setSelectedLevel] = useState(null);

  const selectedTechObj = React.useMemo(() => {
    return technologies.find((t) => t.id === selectedTech) || {};
  }, [technologies, selectedTech]);

  // Timer states
  const [timeLeft, setTimeLeft] = useState(
    savedState?.progressByTech?.[savedState?.currentTech]?.[
      savedState?.currentLevel
    ]?.timeLeft || 0,
  );
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [timerStartedAt, setTimerStartedAt] = useState(
    savedState?.progressByTech?.[savedState?.currentTech]?.[
      savedState?.currentLevel
    ]?.timerStartedAt || null,
  );
  const [elapsedTime, setElapsedTime] = useState(
    savedState?.progressByTech?.[savedState?.currentTech]?.[
      savedState?.currentLevel
    ]?.elapsedTime || 0,
  );

  // Quiz start state
  // Never auto-resume an active test from localStorage. The student must
  // explicitly pass the Ready screen, student details and camera consent.
  const [isQuizStarted, setIsQuizStarted] = useState(false);

  useEffect(() => {
    const video = cameraVideoRef.current;

    if (!video || !cameraStream || !isQuizStarted) return;

    video.srcObject = cameraStream;
    video.muted = true;
    video.playsInline = true;

    const playCamera = async () => {
      try {
        await video.play();
      } catch (error) {
        console.error("CAMERA VIDEO PLAY ERROR:", error);
      }
    };

    if (video.readyState >= 1) {
      playCamera();
    } else {
      video.onloadedmetadata = playCamera;
    }

    return () => {
      video.onloadedmetadata = null;
    };
  }, [cameraStream, isQuizStarted]);


  // Helper for level
  const getLevelsForTech = (tech) => {
    if (!questionsData[tech]) return [];

    // Get all level keys for this tech
    const levelKeys = Object.keys(questionsData[tech]);

    // Map each level to an object with its details
    const levels = levelKeys.map(level => {
      const levelData = questionsData[tech][level]; // ← this line was missing
      const LevelIcon = levelIconMap[level?.toLowerCase()] || HelpCircle;

      return {
        id: level,
        name: level === "default" ? "Test" : level.charAt(0).toUpperCase() + level.slice(1),
        questions: levelData.questions?.length || 0,
        time: levelData.timeLimit ? `${levelData.timeLimit}m` : "",
        icon: (
          <LevelIcon
            size={16}
            className={`${level === selectedLevel ? "text-indigo-600" : "text-gray-600"}`}
          />
        ),
        color: colorSchemes[tech?.toUpperCase()] || "",
      };
    });

    // Reverse so that oldest level appears first
    return levels.reverse();
  };

  // Initialize progress for current tech/level
  const getInitialProgressForTechLevel = (tech, level) => {
    if (!tech || !level)
      return {
        currentQuestion: 0,
        userAnswers: {},
        showResults: false,
        completedQuestions: [],
        isSubmitted: false,
        reviewMode: false,
        timeLeft: 0,
        timerStartedAt: null,
        elapsedTime: 0,
        isQuizStarted: false,
        questionTimes: {},
      };

    return (
      savedState?.progressByTech?.[tech]?.[level] || {
        currentQuestion: 0,
        userAnswers: {},
        showResults: false,
        completedQuestions: [],
        isSubmitted: false,
        reviewMode: false,
        timeLeft: 0,
        timerStartedAt: null,
        elapsedTime: 0,
        isQuizStarted: false,
      }
    );
  };

  const initialProgress = getInitialProgressForTechLevel(null, null);

  // Individual question timing
  const questionTimesRef = useRef(initialProgress.questionTimes || {});
  const questionStartedAtRef = useRef(null);

  const [currentQuestion, setCurrentQuestion] = useState(
    initialProgress.currentQuestion || 0,
  );
  const [userAnswers, setUserAnswers] = useState(
    initialProgress.userAnswers || {},
  );
  // Question palette: remembers which questions the student has opened
  const [visitedQuestions, setVisitedQuestions] = useState(new Set());
  // Questions the student marked "for review" (purple in the palette)
  const [markedForReview, setMarkedForReview] = useState(new Set());
  const [showResults, setShowResults] = useState(
    initialProgress.showResults || false,
  );
  const [isLoggedIn, setIsLoggedIn] = useState(!!savedState);
  const [completedQuestions, setCompletedQuestions] = useState(
    new Set(initialProgress.completedQuestions || []),
  );
  const [progressByTech, setProgressByTech] = useState(
    savedState?.progressByTech || {},
  );

  // IMPORTANT: keep submission & review state per-level and mirrored to local state for quick checks
  const [isSubmitted, setIsSubmitted] = useState(
    initialProgress.isSubmitted || false,
  );
  const [reviewMode, setReviewMode] = useState(
    initialProgress.reviewMode || false,
  );

  // Sidebar responsive
  // NOTE: changed default breakpoint: sidebar is open by default on large screens >= 1024 (lg)
  const [isSidebarOpen, setIsSidebarOpen] = useState(
    // default open on larger screens (lg+), closed on md/tablet & mobile
    windowWidth >= 1024,
  );
  const asideRef = useRef(null);

  // Helpers
  const findFirstUnansweredIndex = (answersObj = {}, total = 0) => {
    for (let i = 0; i < total; i++) {
      if (answersObj[i] === undefined) return i;
    }
    return -1;
  };

  const findLastCompletedQuestion = (answersObj = {}, total = 0) => {
    for (let i = total - 1; i >= 0; i--) {
      if (answersObj[i] !== undefined) return i;
    }
    return -1;
  };

  const getTimeLimit = (tech, level) => {
    if (!tech || !level) return 0;

    const time = questionsData?.[tech]?.[level]?.timeLimit;

    return time ? time * 60 : 0;
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  // NEW: Format elapsed time for display (HH:MM:SS or MM:SS)
  const formatElapsedTime = (seconds) => {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
      return `${hours
        .toString()
        .padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs
          .toString()
          .padStart(2, "0")}`;
    }
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  const calculateElapsedTime = () => {
    if (!timerStartedAt) return elapsedTime;
    const now = Date.now();
    const elapsedSeconds = Math.floor((now - timerStartedAt) / 1000);
    return elapsedTime + elapsedSeconds;
  };

  // Persist helper: update progressByTech for a specific tech/level and save to localStorage immediately
  const persistProgressForLevel = (tech, level, levelProgress) => {
    if (!tech || !level) return;
    const updatedProgress = {
      ...progressByTech,
      [tech]: {
        ...(progressByTech[tech] || {}),
        [level]: {
          ...(progressByTech[tech]?.[level] || {}),
          ...levelProgress,
        },
      },
    };
    setProgressByTech(updatedProgress);

    // Save to localStorage
    try {
      const stateToSave = {
        currentTech: tech,
        currentLevel: level,
        progressByTech: updatedProgress,
        timestamp: new Date().toISOString(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    } catch (err) {
      console.error("Failed saving state:", err);
    }
  };

  const saveTimerState = () => {
    if (selectedTech && selectedLevel) {
      const currentElapsed = calculateElapsedTime();
      // Persist per-level immediately (so other levels remain untouched)
      persistProgressForLevel(selectedTech, selectedLevel, {
        currentQuestion,
        userAnswers,
        showResults,
        completedQuestions: Array.from(completedQuestions),
        isSubmitted,
        reviewMode,
        timeLeft,
        timerStartedAt: isTimerRunning ? Date.now() : null,
        elapsedTime: currentElapsed,
        isQuizStarted,
        questionTimes: questionTimesRef.current,
      });
    }
  };

  const startTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
    }

    if (isSubmitted || reviewMode) return;

    setIsTimerRunning(true);

    const startTime = Date.now();
    setTimerStartedAt(startTime);

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => Math.max(prev - 1, 0));
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    setIsTimerRunning(false);
    saveTimerState();
  };

  const resetTimer = () => {
    stopTimer();
    if (selectedLevel && !isSubmitted && !reviewMode && !showResults) {
      const fullTime = getTimeLimit(selectedTech, selectedLevel);
      setTimeLeft(fullTime);
      setTimerStartedAt(null);
      setElapsedTime(0);

      // Update progress immediately
      if (selectedTech && selectedLevel) {
        persistProgressForLevel(selectedTech, selectedLevel, {
          ...progressByTech[selectedTech]?.[selectedLevel],
          timeLeft: fullTime,
          timerStartedAt: null,
          elapsedTime: 0,
        });
      }
    }
  };
  // Single scoring function used by manual submit, time-up submit, and result UI.
  // MCQ answers are normalized to the same 0-based index used by the option buttons.
  const calculateFinalScore = (answers) => {
    const questions = getQuestions();
    let correct = 0;
    let wrong = 0;

    questions.forEach((q, index) => {
      const userAns = answers[index];

      if (
        userAns === undefined ||
        userAns === null ||
        userAns === -1 ||
        (typeof userAns === "string" && userAns.trim() === "")
      ) {
        return;
      }

      const isShortAnswer =
        q.type === "short" ||
        q.type === "short-answer" ||
        q.type === "shortAnswer" ||
        q.type === "short_answer" ||
        ((!q.options || q.options.length === 0) && q.answerText);

      if (isShortAnswer) {
        const correctText = String(q.answerText || q.correctAnswerText || "").trim();

        if (correctText && answersMatch(userAns, correctText)) {
          correct++;
        } else {
          wrong++;
        }
        return;
      }

      const normalizedUserIndex = Number(userAns);
      const normalizedCorrectIndex = Number(q.correctAnswer);

      if (
        Number.isInteger(normalizedUserIndex) &&
        Number.isInteger(normalizedCorrectIndex) &&
        normalizedCorrectIndex >= 0 &&
        normalizedUserIndex === normalizedCorrectIndex
      ) {
        correct++;
      } else {
        wrong++;
      }
    });

    return {
      correct,
      wrong,
      totalQuestions: questions.length,
    };
  };

  // The answers sent to the server: one entry per question, in order.
  // -1 means not attempted. The server does the marking.
  const buildAnswersPayload = (answersObj, qs) =>
    qs.map((_, i) => {
      const a = answersObj[i];
      return a === undefined || a === null ? -1 : a;
    });

  // Called with the server's reply after a successful submit: puts the correct
  // answers into the questions so the score and the review screen work.
  const applyAnswerReveal = (tech, level, reveal) => {
    if (!Array.isArray(reveal)) return;
    writeSavedReveal(tech, reveal);
    setQuestionsData((prev) => {
      const t = prev?.[tech];
      const l = t?.[level];
      if (!l) return prev;
      return {
        ...prev,
        [tech]: {
          ...t,
          [level]: {
            ...l,
            questions: l.questions.map((q, i) => withReveal(q, reveal[i])),
          },
        },
      };
    });
  };

  // Manage Time Up: Auto-submit quiz, calculate score, save result, and update UI state
  const handleTimeUp = async () => {
    if (!SHOW_TIMER) return; // timer is switched off
    // Another tab / device took over: this page must not submit.
    if (sessionLostRef.current) return;

    // 🛑 Step 1: Lock Redundancy - Ensure auto-submit ek hi baar trigger ho
    if (hasAutoSubmittedRef.current) return;
    hasAutoSubmittedRef.current = true;

    // Step 2: Stop UI Timer
    stopTimer();

    try {
      const questions = getQuestions();
      if (!questions || questions.length === 0) return;

      // 📝 Step 3: Preparation - Jo unanswered hain unhe -1 mark karo (Auto-submit behavior)
      let newAnswers = { ...userAnswers };
      questions.forEach((_, index) => {
        if (newAnswers[index] === undefined || newAnswers[index] === null) {
          newAnswers[index] = -1;
        }
      });

      setUserAnswers(newAnswers);

      // Time taken will be the full limit since time is up
      const finalElapsedTime = getTimeLimit(selectedTech, selectedLevel);

      // Finalize time spent on the current question
      if (questionStartedAtRef.current) {
        const now = Date.now();
        const currentQuestionTime = Math.max(
          0,
          Math.floor((now - questionStartedAtRef.current) / 1000),
        );

        questionTimesRef.current[currentQuestion] =
          (questionTimesRef.current[currentQuestion] || 0) +
          currentQuestionTime;

        questionStartedAtRef.current = null;
      }

      // Step 4: Calculate Final Score
      const finalScore = calculateFinalScore(newAnswers);
      const correct = finalScore.correct;
      const wrong = finalScore.wrong;
      const totalQuestions = finalScore.totalQuestions;
      const student = getStudentDetails();

      if (!student.name || !student.email || !student.phone) {
        console.error("TIME-UP SUBMIT BLOCKED: student details are missing.");
        setShowStudentDetailsModal(false);
        setShowResults(true);
        setIsSubmitted(true);
        setIsQuizStarted(false);
        stopCamera();
        return;
      }

      console.log("FINAL STUDENT DETAILS:", student);

      const savedResult = await request("/result/save-result", "POST", {
        answers: buildAnswersPayload(newAnswers, questions),
        testSessionId: TEST_SESSION_ID,
        studentName: student.name,
        email: student.email,
        phone: student.phone,
        grade: selectedTech,
        totalQuestions: totalQuestions,
        correct: correct,
        wrong: wrong,
        accuracy:
          totalQuestions > 0
            ? Math.round((correct / totalQuestions) * 100)
            : 0,
        timeTaken: finalElapsedTime,
        questionTimes: buildQuestionTimes(questions, questionTimesRef.current),
        startDate: new Date(),
        screenViolations: screenViolationCountRef.current,
        submissionReason: "time_up",
      });
      applyAnswerReveal(selectedTech, selectedLevel, savedResult?.answerReveal);

      // ✅ Step 6: Final UI State Update
      setIsSubmitted(true);
      setIsQuizStarted(false);
      setShowResults(true);
      setTimeLeft(0);
      setTimerStartedAt(null);
      setElapsedTime(finalElapsedTime);
      stopCamera();

      // 💾 Step 7: Persist State
      persistProgressForLevel(selectedTech, selectedLevel, {
        currentQuestion,
        userAnswers: newAnswers,
        showResults: true,
        completedQuestions: Array.from(completedQuestions),
        isSubmitted: true,
        reviewMode: false,
        timeLeft: 0,
        timerStartedAt: null,
        elapsedTime: finalElapsedTime,
        isQuizStarted: false,
        questionTimes: questionTimesRef.current,
        screenViolations: screenViolationCountRef.current,
      });
    } catch (err) {
      console.error("AUTO SUBMIT BACKEND ERROR:", err);
      // Even if API fails, we show results to user so they don't get stuck
      setShowResults(true);
      setIsSubmitted(true);
      setIsQuizStarted(false);
    }
  };

  // Actually start the quiz after student details are confirmed.
  const startQuizNow = async () => {
    autoSubmissionInProgressRef.current = false;
    hasAutoSubmittedRef.current = false;

    if (!selectedTech || !selectedLevel) return;

    screenViolationCountRef.current = 0;
    setScreenViolationCount(0);
    setShowNavigationWarning(false);
    proctoringActiveRef.current = false;
    proctoringEventCooldownRef.current = {};
    multiplePeopleIncidentRef.current = false;
    multiplePeopleWarningCountRef.current = 0;
    setMultiplePeopleWarningCount(0);
    setShowMultiplePeopleWarning(false);
    setMultiplePeopleWarningMessage("");
    proctoringSessionIdRef.current = null;

    const now = Date.now();
    const fullTime = getTimeLimit(selectedTech, selectedLevel);

    setIsQuizStarted(true);
    setTimeLeft(fullTime);
    setTimerStartedAt(now);
    setElapsedTime(0);
    questionTimesRef.current = {};
    questionStartedAtRef.current = now;
    setCurrentQuestion(0);
    setUserAnswers({});
    clearFlashSeen();
    clearTimedStarts();
    writePaceEntry(null); // a new test: the question-by-question clock starts fresh
    paceSubmitRef.current = false;
    setCompletedQuestions(new Set());
    setShowResults(false);
    setIsSubmitted(false);
    setReviewMode(false);

    persistProgressForLevel(selectedTech, selectedLevel, {
      currentQuestion: 0,
      userAnswers: {},
      showResults: false,
      completedQuestions: [],
      isSubmitted: false,
      reviewMode: false,
      timeLeft: fullTime,
      timerStartedAt: now,
      elapsedTime: 0,
      isQuizStarted: true,
      questionTimes: {},
      screenViolations: 0,
    });

    startTimer();

    // Wait for the actual video frame before taking the mandatory test_start photo.
    // This avoids the old race where the state had not rendered the <video> yet.
    const cameraReady = await waitForCameraReady(8000);
    if (!cameraReady) {
      setCameraError("Camera preview is not ready. Please check the webcam.");
      setProctoringStatus("Camera not ready");
      stopCamera();
      setIsQuizStarted(false);
      return;
    }

    await startProctoring();
  };

  // Start Quiz: login first, then collect name/email/mobile before timer starts.
  const handleStartQuiz = () => {
    if (
      isSubmitted ||
      autoSubmissionInProgressRef.current ||
      hasAutoSubmittedRef.current ||
      isStartingTest
    ) {
      return;
    }

    if (!isSignedIn) {
      setShowLoginModal(true);
      return;
    }

    if (!selectedTech || !selectedLevel) return;

    setCameraError("");
    setProctoringStatus("Ready");
    setProctoringConsent(false);
    selfieBlobRef.current = null;
    selfieFaceFracRef.current = 0;
    selfieDescriptorRef.current = null;
    setSelfieUrl("");

    setStudentInfo((prev) => ({
      name: prev.name || "",
      email: prev.email || "",
      phone: prev.phone || "",
    }));

    setShowStudentDetailsModal(true);
  };

  const confirmStudentDetails = async () => {
    if (isStartingTest) return;

    const student = getStudentDetails();

    if (!student.name || !student.email || !student.phone) {
      alert("Please enter your name, mobile number and email.");
      return;
    }

    if (!proctoringConsent) {
      alert("Please accept the camera and proctoring consent before starting the test.");
      return;
    }

    setIsStartingTest(true);
    setCameraError("");
    setProctoringStatus("Starting camera...");
    proctoringConsentAtRef.current = new Date().toISOString();

    try {
      // Full screen must be requested directly from the click (before any
      // waiting), otherwise the browser refuses it.
      if (isFullscreenSupported()) {
        const fullscreenStarted = await enterFullscreen();
        if (!fullscreenStarted) {
          setCameraError(
            "Full screen is required for this test. Please allow full screen and click Start Quiz again."
          );
          setProctoringStatus("Full screen required");
          return;
        }
      }

      const cameraStarted = await startCamera();
      if (!cameraStarted) {
        exitFullscreen();
        return;
      }

      setShowStudentDetailsModal(false);
      await startQuizNow();
    } finally {
      setIsStartingTest(false);
    }
  };

  // Screen 3 "Ready to Start" button.
  // Needs consent -> full screen + camera (must happen inside this click) ->
  // 4 second banner loading screen -> test opens and the timer starts.
  const handleReadyToStart = async () => {
    if (
      isSubmitted ||
      autoSubmissionInProgressRef.current ||
      hasAutoSubmittedRef.current ||
      isStartingTest
    ) {
      return;
    }

    if (!isSignedIn) {
      setShowLoginModal(true);
      return;
    }

    if (!selectedTech || !selectedLevel) return;

    const student = getStudentDetails();
    if (!student.name || !student.email || !student.phone) {
      alert("Please go back and enter your name, email and mobile number.");
      handleHomeClick();
      return;
    }

    if (!proctoringConsent) {
      setConsentError("Please tick the box to continue.");
      return;
    }
    setConsentError("");

    setIsStartingTest(true);
    setCameraError("");
    setProctoringStatus("Starting camera...");
    proctoringConsentAtRef.current = new Date().toISOString();

    try {
      if (isFullscreenSupported()) {
        const fullscreenStarted = await enterFullscreen();
        if (!fullscreenStarted) {
          setCameraError(
            "Full screen is required for this test. Please allow full screen and click Ready to Start again."
          );
          setProctoringStatus("Full screen required");
          return;
        }
      }

      const cameraStarted = await startCamera();
      if (!cameraStarted) {
        exitFullscreen();
        return;
      }

      // Some browsers leave full screen when the camera question appears.
      // The loading screen must only start while we are in full screen.
      if (isFullscreenSupported() && !getFullscreenElement()) {
        const backInFullscreen = await enterFullscreen();
        if (!backInFullscreen) {
          setCameraError(
            "Your camera is ready. Please click Ready to Start once more to continue in full screen."
          );
          setProctoringStatus("Camera ready");
          return;
        }
      }

      // Everything is ready: first the selfie (green circle), then the
      // banner loading screen.
      selfieBlobRef.current = null;
      selfieFaceFracRef.current = 0;
      selfieDescriptorRef.current = null;
      setSelfieUrl("");
      setShowSelfieStep(true);
    } finally {
      setIsStartingTest(false);
    }
  };

  // ---------- Selfie before the test ----------
  // Face boxes for the selfie screen (the same detector the test uses).
  const detectFacesForSelfie = async (video) => {
    const detector = await initializeFaceDetection();
    if (!detector || !video || !video.videoWidth) return null;
    const result = detector.detectForVideo(video, Date.now());
    return {
      vw: video.videoWidth,
      vh: video.videoHeight,
      faces: (result?.detections || []).map((d) => ({
        x: d.boundingBox?.originX ?? 0,
        y: d.boundingBox?.originY ?? 0,
        w: d.boundingBox?.width ?? 0,
        h: d.boundingBox?.height ?? 0,
        score: d.categories?.[0]?.score ?? 1,
      })),
    };
  };

  // The face "fingerprint" of the selfie (128 numbers, the picture is not
  // needed for this). Used later to check it is the same person.
  const prepareSelfieDescriptor = async (url) => {
    const api = await loadFaceApi();
    if (!api) return;
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    const found = await api
      .detectSingleFace(img, new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
      .withFaceLandmarks(true)
      .withFaceDescriptor();
    selfieDescriptorRef.current = found?.descriptor || null;
  };

  const handleSelfieDone = ({ blob, url, faceFrac }) => {
    selfieBlobRef.current = blob;
    selfieFaceFracRef.current = faceFrac || 0;
    selfieDescriptorRef.current = null;
    setSelfieUrl(url);
    prepareSelfieDescriptor(url).catch((error) => console.error("SELFIE FACE ERROR:", error));
    setShowSelfieStep(false);
    setShowStartLoading(true);
  };

  const handleSelfieBack = () => {
    setShowSelfieStep(false);
    stopCamera();
    exitFullscreen();
    setProctoringStatus("Ready");
  };

  // Called when the 4 second loading screen is finished.
  const finishStartLoading = async () => {
    // If full screen was lost while loading, go back to the instructions page
    // (no warning is counted) instead of opening the test outside full screen.
    if (isFullscreenSupported() && !getFullscreenElement()) {
      setShowStartLoading(false);
      setCameraError(
        "Please click Ready to Start again. The test must open in full screen."
      );
      return;
    }

    // The camera must still be on right before the test opens.
    if (!isCameraTrackLive(cameraStreamRef.current)) {
      setShowStartLoading(false);
      stopCamera();
      setCameraError(
        "Your camera is off. Please turn it on and click Ready to Start again."
      );
      return;
    }

    testGraceUntilRef.current = Math.max(testGraceUntilRef.current, Date.now() + 2500);
    cameraLostRef.current = false;
    setCameraLost(false);
    clearFocusLog();
    clearDeviceLog();
    // A new attempt: hide the correct answers again.
    clearSavedReveal(selectedTech);
    setQuestionsData((prev) => {
      const t = prev?.[selectedTech];
      const l = t?.[selectedLevel];
      if (!l) return prev;
      return {
        ...prev,
        [selectedTech]: {
          ...t,
          [selectedLevel]: { ...l, questions: l.questions.map(withoutReveal) },
        },
      };
    });
    freshStartRef.current = true; // tells the server this is a new attempt
    sessionLostRef.current = false;
    setSessionLost(false);
    const started = startQuizNow(); // sets isQuizStarted straight away
    setShowStartLoading(false);
    await started;
  };

  // Time
  useEffect(() => {
    if (timeLeft === 0 && isQuizStarted && !isSubmitted && !reviewMode) {
      handleTimeUp();
    }
  }, [timeLeft, isQuizStarted, isSubmitted, reviewMode]);

  // Show real data from db
  useEffect(() => {
    const loadQuizzes = async () => {
      try {
        const data = await request("/admin/quizzes/student");


        const formatted = {};
        const techList = [];

        data.forEach((q) => {
          // Admin quizzes are now created with Grade/Class, not Technology/Level.
          // Keep the existing Sidebar structure by treating each grade as a
          // selectable "technology" and using one internal default level.
          const grade = String(q.grade || "").trim();
          const tech = grade.toLowerCase();
          const level = "default";

          if (!tech) return;
          // Only the open class groups are shown to candidates.
          if (!isOpenForCandidate(grade)) return;

          if (!formatted[tech]) {
            formatted[tech] = {};

            const IconComponent = Target;

            const formatGradeName = (name) =>
              name
                .split(" ")
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                .join(" ");

            techList.push({
              id: tech,
              name: formatGradeName(grade),
              color: colorSchemes[tech?.toUpperCase()] || "",
              icon: IconComponent,
            });
          }

          formatted[tech][level] = {
            questions: Array.isArray(q.questions)
              ? q.questions.map((question) => {
                  // Normalize the answer stored by Dashboard/DB into the
                  // exact 0-based option index used by the Sidebar buttons.
                  const options = Array.isArray(question.options)
                    ? question.options
                    : [];

                  const optionLetters = ["A", "B", "C", "D"];
                  const rawAnswerKey = String(
                    question.answerKey ?? question.correctOption ?? ""
                  ).trim();
                  const rawAnswerText = String(
                    question.answerText ?? question.correctAnswer ?? ""
                  ).trim();

                  let correctIndex = -1;

                  // 1) A/B/C/D answer key
                  const answerLetter = rawAnswerKey.toUpperCase();
                  if (optionLetters.includes(answerLetter)) {
                    correctIndex = optionLetters.indexOf(answerLetter);
                  }

                  // 2) Numeric answer key: support both 0-based and 1-based
                  // formats so old/new quiz records both work.
                  if (correctIndex === -1 && /^\d+$/.test(rawAnswerKey)) {
                    const numericAnswer = Number(rawAnswerKey);
                    if (numericAnswer >= 0 && numericAnswer < options.length) {
                      correctIndex = numericAnswer;
                    } else if (
                      numericAnswer >= 1 &&
                      numericAnswer <= options.length
                    ) {
                      correctIndex = numericAnswer - 1;
                    }
                  }

                  // 3) If answerKey is missing/invalid, find the answer by
                  // matching the stored answer text against the option text.
                  if (correctIndex === -1 && rawAnswerText) {
                    const normalizedAnswerText = rawAnswerText
                      .toLowerCase()
                      .trim();

                    correctIndex = options.findIndex(
                      (option) =>
                        String(option).trim().toLowerCase() ===
                        normalizedAnswerText
                    );

                    // Also support a partial text match for older records.
                    if (correctIndex === -1) {
                      correctIndex = options.findIndex((option) => {
                        const normalizedOption = String(option)
                          .toLowerCase()
                          .trim();
                        return (
                          normalizedOption &&
                          (normalizedOption.includes(normalizedAnswerText) ||
                            normalizedAnswerText.includes(normalizedOption))
                        );
                      });
                    }
                  }

                  return {
                    ...question,
                    type: question.type || "mcq",
                    correctAnswer: correctIndex,
                    correctAnswerText: rawAnswerText,
                  };
                })
              : [],
            timeLimit: q.timeLimit,
          };
        });

        // If this student already submitted, bring back the correct answers
        // the server sent after the submit (for the review screen).
        const savedReveals = readSavedReveals();
        Object.keys(formatted).forEach((t) => {
          const r = savedReveals[t];
          const lvl = formatted[t].default;
          if (Array.isArray(r) && lvl && r.length === lvl.questions.length) {
            lvl.questions = lvl.questions.map((q, i) => withReveal(q, r[i]));
          }
        });

        setQuestionsData(formatted);
        // Inside the useEffect after the data.forEach loop
        setTechnologies(techList.reverse()); // ← add .reverse()
      } catch (err) {
        console.log("FETCH ERROR:", err);
      }
    };

    // The server only returns quizzes to signed-in users, so load them
    // once Clerk reports the user as signed in (and again after login).
    if (isSignedIn) loadQuizzes();
  }, [isSignedIn]);

  // The candidate does not choose a class: the open class group is picked
  // automatically as soon as its test has loaded.
  useEffect(() => {
    if (entryForm.group) return;
    const open = technologies.find((t) =>
      isOpenForCandidate(t.name)
    );
    if (open) setEntryForm((f) => ({ ...f, group: open.id }));
  }, [technologies, entryForm.group]);

  // Tell the server a student signed in (for the admin overview numbers).
  // The server counts it once per 30 minutes; a failure is ignored.
  // An empty object {} is sent on purpose: with no body the request carried the
  // text "null", which the server refused with 400 Bad Request.
  useEffect(() => {
    if (isSignedIn) {
      request("/analytics/signin", "POST", {}).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn]);

  // Persist to localStorage whenever relevant state changes (global progressByTech managed by persist helper)
  useEffect(() => {
    try {
      const stateToSave = {
        currentTech: selectedTech,
        currentLevel: selectedLevel,
        progressByTech: progressByTech,
        timestamp: new Date().toISOString(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    } catch (err) {
      console.error("Failed saving state:", err);
    }
  }, [selectedTech, selectedLevel, progressByTech]);

  // Initialize timer when level is selected or on refresh - ONLY if quiz was already started
  useEffect(() => {
    if (
      selectedLevel &&
      selectedTech &&
      !showResults &&
      !isSubmitted &&
      !reviewMode &&
      isQuizStarted
    ) {
      // Get saved progress for this tech/level
      const savedProgress = progressByTech[selectedTech]?.[selectedLevel];

      if (savedProgress) {
        const {
          timeLeft: savedTimeLeft,
          elapsedTime: savedElapsedTime,
          timerStartedAt: savedTimerStartedAt,
        } = savedProgress;

        if (savedTimerStartedAt && !isSubmitted && !reviewMode) {
          // Calculate actual time left considering elapsed time
          const totalTime = getTimeLimit(selectedTech, selectedLevel);
          const currentElapsed = savedElapsedTime || 0;
          const remainingTime = Math.max(totalTime - currentElapsed, 0);

          setTimeLeft(remainingTime);
          setElapsedTime(currentElapsed);

          if (remainingTime > 0 && !isSubmitted && !reviewMode) {
            // Resume timer from where it left off
            setTimerStartedAt(Date.now() - currentElapsed * 1000);
            questionTimesRef.current = savedProgress.questionTimes || {};
            if (!questionStartedAtRef.current) {
              questionStartedAtRef.current = Date.now();
            }
            startTimer();
          } else {
            // Time's up
            handleTimeUp();
          }
        } else {
          // Start fresh timer
          const fullTime = getTimeLimit(selectedTech, selectedLevel);
          setTimeLeft(fullTime);
          setTimerStartedAt(Date.now());
          setElapsedTime(0);
          questionTimesRef.current = {};
          questionStartedAtRef.current = Date.now();
          startTimer();
        }
      } else {
        // Start fresh timer
        const fullTime = getTimeLimit(selectedTech, selectedLevel);
        setTimeLeft(fullTime);
        setTimerStartedAt(Date.now());
        setElapsedTime(0);
        questionTimesRef.current = {};
        questionStartedAtRef.current = Date.now();
        startTimer();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLevel, selectedTech, isQuizStarted]);

  // Clean up timer and camera ONLY when Sidebar actually unmounts.
  // IMPORTANT: this must NOT depend on isTimerRunning. If it does, React runs
  // the cleanup whenever the timer state changes and the camera gets stopped
  // a few milliseconds/seconds after it starts.
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }
    };
  }, []);

  // Save timer state when component loses focus (user navigates away)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && isTimerRunning) {
        saveTimerState();
      }
    };

    const handleBeforeUnload = (e) => {
      if (isTimerRunning) {
        saveTimerState();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [
    isTimerRunning,
    selectedTech,
    selectedLevel,
    timeLeft,
    timerStartedAt,
    elapsedTime,
  ]);

  // Responsive sidebar open by default on lg+; also track window width
  useEffect(() => {
    const handleResize = () => {
      setWindowWidth(window.innerWidth);
      // change threshold to 1024 (lg) so tablet (md) behaves like mobile
      if (window.innerWidth >= 1024) setIsSidebarOpen(true);
      else setIsSidebarOpen(false);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Prevent background scroll when overlay shown on small & medium screens (now < 1024)
  useEffect(() => {
    // we'll hide body scroll when sidebar is open on widths < 1024 to prevent layout shift
    if (isSidebarOpen && windowWidth < 1024) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isSidebarOpen, windowWidth]);

  // Click outside to close sidebar (works on all sizes)
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (
        asideRef.current &&
        !asideRef.current.contains(e.target) &&
        isSidebarOpen &&
        // only close when screen is smaller than lg (so tablet+mobile) - keep normal desktop behaviour intact
        windowWidth < 1024
      ) {
        setIsSidebarOpen(false);
      }
    };

    const handleTouchStart = (e) => handleOutsideClick(e);

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleTouchStart);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleTouchStart);
    };
  }, [isSidebarOpen, windowWidth]);

  // Prevent background scroll when overlay shown on small screens
  useEffect(() => {
    if (windowWidth < 1024) {
      if (isSidebarOpen) document.body.style.overflow = "hidden";
      else document.body.style.overflow = "";
    }
    // don't clear here; separate overflow effect handles restoring
  }, [isSidebarOpen, windowWidth]);

  //  AutoSubmit when timeLeft reaches 0
  useEffect(() => {
    if (timeLeft === 0 && isQuizStarted && !isSubmitted && !reviewMode) {
      handleTimeUp();
    }
  }, [timeLeft, isQuizStarted, isSubmitted, reviewMode]);

  const toggleSidebar = () => setIsSidebarOpen((p) => !p);

  const handleLogout = () => {
    // Save current state before logging out
    saveTimerState();
    setIsLoggedIn(false);
  };

  const handleLogin = () => {
    const saved = loadSavedState();
    if (saved) {
      setProgressByTech(saved.progressByTech || {});

      if (saved.currentTech && saved.currentLevel) {
        setSelectedTech(saved.currentTech);
        setSelectedLevel(saved.currentLevel);

        const progress = saved.progressByTech?.[saved.currentTech]?.[
          saved.currentLevel
        ] || {
          currentQuestion: 0,
          userAnswers: {},
          showResults: false,
          completedQuestions: [],
          isSubmitted: false,
          reviewMode: false,
          timeLeft: 0,
          timerStartedAt: null,
          elapsedTime: 0,
          isQuizStarted: false,
          questionTimes: {},
        };

        setIsQuizStarted(false);

        const questions =
          questionsData?.[saved.currentTech]?.[saved.currentLevel] || [];
        const firstUnanswered = findFirstUnansweredIndex(
          progress.userAnswers || {},
          questions.length,
        );

        if (firstUnanswered >= 0) setCurrentQuestion(firstUnanswered);
        else setCurrentQuestion(progress.currentQuestion || 0);

        setUserAnswers(progress.userAnswers || {});
        setShowResults(progress.showResults || false);
        setCompletedQuestions(new Set(progress.completedQuestions || []));
        setIsSubmitted(progress.isSubmitted || false);
        setReviewMode(progress.reviewMode || false);
        setElapsedTime(progress.elapsedTime || 0);
        questionTimesRef.current = progress.questionTimes || {};

        // Never restart the timer automatically after reload/login.
        stopTimer();
        setTimeLeft(getTimeLimit(saved.currentTech, saved.currentLevel));
        setTimerStartedAt(null);
        questionStartedAtRef.current = null;
      }

      setIsLoggedIn(true);
    }
  };

  const getQuestions = (tech = selectedTech, level = selectedLevel) => {
    if (!tech || !level) return [];
    return questionsData[tech]?.[level]?.questions || [];
  };

  const getProgressForTechLevel = (techId, levelId) => {
    const progress = progressByTech?.[techId]?.[levelId];
    if (!progress || !progress.userAnswers) return { answered: 0, total: 0 };
    const questions = questionsData[techId]?.[levelId]?.questions || [];

    const answered = Object.keys(progress.userAnswers).filter(
      (key) =>
        progress.userAnswers[key] !== undefined &&
        progress.userAnswers[key] !== -1,
    ).length;
    return {
      answered,
      total: questions.length,
    };
  };

  const isTechLevelCompleted = (techId, levelId) => {
    const progress = progressByTech?.[techId]?.[levelId];
    if (!progress || !progress.userAnswers) return false;

    const questions = questionsData[techId]?.[levelId]?.questions || [];

    return questions.every(
      (_, index) =>
        progress.userAnswers[index] !== undefined &&
        progress.userAnswers[index] !== -1,
    );
  };

  const handleTechSelect = (techId) => {
    // Save current timer state before switching
    if (isTimerRunning) {
      saveTimerState();
    }

    if (selectedTech === techId) {
      setSelectedTech(null);
      setSelectedLevel(null);
      setCurrentQuestion(0);
      setUserAnswers({});
      setShowResults(false);
      setCompletedQuestions(new Set());
      setIsSubmitted(false);
      setReviewMode(false);
      setIsQuizStarted(false);
      setTimeLeft(0);
      setTimerStartedAt(null);
      setElapsedTime(0);
      questionTimesRef.current = {};
      questionStartedAtRef.current = null;
      stopTimer();
    } else {
      setSelectedTech(techId);
      setSelectedLevel(null);
      setCurrentQuestion(0);
      setUserAnswers({});
      setShowResults(false);
      setCompletedQuestions(new Set());
      setIsSubmitted(false);
      setReviewMode(false);
      setIsQuizStarted(false);
      setTimeLeft(0);
      setTimerStartedAt(null);
      setElapsedTime(0);
      questionTimesRef.current = {};
      questionStartedAtRef.current = null;
      stopTimer();
    }

    setTimeout(() => {
      const el = asideRef.current?.querySelector(`[data-tech="${techId}"]`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
  };

  const selectLevelFor = (techId, levelId) => {
    // Selecting a level always returns to Ready to Start. Never resume an
    // active quiz automatically from localStorage.
    if (isTimerRunning) {
      saveTimerState();
      stopTimer();
    }

    stopCamera();
    screenViolationCountRef.current = 0;
    setScreenViolationCount(0);
    setShowNavigationWarning(false);
    setCameraError("");
    setProctoringConsent(false);
    setProctoringStatus("Ready");

    setSelectedLevel(levelId);
    setIsQuizStarted(false);
    setReviewMode(false);

    // Testing mode: always start fresh, never restore an old submitted test.
    const progress = ALLOW_RETAKE_FOR_TESTING
      ? null
      : progressByTech?.[techId]?.[levelId];

    if (progress) {
      const questions = getQuestions(techId, levelId);
      const firstUnanswered = findFirstUnansweredIndex(
        progress.userAnswers || {},
        questions.length,
      );

      if (firstUnanswered >= 0) setCurrentQuestion(firstUnanswered);
      else setCurrentQuestion(progress.currentQuestion || 0);

      setUserAnswers(progress.userAnswers || {});
      setShowResults(progress.showResults || false);
      setCompletedQuestions(new Set(progress.completedQuestions || []));
      setIsSubmitted(progress.isSubmitted || false);
      setElapsedTime(progress.elapsedTime || 0);
      setTimeLeft(getTimeLimit(techId, levelId));
      setTimerStartedAt(null);
      questionTimesRef.current = progress.questionTimes || {};
      questionStartedAtRef.current = null;

      persistProgressForLevel(techId, levelId, {
        isQuizStarted: false,
        timerStartedAt: null,
      });
    } else {
      setCurrentQuestion(0);
      setUserAnswers({});
      setShowResults(false);
      setCompletedQuestions(new Set());
      setIsSubmitted(false);
      setReviewMode(false);
      setIsQuizStarted(false);
      setTimeLeft(getTimeLimit(techId, levelId));
      setTimerStartedAt(null);
      setElapsedTime(0);
      questionTimesRef.current = {};
      questionStartedAtRef.current = null;
    }

    if (windowWidth < 1024) setIsSidebarOpen(false);
  };

  const handleLevelSelect = (levelId) => selectLevelFor(selectedTech, levelId);

  // New entry flow: the student picks one of the class groups on the entry
  // form and goes straight to that group's "Ready to Start" screen.
  const selectGroupAndContinue = (groupId) => {
    if (isTimerRunning) {
      saveTimerState();
      stopTimer();
    }
    // Tell the server which class this student chose (used for the
    // "signed in for this class" numbers in the admin Overview).
    request("/analytics/class-chosen", "POST", { grade: groupId }).catch(() => {});
    setSelectedTech(groupId);
    selectLevelFor(groupId, "default");
  };

  const handleEntrySubmit = (e) => {
    if (e && e.preventDefault) e.preventDefault();

    const name = String(entryForm.name || "").trim();
    const email = String(entryForm.email || "").trim();
    const phone = String(entryForm.phone || "").trim();
    const phoneDigits = phone.replace(/\D/g, "");

    const errors = {};
    if (name.length < 2) errors.name = "Please enter your full name";
    if (!/^\S+@\S+\.\S+$/.test(email))
      errors.email = "Please enter a valid email address";
    if (phoneDigits.length < 10 || phoneDigits.length > 15)
      errors.phone = "Please enter a valid mobile number (at least 10 digits)";
    if (!entryForm.group)
      errors.group =
        "This test is not available yet. Please try again in a moment or contact your coordinator.";
    else if (!technologies.some((t) => t.id === entryForm.group))
      errors.group =
        "This test is not available yet. Please try again in a moment or contact your coordinator.";

    setEntryErrors(errors);
    if (Object.keys(errors).length > 0) return;

    // Sign-in is still required. The typed details stay in the form.
    if (!isSignedIn) {
      openSignIn();
      return;
    }

    setStudentInfo({ name, email, phone });
    selectGroupAndContinue(entryForm.group);
  };

  // idx = which question gets the answer. On a screen with several parts,
  // each part has its own box and passes its own position.
  const handleShortAnswerChange = (answer, idx = currentQuestion) => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;
    if (paceLocked(idx)) return; // closed question of a paced test

    const newAnswers = {
      ...userAnswers,
      [idx]: answer,
    };

    setUserAnswers(newAnswers);

    const newCompleted = new Set(completedQuestions);
    if (String(answer).trim() !== "") {
      newCompleted.add(idx);
    } else {
      newCompleted.delete(idx);
    }

    setCompletedQuestions(newCompleted);

    persistProgressForLevel(selectedTech, selectedLevel, {
      ...progressByTech[selectedTech]?.[selectedLevel],
      userAnswers: newAnswers,
      completedQuestions: Array.from(newCompleted),
      questionTimes: questionTimesRef.current,
    });
  };

  const handleAnswerSelect = (answerIndex, idx = currentQuestion) => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;
    if (paceLocked(idx)) return; // closed question of a paced test

    const newAnswers = {
      ...userAnswers,
      [idx]: answerIndex,
    };

    setUserAnswers(newAnswers);

    const newCompleted = new Set(completedQuestions);
    newCompleted.add(idx);
    setCompletedQuestions(newCompleted);

    // ✅ REALTIME UPDATE (IMPORTANT)
    persistProgressForLevel(selectedTech, selectedLevel, {
      ...progressByTech[selectedTech]?.[selectedLevel],
      userAnswers: newAnswers,
      completedQuestions: Array.from(newCompleted),
      questionTimes: questionTimesRef.current,
    });
  };

  // Question palette: mark the open question as visited; clear when no test is running
  useEffect(() => {
    if (!isQuizStarted || isSubmitted) {
      setVisitedQuestions((prev) => (prev.size === 0 ? prev : new Set()));
      setMarkedForReview((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }
    // The first question of the open screen stands for the whole screen.
    const openScreen = buildScreens(getQuestions()).find((sc) =>
      sc.includes(currentQuestion),
    );
    const screenFirst = openScreen ? openScreen[0] : currentQuestion;
    setVisitedQuestions((prev) => {
      if (prev.has(screenFirst)) return prev;
      const next = new Set(prev);
      next.add(screenFirst);
      return next;
    });
  }, [isQuizStarted, isSubmitted, currentQuestion]);

  const toggleMarkForReview = () => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;
    const openScreen = buildScreens(getQuestions()).find((sc) =>
      sc.includes(currentQuestion),
    );
    const screenFirst = openScreen ? openScreen[0] : currentQuestion;
    setMarkedForReview((prev) => {
      const next = new Set(prev);
      if (next.has(screenFirst)) next.delete(screenFirst);
      else next.add(screenFirst);
      return next;
    });
  };

  // Previous / Next move from SCREEN to screen. A screen can hold several
  // questions that belong together (same group in the CSV).
  const handleQuestionNavigation = (direction) => {
    if (!isQuizStarted && !reviewMode) return;

    // Paced test (every question has its own time): its own rules
    if (isPaced && !isSubmitted && !reviewMode) {
      paceNavigate(direction);
      return;
    }

    const navScreens = buildScreens(getQuestions());
    const screenNow = Math.max(
      0,
      navScreens.findIndex((sc) => sc.includes(currentQuestion)),
    );
    const targetScreen =
      direction === "prev"
        ? navScreens[screenNow - 1]
        : direction === "next"
          ? navScreens[screenNow + 1]
          : undefined;
    const targetIndex = targetScreen ? targetScreen[0] : undefined;

    // Review/submitted mode does not track question time
    if (isSubmitted || reviewMode) {
      if (targetIndex !== undefined) setCurrentQuestion(targetIndex);
      return;
    }

    // Save time spent on current question
    if (questionStartedAtRef.current) {
      const now = Date.now();
      const timeSpent = Math.max(
        0,
        Math.floor((now - questionStartedAtRef.current) / 1000),
      );

      questionTimesRef.current[currentQuestion] =
        (questionTimesRef.current[currentQuestion] || 0) + timeSpent;
    }

    if (targetIndex !== undefined) {
      setCurrentQuestion(targetIndex);
      questionStartedAtRef.current = Date.now();
    }

    // Persist latest timing immediately
    persistProgressForLevel(selectedTech, selectedLevel, {
      currentQuestion: targetIndex !== undefined ? targetIndex : currentQuestion,
      questionTimes: questionTimesRef.current,
    });
  };

  const handleDirectQuestionClick = (questionIndex) => {
    if (!isQuizStarted && !reviewMode) return;

    if (isSubmitted || reviewMode) {
      setCurrentQuestion(questionIndex);
      return;
    }

    if (questionIndex === currentQuestion) return;

    // Paced test: questions that have not opened yet stay shut
    if (isPaced && questionIndex > paceLive) return;

    // Save time spent on current question
    if (questionStartedAtRef.current) {
      const now = Date.now();
      const timeSpent = Math.max(
        0,
        Math.floor((now - questionStartedAtRef.current) / 1000),
      );

      questionTimesRef.current[currentQuestion] =
        (questionTimesRef.current[currentQuestion] || 0) + timeSpent;
    }

    setCurrentQuestion(questionIndex);
    questionStartedAtRef.current = Date.now();

    persistProgressForLevel(selectedTech, selectedLevel, {
      currentQuestion: questionIndex,
      questionTimes: questionTimesRef.current,
    });
  };

  const calculateScore = () => {
    const finalScore = calculateFinalScore(userAnswers);
    const unattempted = getQuestions().filter((_, index) => {
      const answer = userAnswers[index];
      return (
        answer === undefined ||
        answer === null ||
        answer === -1 ||
        (typeof answer === "string" && answer.trim() === "")
      );
    }).length;

    const percentage =
      finalScore.totalQuestions > 0
        ? Math.round((finalScore.correct / finalScore.totalQuestions) * 100)
        : 0;

    return {
      correct: finalScore.correct,
      incorrect: finalScore.wrong,
      unattempted,
      total: finalScore.totalQuestions,
      percentage,
    };
  };
  const handleSubmitQuiz = () => {
    if (!isQuizStarted && !reviewMode) return;

    // already submitted → just show results
    if (isSubmitted) {
      setShowResults(true);
      setReviewMode(false);
      return;
    }

    // open professional modal instead of window.confirm
    setShowSubmitModal(true);
  };
  // if (isSubmitted) return null;

  // While the test runs: check the camera every 2 seconds (backup in case the
  // browser does not send a "camera stopped" event).
  useEffect(() => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;
    const id = setInterval(() => {
      if (!proctoringActiveRef.current) return;

      // 1) camera unplugged / off
      if (!cameraLostRef.current && !isCameraTrackLive(cameraStreamRef.current)) {
        markCameraLost("Camera is not sending video");
        return;
      }

      // 2) camera covered / shutter closed (picture is black).
      // Not checked while this tab is hidden: the browser may freeze the picture.
      if (document.hidden) return;
      const m = measureCameraFrame();
      if (!m) return;
      const looksCovered = isCoveredFrame(m);
      const looksUncovered = isClearFrame(m);

      if (!cameraLostRef.current) {
        coveredStrikesRef.current = looksCovered ? coveredStrikesRef.current + 1 : 0;
        // 3 checks in a row (about 4.5 seconds) so a blink or a dark moment is ignored
        if (coveredStrikesRef.current >= 3) {
          markCameraLost(
            "Camera is covered or the camera shutter is closed (picture is black)",
            "covered",
          );
        }
      } else if (cameraLostKindRef.current === "covered") {
        uncoveredStrikesRef.current = looksUncovered ? uncoveredStrikesRef.current + 1 : 0;
        if (uncoveredStrikesRef.current >= 2) markCameraBack();
      }
    }, 1500);
    return () => clearInterval(id);
  }, [isQuizStarted, isSubmitted, reviewMode]);

  // Camera lost: keep trying to switch it on again.
  useEffect(() => {
    if (!cameraLost || cameraLostKind !== "stopped") return;
    const id = setInterval(() => {
      restartCameraAfterLoss();
    }, 3000);
    return () => clearInterval(id);
  }, [cameraLost, cameraLostKind]);

  // Test ended or left: forget any "camera lost" state.
  useEffect(() => {
    if (!isQuizStarted || isSubmitted) {
      cameraLostRef.current = false;
      coveredStrikesRef.current = 0;
      uncoveredStrikesRef.current = 0;
      setCameraLost(false);
    }
  }, [isQuizStarted, isSubmitted]);

  // ---------- Screen & device log (extra screen, camera / mic changes) ----------
  const deviceLogKey = () => `deviceLog:${selectedTech}:${selectedLevel}`;

  const saveDeviceLog = () => {
    try {
      localStorage.setItem(
        deviceLogKey(),
        JSON.stringify({
          events: deviceEventsRef.current,
          extraScreenAtStart: extraScreenAtStartRef.current,
          blockedCount: blockedCountRef.current,
        }),
      );
    } catch {
      /* storage may be blocked - the log still stays in memory */
    }
  };

  const clearDeviceLog = () => {
    deviceEventsRef.current = [];
    extraScreenAtStartRef.current = null;
    blockedCountRef.current = 0;
    blockedTypeCountsRef.current = {};
    setBlockedNotice("");
    setShowExtraScreenWarning(false);
    setDeviceWarning("");
    try {
      localStorage.removeItem(deviceLogKey());
    } catch {
      /* ignore */
    }
  };

  // Events that also get an evidence photo from the webcam.
  const PHOTO_EVENT_TYPES = [
    "extra_screen_at_start",
    "extra_screen_connected",
    "camera_added",
    "mic_added",
    "speaker_added",
    "earphone_connected",
    "earphone_at_start",
    "different_person",
    "phone_detected",
    "book_detected",
    "voice_detected",
    "gamepad_connected",
    "copy_attempt",
    "cut_attempt",
    "paste_attempt",
    "right_click",
    "key_blocked",
    "print_screen",
    "screenshot_attempt",
    "no_face",
  ];

  const addDeviceEvent = (type, detail = "") => {
    deviceEventsRef.current.push({
      at: new Date().toISOString(),
      type,
      detail: String(detail || "").slice(0, 120),
    });
    saveDeviceLog();
    if (PHOTO_EVENT_TYPES.includes(type)) {
      recordProctoringEvent(type).catch(() => {});
    }
  };

  useEffect(() => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;

    // Test was reloaded: continue the earlier log
    if (deviceEventsRef.current.length === 0 && extraScreenAtStartRef.current === null) {
      try {
        const saved = JSON.parse(localStorage.getItem(deviceLogKey()) || "null");
        if (saved && Array.isArray(saved.events)) {
          deviceEventsRef.current = saved.events;
          extraScreenAtStartRef.current = saved.extraScreenAtStart || null;
          blockedCountRef.current = Number(saved.blockedCount) || 0;
        }
      } catch {
        /* ignore */
      }
    }

    const cleanups = [];

    // 1) Extra screen (Chrome / Edge only). Mirrored screens cannot be seen.
    const scr = window.screen;
    if (typeof scr?.isExtended === "boolean") {
      let lastExtended = scr.isExtended;

      if (extraScreenAtStartRef.current === null) {
        extraScreenAtStartRef.current = lastExtended ? "yes" : "no";
        saveDeviceLog();
        if (lastExtended) {
          addDeviceEvent("extra_screen_at_start", "Second screen found when the test started");
          setShowExtraScreenWarning(true);
        }
      } else if (lastExtended) {
        setShowExtraScreenWarning(true);
      }

      const onScreenChange = () => {
        const nowExtended = scr.isExtended;
        if (nowExtended === lastExtended) return;
        lastExtended = nowExtended;
        if (nowExtended) {
          addDeviceEvent("extra_screen_connected", "Second screen connected during the test");
          setShowExtraScreenWarning(true);
        } else {
          addDeviceEvent("extra_screen_removed", "Second screen removed");
          setShowExtraScreenWarning(false);
        }
      };

      if (scr.addEventListener) scr.addEventListener("change", onScreenChange);
      const pollId = setInterval(onScreenChange, 5000); // backup in case the event is missed
      cleanups.push(() => {
        if (scr.removeEventListener) scr.removeEventListener("change", onScreenChange);
        clearInterval(pollId);
      });
    } else if (extraScreenAtStartRef.current === null) {
      extraScreenAtStartRef.current = "unknown"; // this browser cannot tell
      saveDeviceLog();
    }

    // 2) Camera / microphone plugged in or removed
    const media = navigator.mediaDevices;
    if (media && media.enumerateDevices && media.addEventListener) {
      const readDevices = async () => {
        const list = await media.enumerateDevices();
        const toMap = (kind) => {
          const map = {};
          list
            .filter((d) => d.kind === kind)
            .forEach((d, i) => {
              map[d.deviceId || `${kind}-${i}`] = d.label || kind;
            });
          return map;
        };
        return {
          cams: toMap("videoinput"),
          mics: toMap("audioinput"),
          spks: toMap("audiooutput"),
        };
      };

      let known = null;
      readDevices().then((d) => { known = d; }).catch(() => {});

      const onDeviceChange = async () => {
        try {
          const now = await readDevices();
          if (!known) { known = now; return; }
          // Before the microphone is allowed, the browser hides real device ids.
          // If our list still has those placeholder ids, just take the new list
          // as the starting point (nothing was really plugged in).
          const hasPlaceholderIds = (group) =>
            Object.keys(group).some((k) => /^(videoinput|audioinput|audiooutput)-\d+$/.test(k));
          if (
            hasPlaceholderIds(known.cams) ||
            hasPlaceholderIds(known.mics) ||
            hasPlaceholderIds(known.spks || {})
          ) {
            known = now;
            return;
          }

          const EARPHONE_PATTERN =
            /bluetooth|airpods|buds|earbud|earphone|headphone|headset|hands-?free|wh-1000|wf-1000|\bpods\b/i;
          const diff = (before, after, addedType, removedType, what) => {
            Object.keys(after).forEach((id) => {
              if (!(id in before)) {
                const label = after[id];
                if (
                  (addedType === "mic_added" || addedType === "speaker_added") &&
                  EARPHONE_PATTERN.test(label)
                ) {
                  // Earphones are not allowed. One earphone shows up as 2 devices
                  // (speaker + mic), so it is logged only once.
                  if (Date.now() - lastEarphoneAtRef.current > 5000) {
                    lastEarphoneAtRef.current = Date.now();
                    addDeviceEvent("earphone_connected", label);
                    // Strict rule: connecting earphones counts like leaving the
                    // test screen. 3 warnings, then the 4th submits the test.
                    const used = registerScreenViolation("earphone");
                    setDeviceWarning(
                      used >= MAX_SCREEN_VIOLATIONS
                        ? "Earphones, headphones and headsets are not allowed. You have used all your warnings, so your test is being submitted."
                        : `Earphones, headphones and headsets are not allowed during the test. Please remove them now. This is warning ${used} of ${MAX_SCREEN_VIOLATIONS - 1}. ${afterWarningText(used, MAX_SCREEN_VIOLATIONS - 1)}`
                    );
                  }
                  return;
                }
                addDeviceEvent(addedType, label);
                setDeviceWarning(
                  `A new ${what} was connected to this computer. Please remove it and use only this computer for the test. This has been recorded.`
                );
              }
            });
            Object.keys(before).forEach((id) => {
              if (!(id in after)) addDeviceEvent(removedType, before[id]);
            });
          };
          diff(known.cams, now.cams, "camera_added", "camera_removed", "camera");
          diff(known.mics, now.mics, "mic_added", "mic_removed", "microphone");
          diff(known.spks || {}, now.spks || {}, "speaker_added", "speaker_removed", "speaker or headphone");
          known = now;
        } catch {
          /* ignore */
        }
      };

      media.addEventListener("devicechange", onDeviceChange);
      cleanups.push(() => media.removeEventListener("devicechange", onDeviceChange));

      // Bluetooth earphones that were already connected when the test began.
      // Wait a few seconds: device names are visible only after the mic is allowed.
      const startCheckId = setTimeout(async () => {
        try {
          const list = await media.enumerateDevices();
          const found = list.find(
            (d) =>
              (d.kind === "audiooutput" || d.kind === "audioinput") &&
              /bluetooth|airpods|buds|earbud|hands-?free/i.test(d.label || "")
          );
          if (found) {
            addDeviceEvent("earphone_at_start", found.label);
            setDeviceWarning(
              "Earphones or a Bluetooth headset are connected. They are not allowed during the test. Please disconnect them. This has been recorded."
            );
          }
        } catch {
          /* ignore */
        }
      }, 6000);
      cleanups.push(() => clearTimeout(startCheckId));
    }

    // 3) Game controller / gamepad (browser only tells us after a button is pressed)
    const onPadIn = (e) => {
      addDeviceEvent("gamepad_connected", e?.gamepad?.id || "Game controller");
      setDeviceWarning(
        "A game controller was connected to this computer. Please remove it and use only this computer for the test. This has been recorded."
      );
    };
    const onPadOut = (e) => addDeviceEvent("gamepad_removed", e?.gamepad?.id || "Game controller");
    window.addEventListener("gamepadconnected", onPadIn);
    window.addEventListener("gamepaddisconnected", onPadOut);
    cleanups.push(() => {
      window.removeEventListener("gamepadconnected", onPadIn);
      window.removeEventListener("gamepaddisconnected", onPadOut);
    });

    return () => cleanups.forEach((fn) => fn());
  }, [isQuizStarted, isSubmitted, reviewMode]);

  // ---------- Screenshot keys ----------
  // The browser cannot block a screenshot, but it can see the key press.
  // 1st to 3rd time: warning only, the test keeps running.
  // 4th time: the test is submitted automatically.
  const handleScreenshotAttempt = async (detail) => {
    if (hasAutoSubmittedRef.current || autoSubmissionInProgressRef.current) return;

    // One key press can fire keydown + keyup (and Win+Shift+S fires repeatedly
    // while held). Count it only once.
    const now = Date.now();
    if (now - lastScreenshotAtRef.current < 2500) return;
    lastScreenshotAtRef.current = now;

    const count = screenshotCountRef.current + 1;
    screenshotCountRef.current = count;
    addDeviceEvent("screenshot_attempt", `${detail} (time ${count})`);

    if (count <= MAX_SCREENSHOT_WARNINGS) {
      setScreenshotNotice({
        final: false,
        text: `You are taking a screenshot and this has been recorded. This is warning ${count} of ${MAX_SCREENSHOT_WARNINGS}. ${afterWarningText(count, MAX_SCREENSHOT_WARNINGS)}`,
      });
      return;
    }

    // One time more than the allowed warnings: lock everything and submit
    hasAutoSubmittedRef.current = true;
    autoSubmissionInProgressRef.current = true;
    setShowNavigationWarning(false);
    setShowStudentDetailsModal(false);
    setShowSubmitModal(false);
    setDeviceWarning("");
    setScreenshotNotice({
      final: true,
      text: "You took a screenshot again. This has been recorded. Your test is being submitted automatically.",
    });

    try {
      await captureProctoringSnapshot("screenshot_attempt");
    } catch {
      /* the photo never stops the submit */
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (confirmSubmitRef.current) {
      await confirmSubmitRef.current("screenshot_attempt");
    }
  };

  // Returns a short name if this key press is a screenshot / screen-recording shortcut.
  const getScreenshotShortcut = (e) => {
    const key = String(e.key || "");
    const code = String(e.code || "");
    const lower = key.toLowerCase();

    if (key === "PrintScreen" || key === "Snapshot" || code === "PrintScreen") {
      if (e.metaKey) return "Windows + Print Screen";
      if (e.altKey) return "Alt + Print Screen";
      return "Print Screen key";
    }
    // Windows Snipping Tool
    if (e.metaKey && e.shiftKey && (lower === "s" || code === "KeyS")) {
      return "Win/Cmd + Shift + S (Snipping Tool)";
    }
    // Mac: Cmd+Shift+3 / 4 / 5 / 6 (with or without Ctrl)
    if (e.metaKey && e.shiftKey && ["Digit3", "Digit4", "Digit5", "Digit6"].includes(code)) {
      return `Mac screenshot (Cmd + Shift + ${code.slice(-1)})`;
    }
    // Windows Game Bar recording
    if (e.metaKey && e.altKey && (lower === "r" || code === "KeyR")) {
      return "Win + Alt + R (screen recording)";
    }
    return null;
  };

  // ---------- Blocked actions during the test (copy / paste / right-click / shortcut keys) ----------
  // Every attempt is counted. The first 20 of each kind are also logged with the time.
  const recordBlockedAction = (type, detail = "") => {
    blockedCountRef.current += 1;
    const seen = (blockedTypeCountsRef.current[type] || 0) + 1;
    blockedTypeCountsRef.current[type] = seen;
    if (seen <= 20) addDeviceEvent(type, detail);
    else saveDeviceLog();

    setBlockedNotice(
      "Copy, paste, right-click and shortcut keys are turned off during the test. This attempt was recorded."
    );
    if (blockedNoticeTimerRef.current) clearTimeout(blockedNoticeTimerRef.current);
    blockedNoticeTimerRef.current = setTimeout(() => setBlockedNotice(""), 3500);
  };

  useEffect(() => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;

    // No text selection on the page (typing in the answer box still works)
    const style = document.createElement("style");
    style.setAttribute("data-test-lock", "true");
    style.textContent =
      "body.test-locked *:not(input):not(textarea){-webkit-user-select:none;user-select:none;}" +
      "body.test-locked input,body.test-locked textarea{-webkit-user-select:text;user-select:text;}";
    document.head.appendChild(style);
    document.body.classList.add("test-locked");

    const block = (e, type, detail) => {
      e.preventDefault();
      e.stopPropagation();
      recordBlockedAction(type, detail);
    };

    const onCopy = (e) => block(e, "copy_attempt", "Copy");
    const onCut = (e) => block(e, "cut_attempt", "Cut");
    const onPaste = (e) => block(e, "paste_attempt", "Paste");
    const onContextMenu = (e) => block(e, "right_click", "Right-click");
    const onDragStart = (e) => e.preventDefault();

    const isWindows = /win/i.test(navigator.platform || "");
    let winDownAt = 0;
    let winBlurSeenAt = 0;
    const onWindowBlur = () => {
      winBlurSeenAt = Date.now();
    };
    window.addEventListener("blur", onWindowBlur);

    const onKeyDown = (e) => {
      const key = String(e.key || "");
      const lower = key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;

      // Console help: shows which keys the browser really receives.
      if (e.metaKey || key === "Meta" || key === "PrintScreen") {
        console.log("PROCTOR KEY DOWN", key, e.code, { meta: e.metaKey, shift: e.shiftKey, alt: e.altKey });
      }

      // Windows: the browser often never sees the key after the Windows key
      // (Win+Print Screen, Win+Shift+S are taken by Windows first).
      if (isWindows && key === "Meta" && !e.repeat) {
        winDownAt = Date.now();
      }
      if (isWindows && key === "Shift" && e.metaKey) {
        e.preventDefault();
        handleScreenshotAttempt("Windows + Shift (Snipping Tool shortcut)");
        return;
      }

      // Screenshot keys: 3 warnings, the 4th time submits
      const shot = getScreenshotShortcut(e);
      if (shot) {
        e.preventDefault();
        e.stopPropagation();
        handleScreenshotAttempt(shot);
        return;
      }

      // Developer tools
      if (key === "F12") return block(e, "key_blocked", "F12");
      if (ctrl && e.shiftKey && ["i", "j", "c"].includes(lower)) {
        return block(e, "key_blocked", `Ctrl+Shift+${lower.toUpperCase()}`);
      }
      if (ctrl && lower === "u") return block(e, "key_blocked", "Ctrl+U");

      // Copy / paste / cut, print, save
      if (ctrl && ["c", "v", "x", "p", "s"].includes(lower)) {
        // copy, cut and paste are normally caught by their own event below
        // (so they are not counted twice); the keys are stopped here too.
        if (["c", "v", "x"].includes(lower)) {
          e.preventDefault();
          e.stopPropagation();
          return; // the copy / cut / paste event is logged by its own handler
        }
        return block(e, "key_blocked", `Ctrl+${lower.toUpperCase()}`);
      }
    };

    const onKeyUp = (e) => {
      if (e.metaKey || e.key === "Meta" || e.key === "PrintScreen") {
        console.log("PROCTOR KEY UP", e.key, e.code);
      }

      // Windows key was held and released, and the page did NOT lose focus
      // afterwards (a plain Windows key press opens the Start menu and takes
      // the focus away). So it was used together with another key, which
      // Windows swallowed: for example Windows + Print Screen.
      if (isWindows && e.key === "Meta" && winDownAt) {
        const downAt = winDownAt;
        winDownAt = 0;
        if (Date.now() - downAt < 4000) {
          const releasedAt = Date.now();
          setTimeout(() => {
            if (winBlurSeenAt < releasedAt - 50 && document.hasFocus()) {
              handleScreenshotAttempt("Windows key + another key (for example Win + Print Screen)");
            }
          }, 700);
        }
      }

      const shot = getScreenshotShortcut(e);
      if (shot) {
        handleScreenshotAttempt(shot);
        // clears what PrintScreen copied (works in most browsers)
        try {
          navigator.clipboard?.writeText("");
        } catch {
          /* ignore */
        }
      }
    };

    document.addEventListener("copy", onCopy, true);
    document.addEventListener("cut", onCut, true);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    document.addEventListener("dragstart", onDragStart, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keyup", onKeyUp, true);

    return () => {
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("cut", onCut, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      document.removeEventListener("dragstart", onDragStart, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onWindowBlur);
      document.body.classList.remove("test-locked");
      style.remove();
    };
  }, [isQuizStarted, isSubmitted, reviewMode]);

  // ---------- Focus-loss log (tab switch / window blur) ----------
  const focusLogKey = () => `focusLog:${selectedTech}:${selectedLevel}`;

  const saveFocusLog = () => {
    try {
      localStorage.setItem(focusLogKey(), JSON.stringify(focusLossEventsRef.current));
    } catch {
      /* storage may be blocked - the log still stays in memory */
    }
  };

  const clearFocusLog = () => {
    focusLossEventsRef.current = [];
    focusEpisodeRef.current = null;
    try {
      localStorage.removeItem(focusLogKey());
    } catch {
      /* ignore */
    }
  };

  // The student came back (or the test ended): close the open "away" record.
  const closeFocusEpisode = () => {
    const ep = focusEpisodeRef.current;
    if (!ep) return;
    const now = Date.now();
    ep.returnedAt = new Date(now).toISOString();
    ep.secondsAway = Math.max(0, Math.round((now - Date.parse(ep.leftAt)) / 1000));
    focusEpisodeRef.current = null;
    saveFocusLog();
  };

  // The student left the tab / window: open a new "away" record.
  // A tab switch fires BOTH blur and visibilitychange, so it is counted once.
  const openFocusEpisode = (trigger) => {
    if (Date.now() < testGraceUntilRef.current) return; // test is just opening
    const ep = focusEpisodeRef.current;
    if (ep) {
      if (trigger === "hidden") ep.reason = "tab_switch";
      return;
    }
    const entry = {
      leftAt: new Date().toISOString(),
      returnedAt: null,
      secondsAway: 0,
      // "tab_switch" = tab hidden / another tab or app in front
      // "window_blur" = clicked another window but this tab stayed visible
      reason: trigger === "hidden" ? "tab_switch" : "window_blur",
    };
    focusLossEventsRef.current.push(entry);
    focusEpisodeRef.current = entry;
    saveFocusLog();
  };

  useEffect(() => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;

    // Test was reloaded: continue the earlier log
    if (focusLossEventsRef.current.length === 0) {
      try {
        const saved = JSON.parse(localStorage.getItem(focusLogKey()) || "[]");
        if (Array.isArray(saved)) focusLossEventsRef.current = saved;
      } catch {
        /* ignore */
      }
    }

    const onVisibility = () => {
      if (document.hidden) openFocusEpisode("hidden");
      else closeFocusEpisode();
    };
    const onBlur = () => openFocusEpisode("blur");
    const onFocus = () => closeFocusEpisode();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, [isQuizStarted, isSubmitted, reviewMode]);

  const confirmSubmit = async (submissionReason = "manual") => {
    // React passes the click event when a handler is used directly. Never allow
    // that event object to become submissionReason because it contains circular
    // React/DOM references and cannot be JSON.stringify-ed.
    if (typeof submissionReason !== "string") {
      submissionReason = "manual";
    }

    // Lock all automatic submission paths so the student-details or normal
    // submit modal can never reopen during an automatic violation submission.
    const isScreenAutoSubmit = submissionReason === "screen_navigation";
    const isMultiplePeopleAutoSubmit = submissionReason === "multiple_people";
    const isForbiddenObjectAutoSubmit = submissionReason === "forbidden_object";
    const isScreenshotAutoSubmit = submissionReason === "screenshot_attempt";
    const isNoPersonAutoSubmit = submissionReason === "no_person";
    const isVoiceAutoSubmit = submissionReason === "voice_detected";
    const isProctoringAutoSubmit =
      isScreenAutoSubmit ||
      isMultiplePeopleAutoSubmit ||
      isForbiddenObjectAutoSubmit ||
      isScreenshotAutoSubmit ||
      isNoPersonAutoSubmit ||
      isVoiceAutoSubmit;

    if (isProctoringAutoSubmit) {
      autoSubmissionInProgressRef.current = true;
      hasAutoSubmittedRef.current = true;
      setShowNavigationWarning(false);
      setShowStudentDetailsModal(false);
      setShowSubmitModal(false);
    }

    if (isSubmitted && !isProctoringAutoSubmit) return;

    // Another tab / device took over: this page must not submit.
    if (sessionLostRef.current) return;

    // 🛑 Step 1: Security Guard - Agar user login nahi hai toh hit nahi hone dena
    if (!isSignedIn) {
      setShowSubmitModal(false); // Modal band karo
      openSignIn(); // Clerk login popup dikhao
      return;
    }

    try {
      // 🛑 Step 2: Validation - Check karo questions load huye hain ya nahi
      const questions = getQuestions();
      if (!questions || questions.length === 0) {
        console.error("No questions found to submit.");
        return;
      }

      // 📝 Step 3: Answers Preparation - Jo attempt nahi huye unhe -1 mark karo
      let newAnswers = { ...userAnswers };
      questions.forEach((_, index) => {
        if (newAnswers[index] === undefined || newAnswers[index] === null) {
          newAnswers[index] = -1;
        }
      });

      // Step 4: Logic - Timer stop karo aur total time calculate karo
      stopTimer();
      const finalElapsedTime = calculateElapsedTime();

      // Finalize time spent on current question
      if (questionStartedAtRef.current) {
        const now = Date.now();
        const currentQuestionTime = Math.max(
          0,
          Math.floor((now - questionStartedAtRef.current) / 1000),
        );

        questionTimesRef.current[currentQuestion] =
          (questionTimesRef.current[currentQuestion] || 0) +
          currentQuestionTime;

        questionStartedAtRef.current = null;
      }

      // Step 5: Calculate Final Score
      const finalScore = calculateFinalScore(newAnswers);
      const correct = finalScore.correct;
      const wrong = finalScore.wrong;
      const totalQuestions = finalScore.totalQuestions;
      const student = getStudentDetails();

      if (!student.name || !student.email || !student.phone) {
        if (isProctoringAutoSubmit) {
          console.error(
            "PROCTORING AUTO-SUBMIT: student details are missing; showing results locally."
          );
          setShowStudentDetailsModal(false);
          setShowSubmitModal(false);
          setShowResults(true);
          setIsSubmitted(true);
          setIsQuizStarted(false);
          stopCamera();
          return;
        }

        setShowStudentDetailsModal(true);
        return;
      }

      // Close any open "away" record and prepare the focus-loss log
      closeFocusEpisode();
      const focusEvents = focusLossEventsRef.current.slice(0, 200).map((e) => ({
        leftAt: e.leftAt,
        returnedAt: e.returnedAt,
        secondsAway: e.secondsAway || 0,
        reason: e.reason,
      }));

      // 🚀 Step 6: Backend Call
      const savedResult = await request("/result/save-result", "POST", {
        answers: buildAnswersPayload(newAnswers, questions),
        testSessionId: TEST_SESSION_ID,
        focusLossCount: focusLossEventsRef.current.length,
        focusLossSeconds: focusEvents.reduce((t, e) => t + (e.secondsAway || 0), 0),
        focusLossEvents: focusEvents,
        extraScreenAtStart: extraScreenAtStartRef.current || "unknown",
        deviceEventCount: deviceEventsRef.current.length,
        blockedActionCount: blockedCountRef.current,
        deviceEvents: deviceEventsRef.current.slice(0, 200),
        studentName: student.name,
        email: student.email,
        phone: student.phone,
        grade: selectedTech,
        totalQuestions: totalQuestions,
        correct: correct,
        wrong: wrong,
        accuracy:
          totalQuestions > 0
            ? Math.round((correct / totalQuestions) * 100)
            : 0,
        timeTaken: finalElapsedTime,
        questionTimes: buildQuestionTimes(questions, questionTimesRef.current),
        startDate: new Date(),
        screenViolations: screenViolationCountRef.current,
        submissionReason,
      });

      applyAnswerReveal(selectedTech, selectedLevel, savedResult?.answerReveal);
      clearFocusLog(); // saved on the server now
      clearDeviceLog();

      // ✅ Step 7: UI Update - Quiz state ko results screen par le jao
      setUserAnswers(newAnswers); // Final marked answers set karo
      setShowResults(true);
      setIsSubmitted(true);
      setIsQuizStarted(false);
      setTimeLeft(0);
      setElapsedTime(finalElapsedTime);
      setShowSubmitModal(false); // Confirmation modal band karo
      setShowNavigationWarning(false);
      setShowStudentDetailsModal(false);
      stopCamera();

      // 💾 Step 8: Persistence - LocalStorage mein progress save karo taaki refresh par result na jaye
      persistProgressForLevel(selectedTech, selectedLevel, {
        currentQuestion,
        userAnswers: newAnswers,
        showResults: true,
        completedQuestions: Array.from(completedQuestions),
        isSubmitted: true,
        reviewMode: false,
        timeLeft: 0,
        timerStartedAt: null,
        elapsedTime: finalElapsedTime,
        isQuizStarted: false,
        questionTimes: questionTimesRef.current,
        screenViolations: screenViolationCountRef.current,
      });
    } catch (err) {
      // Error handling - Axios error log dikhayega
      console.error("MANUAL SUBMIT ERROR:", err);
      setShowStudentDetailsModal(false);
      setShowNavigationWarning(false);
      setShowSubmitModal(false);
      if (isProctoringAutoSubmit) {
        setShowResults(true);
        setIsSubmitted(true);
        setIsQuizStarted(false);
        stopCamera();
        return;
      }
      alert(err.message || "Failed to submit quiz. Please try again.");
    }
  };

  // Keep the newest confirmSubmit available to the event listeners below.
  confirmSubmitRef.current = confirmSubmit;

  // ---------------------------------------------------------------
  // ONE TEST SESSION PER STUDENT
  // The FIRST tab / device keeps the test. A second tab / device is stopped by
  // the screen "Test is already open somewhere else".
  // ---------------------------------------------------------------
  const claimTestSession = async () => {
    try {
      const fresh = freshStartRef.current;
      freshStartRef.current = false;
      const r = await request("/result/session/claim", "POST", {
        sessionId: TEST_SESSION_ID,
        grade: selectedTech,
        fresh,
      });
      if (r && r.active === false) {
        // The test is already open in another tab / device: this one stays blocked.
        freshStartRef.current = fresh || freshStartRef.current;
        sessionLostRef.current = true;
        setSessionLost(true);
        return;
      }
      sessionLostRef.current = false;
      setSessionLost(false);
    } catch (err) {
      // No internet or server problem: do not stop the test because of this.
      console.log("SESSION CLAIM ERROR:", err);
    }
  };

  useEffect(() => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;

    claimTestSession();

    const id = setInterval(async () => {
      try {
        const r = await request("/result/session/heartbeat", "POST", {
          sessionId: TEST_SESSION_ID,
          grade: selectedTech,
        });
        if (r && r.active === false) {
          sessionLostRef.current = true;
          setSessionLost(true);
        }
      } catch {
        /* a failed check never stops the test */
      }
    }, 15000);

    return () => clearInterval(id);
  }, [isQuizStarted, isSubmitted, reviewMode]);

  // Counts one screen violation (tab switch, window switch or leaving full
  // screen). The first 3 warn, the 4th automatically submits the test.
  const registerScreenViolation = (source) => {
    // A blocked second tab must not count violations or submit the test.
    if (sessionLostRef.current) return screenViolationCountRef.current;

    // Nothing is counted while the test is just opening.
    if (Date.now() < testGraceUntilRef.current) {
      return screenViolationCountRef.current;
    }

    // One real action (for example switching tab while in full screen) can
    // fire two browser events. Count it only once.
    const now = Date.now();
    if (now - lastScreenViolationAtRef.current < 2000) {
      return screenViolationCountRef.current;
    }
    lastScreenViolationAtRef.current = now;

    const nextCount = screenViolationCountRef.current + 1;
    screenViolationCountRef.current = nextCount;
    setScreenViolationCount(nextCount);

    // Save the latest progress immediately.
    saveTimerState();

    // Evidence photo of this violation (taken before an automatic submit can
    // switch the camera off). The photo is never waited for.
    if (proctoringActiveRef.current && eventPhotoCountRef.current < MAX_EVENT_PHOTOS) {
      eventPhotoCountRef.current += 1;
      captureProctoringSnapshot("screen_violation").catch(() => {});
    }

    if (nextCount >= MAX_SCREEN_VIOLATIONS) {
      hasAutoSubmittedRef.current = true;
      autoSubmissionInProgressRef.current = true;
      setShowNavigationWarning(false);
      setShowFullscreenPrompt(false);
      setShowStudentDetailsModal(false);
      setShowSubmitModal(false);
      if (confirmSubmitRef.current) confirmSubmitRef.current("screen_navigation");
    } else if (source === "visibility") {
      setShowNavigationWarning(true);
    }

    return nextCount;
  };

  // Anti-navigation: first 3 exits warn, 4th exit auto-submits the test.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.hidden &&
        isQuizStarted &&
        !isSubmitted &&
        !reviewMode &&
        !hasAutoSubmittedRef.current
      ) {
        registerScreenViolation("visibility");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isQuizStarted, isSubmitted, reviewMode]);

  // Full screen rule: leaving full screen during the test is a violation and
  // shows a blocking "Return to Full Screen" screen.
  useEffect(() => {
    if (!isFullscreenSupported()) return;

    const handleFullscreenChange = () => {
      // Back in full screen: remove the blocking screen.
      if (getFullscreenElement()) {
        setShowFullscreenPrompt(false);
        return;
      }

      const testIsActive =
        isQuizStarted &&
        !isSubmitted &&
        !reviewMode &&
        !hasAutoSubmittedRef.current;

      if (!testIsActive) return;

      setShowNavigationWarning(false);
      setShowFullscreenPrompt(true);
      registerScreenViolation("fullscreen");
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, [isQuizStarted, isSubmitted, reviewMode]);

  // Start / end of the test: block if the test is not in full screen, and
  // leave full screen again once the test is over.
  useEffect(() => {
    if (!isFullscreenSupported()) return;

    if (isQuizStarted && !isSubmitted && !reviewMode) {
      if (!getFullscreenElement()) setShowFullscreenPrompt(true);
    } else {
      setShowFullscreenPrompt(false);
      exitFullscreen();
    }
  }, [isQuizStarted, isSubmitted, reviewMode]);

  // FIXED: Handle Review Mode properly
  const handleReviewMode = () => {
    const questions = getQuestions();

    if (!questions.length) return;

    setCurrentQuestion(0); // FIRST reset index

    setReviewMode(true);
    setShowResults(false);

    questionStartedAtRef.current = null;
    stopTimer();
  };

  const resetQuiz = () => {
    const questions = getQuestions();
    const lastCompleted = findLastCompletedQuestionLocal();
    if (lastCompleted >= 0 && lastCompleted + 1 < questions.length)
      setCurrentQuestion(lastCompleted + 1);
    else setCurrentQuestion(0);
    setShowResults(false);
    setReviewMode(false);

    if (!isSubmitted) {
      resetTimer();
      questionStartedAtRef.current = Date.now();
      startTimer();
    }
  };

  const findLastCompletedQuestionLocal = () => {
    const questions = getQuestions();
    for (let i = questions.length - 1; i >= 0; i--) {
      if (userAnswers[i] !== undefined) return i;
    }
    return -1;
  };

  const restartQuiz = () => {
    if (!selectedTech || !selectedLevel) return;

    setShowRestartModal(true);
  };

  const confirmRestart = () => {
    stopCamera();
    screenViolationCountRef.current = 0;
    setScreenViolationCount(0);
    setShowNavigationWarning(false);

    // Stop and clear current timer
    stopTimer();

    // Reset all quiz states
    setCurrentQuestion(0);
    setUserAnswers({});
    setShowResults(false);
    setCompletedQuestions(new Set());
    setIsSubmitted(false);
    setReviewMode(false);
    setIsQuizStarted(false);

    // Reset timer states with fresh start
    const fullTime = getTimeLimit(selectedTech, selectedLevel);
    setTimeLeft(fullTime);
    setTimerStartedAt(Date.now());
    setElapsedTime(0);
    questionTimesRef.current = {};
    questionStartedAtRef.current = null;

    // Don't start timer automatically - wait for user to click Start Quiz
    // Update progressByTech immediately for this level
    if (selectedTech && selectedLevel) {
      persistProgressForLevel(selectedTech, selectedLevel, {
        currentQuestion: 0,
        userAnswers: {},
        showResults: false,
        completedQuestions: [],
        isSubmitted: false,
        reviewMode: false,
        timeLeft: fullTime,
        timerStartedAt: Date.now(),
        elapsedTime: 0,
        isQuizStarted: false,
        questionTimes: {},
      });
    }
  };

  const clearAllProgress = () => {
    if (
      window.confirm(
        "Are you sure you want to clear ALL progress?\n\nThis will delete all saved quiz data for all technologies and levels.",
      )
    ) {
      localStorage.removeItem(STORAGE_KEY);
      setSelectedTech(null);
      setSelectedLevel(null);
      setCurrentQuestion(0);
      setUserAnswers({});
      setShowResults(false);
      setCompletedQuestions(new Set());
      setIsSubmitted(false);
      setReviewMode(false);
      setIsQuizStarted(false);
      setProgressByTech({});
      setTimeLeft(0);
      setTimerStartedAt(null);
      setElapsedTime(0);
      questionTimesRef.current = {};
      questionStartedAtRef.current = null;
      stopTimer();
      setIsLoggedIn(false);
    }
  };

  const questions = getQuestions();
  const currentQ = questions[currentQuestion];

  // ---------------------------------------------------------------
  // PACED TEST
  // When EVERY question has its own time (Question_Seconds in the CSV) the
  // test runs question by question:
  //  - the open question has its own countdown; at zero the next one opens
  //  - "Next" before zero closes the question; the time left is dropped
  //  - a closed question can be looked at (Previous / palette) but its answer
  //    cannot be changed, and questions that have not opened stay shut
  //  - the end time is kept in the browser, so a refresh gives no extra time
  // Tests without Question_Seconds work exactly as before.
  // ---------------------------------------------------------------
  const isPaced =
    questions.length > 0 &&
    questions.every((q) => Number(q && q.questionSeconds) > 0) &&
    buildScreens(questions).length === questions.length;
  const paceSecondsList = questions.map((q) =>
    Math.max(1, Math.round(Number(q && q.questionSeconds) || 0)),
  );

  const PACE_KEY = `techPace_${user?.id || "guest"}`;
  const readPaceStore = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || "{}") || {};
    } catch {
      return {};
    }
  };
  const [paceStore, setPaceStore] = useState(() => readPaceStore(PACE_KEY));
  const [paceNow, setPaceNow] = useState(Date.now());
  const paceSubmitRef = useRef(false);
  const paceEntryRef = useRef(null);
  const paceWriteRef = useRef(null);
  const paceLastTickRef = useRef(0);
  const paceShownRef = useRef(-1);

  useEffect(() => {
    setPaceStore(readPaceStore(PACE_KEY));
  }, [PACE_KEY]);

  // entry = { live: number of the open question, endsAt: time it closes }
  const writePaceEntry = (entry) => {
    setPaceStore((prev) => {
      const next = { ...prev };
      if (entry) next[selectedTech] = entry;
      else delete next[selectedTech];
      try {
        localStorage.setItem(PACE_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked - the clock still works in this session */
      }
      return next;
    });
  };

  const paceEntry = isPaced ? paceStore[selectedTech] : null;
  paceEntryRef.current = paceEntry;
  paceWriteRef.current = writePaceEntry;
  const paceLive = paceEntry
    ? Math.min(Math.max(0, Number(paceEntry.live) || 0), questions.length - 1)
    : 0;
  const paceActive =
    isPaced && isQuizStarted && !isSubmitted && !reviewMode && !!paceEntry;
  const paceLeftMs = paceActive ? Math.max(0, paceEntry.endsAt - paceNow) : 0;
  const paceLeftSec = Math.ceil(paceLeftMs / 1000);
  const paceLocked = (qi) =>
    isPaced && isQuizStarted && !isSubmitted && !reviewMode && qi !== paceLive;

  // Adds the time spent so far to the question that was on screen
  const paceBookTime = () => {
    if (questionStartedAtRef.current) {
      const spent = Math.max(
        0,
        Math.floor((Date.now() - questionStartedAtRef.current) / 1000),
      );
      questionTimesRef.current[currentQuestion] =
        (questionTimesRef.current[currentQuestion] || 0) + spent;
    }
    questionStartedAtRef.current = Date.now();
  };

  // Previous / Next of a paced test
  const paceNavigate = (direction) => {
    const last = questions.length - 1;
    let target = currentQuestion;
    if (direction === "prev") {
      target = Math.max(0, currentQuestion - 1);
    } else if (direction === "next") {
      if (currentQuestion < paceLive) {
        target = currentQuestion + 1; // still looking at closed questions
      } else if (currentQuestion === paceLive && paceLive < last) {
        // close the open question now: its leftover time is dropped
        target = paceLive + 1;
        writePaceEntry({
          live: target,
          endsAt: Date.now() + paceSecondsList[target] * 1000,
        });
      }
    }
    if (target === currentQuestion) return;
    paceBookTime();
    setCurrentQuestion(target);
    persistProgressForLevel(selectedTech, selectedLevel, {
      currentQuestion: target,
      questionTimes: questionTimesRef.current,
    });
  };

  // keep the clock ticking.
  // Lag-proof: if the screen froze (slow laptop, busy camera check) the
  // frozen time is added back to the question, so lag never eats a question.
  // The screen is redrawn only when the shown second changes (not 4x a second),
  // which keeps typing smooth.
  useEffect(() => {
    if (!paceActive) return undefined;
    paceLastTickRef.current = Date.now();
    paceShownRef.current = -1;
    setPaceNow(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      const gap = now - paceLastTickRef.current;
      paceLastTickRef.current = now;
      const entry = paceEntryRef.current;
      if (!entry) return;
      let endsAt = entry.endsAt;
      const frozen = gap > 1200;
      if (frozen) {
        endsAt += Math.min(gap - 250, 30000); // give the frozen time back
        paceWriteRef.current({ live: entry.live, endsAt });
      }
      const leftSec = Math.ceil(Math.max(0, endsAt - now) / 1000);
      if (frozen || leftSec !== paceShownRef.current || now >= endsAt) {
        paceShownRef.current = leftSec;
        setPaceNow(now);
      }
    }, 250);
    return () => clearInterval(id);
  }, [paceActive]);

  // test is running but no clock saved (for example an older session):
  // open the question the student is on
  useEffect(() => {
    if (!isPaced || !isQuizStarted || isSubmitted || reviewMode || paceEntry) return;
    const live = Math.min(Math.max(0, currentQuestion), questions.length - 1);
    writePaceEntry({ live, endsAt: Date.now() + paceSecondsList[live] * 1000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaced, isQuizStarted, isSubmitted, reviewMode, paceEntry]);

  // time of the open question is over: open the next one (also catches up
  // when the student was away); after the last question the test is submitted
  useEffect(() => {
    if (!paceActive || paceNow < paceEntry.endsAt) return;
    let live = paceEntry.live;
    let endsAt = paceEntry.endsAt;
    while (paceNow >= endsAt) {
      if (live >= questions.length - 1) {
        if (!paceSubmitRef.current) {
          paceSubmitRef.current = true;
          handleTimeUp();
        }
        return;
      }
      live += 1;
      endsAt += paceSecondsList[live] * 1000;
    }
    paceBookTime();
    writePaceEntry({ live, endsAt });
    setCurrentQuestion(live);
    persistProgressForLevel(selectedTech, selectedLevel, {
      currentQuestion: live,
      questionTimes: questionTimesRef.current,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paceNow, paceActive]);

  // never show a question that has not opened yet (for example after a refresh)
  useEffect(() => {
    if (paceActive && currentQuestion > paceLive) setCurrentQuestion(paceLive);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paceActive, paceLive, currentQuestion]);

  // the test is over: forget the question clock
  useEffect(() => {
    if (isPaced && isSubmitted && paceEntry) writePaceEntry(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaced, isSubmitted, paceEntry]);

  // put the cursor in the answer box of the open question
  useEffect(() => {
    if (!paceActive) return;
    const el = document.getElementById(`sm-answer-${currentQuestion}`);
    if (el && !el.disabled) el.focus();
  }, [paceActive, currentQuestion]);

  // The screen that is open now. A screen shows one question, or several
  // parts that belong together (same group in the CSV).
  const screens = buildScreens(questions);
  const currentScreenIdx = Math.max(
    0,
    screens.findIndex((sc) => sc.includes(currentQuestion)),
  );
  const currentScreen = screens[currentScreenIdx] || [currentQuestion];
  const isGroupedScreen = currentScreen.length > 1;
  const screenKey = currentScreen[0];
  const groupHeading =
    currentScreen
      .map((qi) => questions[qi])
      .find((q) => q && String(q.groupText || "").trim())?.groupText || "";

  // Pictures. A picture used by several parts of one screen is shown once
  // (under the heading); a picture used by one part is shown inside that part.
  const imageOf = (qi) => String(questions[qi]?.image || "").trim();
  const imageUseCount = {};
  currentScreen.forEach((qi) => {
    const u = imageOf(qi);
    if (u) imageUseCount[u] = (imageUseCount[u] || 0) + 1;
  });
  // Timed challenge: the longest time set on any question of this screen.
  const timedSecs = Math.max(
    0,
    ...currentScreen.map((qi) => Number(questions[qi]?.timedSeconds) || 0),
  );
  const timedId = `${selectedTech}:${questions[currentScreen[0]]?._id || currentScreen[0]}`;
  const screenImages = isGroupedScreen
    ? Object.keys(imageUseCount).filter((u) => imageUseCount[u] > 1)
    : [imageOf(currentQuestion)].filter(Boolean);

  const score = calculateScore();
  const getPerformanceStatus = () => {
    if (score.percentage >= 90)
      return {
        text: "Outstanding!",
        color: "bg-gradient-to-r from-amber-100 to-amber-50",
        icon: <Sparkles className="text-amber-600" />,
        textColor: "text-amber-800",
      };
    if (score.percentage >= 75)
      return {
        text: "Excellent!",
        color: "bg-gradient-to-r from-indigo-100 to-violet-50",
        icon: <Trophy className="text-indigo-600" />,
        textColor: "text-indigo-800",
      };
    if (score.percentage >= 60)
      return {
        text: "Good Job!",
        color: "bg-gradient-to-r from-emerald-100 to-teal-50",
        icon: <Award className="text-emerald-600" />,
        textColor: "text-emerald-800",
      };
    return {
      text: "Keep Practicing",
      color: "bg-gradient-to-r from-gray-100 to-gray-50",
      icon: <BookOpen className="text-gray-600" />,
      textColor: "text-gray-800",
    };
  };

  const performance = getPerformanceStatus();

  // Get time color based on remaining time
  const timeColor = getTimeColor(
    timeLeft,
    getTimeLimit(selectedTech, selectedLevel),
    isSubmitted,
    reviewMode,
  );

  // Get question status
  const getQuestionStatus = (index) => {
    const question = questions[index];

    if (!question) return "unattempted";

    const answer = userAnswers[index];

    if (answer === undefined || answer === -1) {
      return "unattempted";
    }

    const isShortAnswer =
      question.type === "short" ||
      question.type === "short-answer" ||
      question.type === "shortAnswer" ||
      question.type === "short_answer" ||
      ((!question.options || question.options.length === 0) &&
        question.answerText);

    if (isShortAnswer) {
      const correctText = String(
        question.answerText || question.correctAnswer || ""
      ).trim();
      return answersMatch(answer, correctText) ? "correct" : "incorrect";
    }

    if (answer === question.correctAnswer) {
      return "correct";
    }

    return "incorrect";
  };

  // Get answer feedback for current question
  const getAnswerFeedback = () => {
    if (!currentQ) return null;

    const userAnswer = userAnswers[currentQuestion];
    const isCorrect = userAnswer === currentQ.correctAnswer;
    const isUnattempted = userAnswer === undefined || userAnswer === -1;

    return {
      userAnswer,
      isCorrect,
      isUnattempted,
      correctAnswer: currentQ.correctAnswer,
      explanation:
        currentQ.explanation ||
        `The correct answer is option ${currentQ.correctAnswer + 1}`,
    };
  };

  const answerFeedback = getAnswerFeedback();

  // ---- Fill-in-the-blank questions -------------------------------------
  // A question whose text has two or more blanks written as ___
  // (for example "2 + 2 + 2 = ___ groups of ___ = ___") shows a small box
  // INSIDE the sentence for every blank, so the child types straight into
  // the blank. The boxes are saved as one answer in the order of the blanks
  // ("3, 2, 6"); the correct answer in the CSV is written the same way.
  const blankCountOf = (q) =>
    Array.isArray(q?.flashItems) && q.flashItems.length > 0
      ? 0
      : (String(q?.question || "").match(/_{2,}/g) || []).length;

  const blankValuesOf = (qi) => {
    const n = blankCountOf(questions[qi]);
    const parts = String(userAnswers[qi] ?? "").split(",");
    return Array.from({ length: n }, (_, bi) => (parts[bi] ?? "").trim());
  };

  const changeBlank = (qi, bi, text) => {
    const next = blankValuesOf(qi);
    next[bi] = String(text).replace(/[,;]/g, "").trim();
    handleShortAnswerChange(
      next.every((v) => v === "") ? "" : next.join(", "),
      qi,
    );
  };

  // The question line. A normal question is just its text; a fill-in-the-blank
  // question is its text with a box in place of every ___ .
  const renderQuestionText = (qi) => {
    const q = questions[qi];
    const text = String(q?.question ?? "");
    if (blankCountOf(q) < 2) return <StackedText text={text} />;
    const values = blankValuesOf(qi);
    const locked = !isQuizStarted || isSubmitted || reviewMode;
    let bi = -1;
    return text.split(/(_{2,})/).map((piece, pi) => {
      if (!/^_{2,}$/.test(piece)) return <span key={pi}>{piece}</span>;
      bi += 1;
      const idx = bi;
      return (
        <input
          key={pi}
          type="text"
          id={`sm-answer-${qi}-${idx}`}
          name={`sm-answer-${qi}-${idx}`}
          aria-label={`Blank ${idx + 1}`}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-autocomplete="none"
          data-lpignore="true"
          data-1p-ignore="true"
          inputMode="decimal"
          value={values[idx]}
          onChange={(e) => changeBlank(qi, idx, e.target.value)}
          disabled={locked}
          placeholder="?"
          className="mx-1.5 inline-block w-16 rounded-lg border-2 border-indigo-300 bg-white px-1 py-0.5 text-center align-middle text-lg font-bold text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-100"
        />
      );
    });
  };

  // One answer area: a text box (short answer) or the option buttons (MCQ).
  // qi = the question position. On a screen with several parts this is called
  // once for each part, so every part has its own box.
  const renderAnswerBody = (qi) => {
    const q = questions[qi];
    if (!q) return null;

    const isShortAnswer =
      q.type === "short" ||
      q.type === "short-answer" ||
      q.type === "shortAnswer" ||
      q.type === "short_answer" ||
      ((!q.options || q.options.length === 0) && q.answerText);

    if (isShortAnswer) {
      const currentAnswer = String(userAnswers[qi] ?? "");
      const shortCorrectAll = String(q.answerText || q.correctAnswer || "").trim();
      const shortCorrect = showAcceptedAnswer(shortCorrectAll);
      const shortIsCorrect =
        currentAnswer.trim() !== "" && answersMatch(currentAnswer, shortCorrectAll);

      const blankCount = blankCountOf(q);

      const answerBox = (
        <div className="w-full space-y-3">
          {blankCount >= 2 ? (
            <p className="text-sm font-semibold text-slate-600">
              Type a number in every empty box above.
            </p>
          ) : (
            <label className="block text-sm font-semibold text-slate-700">
              Your Answer
            </label>
          )}
          {blankCount >= 2 ? null : (
          <input
            type="text"
            id={`sm-answer-${qi}`}
            name={`sm-answer-${qi}`}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-autocomplete="none"
            data-lpignore="true"
            data-1p-ignore="true"
            value={currentAnswer}
            onChange={(e) => handleShortAnswerChange(e.target.value, qi)}
            disabled={!isQuizStarted || isSubmitted || reviewMode || paceLocked(qi)}
            placeholder="Enter your answer..."
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-100 disabled:cursor-not-allowed"
          />
          )}

          {reviewMode && (
            <div className={`rounded-lg px-4 py-3 text-sm ${shortIsCorrect ? "bg-emerald-50 text-emerald-700" : currentAnswer.trim() ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>
              {shortIsCorrect
                ? "✓ Correct Answer"
                : currentAnswer.trim()
                  ? `✗ Incorrect. Correct answer: ${shortCorrect}`
                  : `Correct answer: ${shortCorrect}`}
            </div>
          )}
        </div>
      );

      // Memory question: show the flash numbers first, then the answer box.
      const flashList = Array.isArray(q.flashItems) ? q.flashItems : [];
      if (flashList.length > 0) {
        const flashId = `${selectedTech}:${q._id || qi}`;
        return (
          <FlashCards
            items={flashList}
            seconds={q.flashSeconds}
            seen={!!flashSeen[flashId]}
            disabled={!isQuizStarted}
            locked={isSubmitted || reviewMode}
            onStart={() => markFlashSeen(flashId)}
          >
            {answerBox}
          </FlashCards>
        );
      }

      return answerBox;
    }

    return (
      <div className={sidebarStyles.optionsContainer}>
        {q.options?.map((option, index) => {
          const isSelected = userAnswers[qi] === index;
          const isCorrect = index === q.correctAnswer;
          const showFeedback = reviewMode || isSubmitted;

          const optionStyle = getOptionButtonStyle(
            isSelected,
            isCorrect,
            showFeedback,
            index,
            q.correctAnswer,
          );

          return (
            <button
              key={index}
              onClick={() => handleAnswerSelect(index, qi)}
              disabled={!isQuizStarted || isSubmitted || reviewMode || paceLocked(qi)}
              className={`${sidebarStyles.optionButton} ${optionStyle.buttonClass} ${(isQuizStarted || reviewMode) && !isSubmitted && !reviewMode ? `${sidebarStyles.optionButtonHover}` : sidebarStyles.optionButtonDisabled}`}
            >
              <div className={sidebarStyles.optionContent}>
                <div
                  className={`${sidebarStyles.optionRadio} ${optionStyle.radioClass}`}
                >
                  {!showFeedback && isSelected && (
                    <div className="w-2 h-2 rounded-full bg-white" />
                  )}
                  {showFeedback &&
                    (isCorrect ? (
                      <CheckCircle size={16} className="text-white" />
                    ) : isSelected ? (
                      <XCircle size={16} className="text-white" />
                    ) : null)}
                </div>
                <span
                  className={`${sidebarStyles.optionText} ${optionStyle.textClass}`}
                >
                  {option}
                </span>

                {showFeedback && isCorrect && (
                  <span className={sidebarStyles.correctAnswerBadge}>
                    Correct Answer
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  // compute boolean for "is mobile" usage in markup
  // NOTE: treat widths < 1024 (lg) as mobile/tablet for layout/overlay behavior
  const isMobile = windowWidth < 1024;

  // ======= New small UI additions (non-functional) =======
  // Determine if current question is filled (answered) so we can show blue light
  const isCurrentAnswered = currentScreen.every(
    (qi) =>
      userAnswers[qi] !== undefined &&
      userAnswers[qi] !== -1 &&
      String(userAnswers[qi]).trim() !== "",
  );

  // Additional CSS to append to existing styles (non-invasive)
  const extraCss = `
    /* subtle blue highlight for answered question card */
    .filled-question {
      transition: box-shadow 220ms ease, border-color 220ms ease, transform 220ms ease;
      box-shadow: 0 10px 30px rgba(59,130,246,0.10), 0 0 0 6px rgba(96,165,250,0.03);
      border: 1px solid rgba(59,130,246,0.12) !important;
      transform: translateY(-2px);
    }

    /* question number indicator when that question is answered */
    .filled-indicator {
      transition: box-shadow 220ms ease, background 220ms ease, transform 220ms ease;
      box-shadow: 0 0 0 6px rgba(59,130,246,0.06);
      background: linear-gradient(90deg, rgba(96,165,250,0.08), rgba(59,130,246,0.06));
      border-radius: 8px;
      transform: translateY(-1px);
    }

    /* small focus ring for current + answered indicator */
    .question-indicator.filled-indicator:focus {
      outline: none;
      box-shadow: 0 0 0 10px rgba(59,130,246,0.06);
    }

    /* mobile: ensure highlight remains subtle */
    @media (max-width: 1024px) {
      .filled-question { box-shadow: 0 6px 18px rgba(59,130,246,0.08); }
    }
      @keyframes scaleIn {
  from {
     opacity:0;
     transform:scale(.95);
  }
  to {
     opacity:1;
     transform:scale(1);
  }
}

  `;
  // ======================================================

  // Screen 2: before a class group is chosen, show only the details form.
  if (!selectedTech && !isQuizStarted) {
    // The three class groups are always shown, even before a test is uploaded.
    const normalizeGroup = (name) =>
      String(name || "")
        .toLowerCase()
        .replace(/[\u2012-\u2015\u2212]/g, "-")
        .replace(/grade|class|std|standard/g, "")
        .replace(/\s*(to)\s*/g, "-")
        .replace(/\s+/g, "");
    const defaultGroupOptions = [
      { key: "1-2", name: "Grade 1-2" },
      { key: "3-4", name: "Grade 3-4" },
      { key: "5-7", name: "Grade 5-7" },
    ]
      .filter((g) => ALLOWED_GROUPS.includes(g.key))
      .map((g) => {
      const t = technologies.find((x) => normalizeGroup(x.name) === g.key);
      const lv = t ? getLevelsForTech(t.id)[0] : null;
      return {
        id: t ? t.id : g.key,
        name: g.name,
        available: !!t,
        questions: lv ? lv.questions : 0,
        time: lv ? lv.time : "",
      };
    });
    // A personal link for a particular test: show only that test
    const inviteTestName = getInviteTest();
    const inviteTech = inviteTestName
      ? technologies.find((x) => isInviteTest(x.name))
      : null;
    const inviteLevel = inviteTech ? getLevelsForTech(inviteTech.id)[0] : null;
    const groupOptions = inviteTestName
      ? [
          {
            id: inviteTech ? inviteTech.id : normalizeGroupName(inviteTestName),
            name: inviteTech ? inviteTech.name : inviteTestName,
            available: !!inviteTech,
            questions: inviteLevel ? inviteLevel.questions : 0,
            time: inviteLevel ? inviteLevel.time : "",
          },
        ]
      : defaultGroupOptions;
    return (
      <DetailsScreen
        entryForm={entryForm}
        setEntryForm={setEntryForm}
        entryErrors={entryErrors}
        setEntryErrors={setEntryErrors}
        groupOptions={groupOptions}
        onSubmit={handleEntrySubmit}
      />
    );
  }

  // Selfie step (green circle) before the test opens.
  if (showSelfieStep) {
    return (
      <WelcomeHero showText={false}>
        <SelfieCheck
          stream={cameraStream}
          detect={detectFacesForSelfie}
          onDone={handleSelfieDone}
          onBack={handleSelfieBack}
        />
      </WelcomeHero>
    );
  }

  // Banner-only loading screen (4 seconds) before the test opens.
  if (showStartLoading) {
    return (
      <WelcomeHero showText={false}>
        <PostLoginLoader durationMs={4000} onDone={finishStartLoading} />
      </WelcomeHero>
    );
  }

  // Screen 3: instructions page (before the test starts).
  if (!isQuizStarted && !reviewMode && !isSubmitted && !showResults && selectedTech && selectedLevel) {
    const totalQuestions = getQuestions().length;
    const minutes = Math.round(getTimeLimit(selectedTech, selectedLevel) / 60);
    const instructionGroups = [
      {
        title: "About the test",
        items: [
          SHOW_TIMER
            ? `This test has ${totalQuestions} questions and a time limit of ${minutes} minutes.`
            : `This test has ${totalQuestions} questions.`,
          ...(SHOW_TIMER
            ? ["The timer starts when your test opens, after the loading screen. It cannot be paused."]
            : []),
          ...(isPaced
            ? [
                "Every question has its own timer. When it reaches zero, the next question opens by itself.",
                "If you click Next before the time is over, that question closes and the time left is not added to the next question.",
                "You can go back to look at an earlier question, but you cannot change its answer, and you cannot skip ahead.",
              ]
            : [
                "You can move between questions using the Question Palette, or the Previous and Next buttons. You can change an answer any time before you submit.",
              ]),
          "Your answers are saved automatically.",
          SHOW_TIMER
            ? "When the time is over, your test is submitted automatically. If you finish early, click Submit."
            : "When you finish all the questions, click Submit.",
        ],
      },
      {
        title: "Before you begin",
        items: [
          "Allow camera permission when your browser asks. Keep your camera on and your face clearly visible during the whole test.",
          "Only you should be in front of the camera. Photos are taken during the test for monitoring.",
          "Stay silent during the test. The microphone only checks for talking or voices. No sound is recorded.",
        ],
      },
      {
        title: "Rules you must follow",
        danger: true,
        items: [
          "The test opens in full screen. Do not exit full screen.",
          "Do not switch to another tab or window.",
        ],
      },
    ];
    const groupName =
      selectedTechObj?.name
        ? String(selectedTechObj.name).replace(/^\w/, (c) => c.toUpperCase())
        : "";
    return (
      <InstructionsScreen
        groupName={groupName}
        questionCount={totalQuestions}
        timeMinutes={SHOW_TIMER ? minutes : null}
        instructionGroups={instructionGroups}
        previousAnswered={getProgressForTechLevel(selectedTech, selectedLevel).answered}
        consent={proctoringConsent}
        setConsent={(v) => {
          setProctoringConsent(v);
          if (v) setConsentError("");
        }}
        consentError={consentError}
        cameraError={cameraError}
        isStarting={isStartingTest}
        onStart={handleReadyToStart}
        onChangeGroup={handleHomeClick}
      />
    );
  }

  // After submit: show ONLY the "Test Submitted Successfully" box (no left panel)
  if (showResults && !reviewMode) {
    return (
      <div className={sidebarStyles.container}>
        <div className="flex min-h-[70vh] items-center justify-center p-6">
          <div className="w-full max-w-2xl rounded-3xl border border-green-200 bg-white p-10 text-center shadow-xl">
            <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-green-100">
              <CheckCircle size={48} className="text-green-600" />
            </div>
            <h2 className="mb-3 text-3xl font-bold text-gray-900">
              Test Submitted Successfully!
            </h2>
            <p className="text-lg text-gray-600">
              Thank you for completing the test, {getStudentDetails().name || "Student"}.
              Your responses have been recorded securely. You may now close this window.
            </p>
            <FeedbackForm grade={selectedTech} />
            {ALLOW_RETAKE_FOR_TESTING && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-6 rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Testing mode: take the test again
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={sidebarStyles.container}>
      {/* overlay when sidebar open on small/medium screens */}
      {isSidebarOpen && windowWidth < 1024 && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className={sidebarStyles.overlay}
          aria-hidden
        />
      )}

      <div className={sidebarStyles.flexContainer}>
        {/* Sidebar */}
        <aside
          ref={asideRef}
          className={`${sidebarStyles.sidebar} ${isSidebarOpen
              ? sidebarStyles.sidebarOpen
              : sidebarStyles.sidebarClosed
            }`}
          aria-hidden={!isSidebarOpen && isMobile}
        >
          {/* Sidebar Header */}

          <div className={sidebarStyles.sidebarHeader}>
            <div className={sidebarStyles.headerContent}>
              <div
                className={`${sidebarStyles.logoContainer} cursor-pointer hover:opacity-80 transition-opacity`}
                onClick={handleHomeClick}
              >
                <div className={sidebarStyles.logoIcon}>
                  <BookOpen size={28} className="text-indigo-600" />
                </div>
                <div>
                  <h1 className={sidebarStyles.title}>Speed Math</h1>
                  <p className={sidebarStyles.subtitle}>Revolutionising Math Education</p>
                </div>
              </div>

              {/* Close button for small/tablet screens */}
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setIsSidebarOpen(false)}
                  className={sidebarStyles.closeButton}
                  aria-label="Close sidebar"
                >
                  <X size={18} className="text-slate-600" />
                </button>
              </div>
            </div>
          </div>

          {/* Registered (selfie) photo, under the Speed Math heading */}
          {isQuizStarted && !isSubmitted && selfieUrl && (
            <div className="mx-auto mt-3 flex flex-col items-center">
              <div className="relative h-[140px] w-[140px] overflow-hidden rounded-2xl border-[3px] border-emerald-500 bg-white shadow-lg">
                <img
                  src={selfieUrl}
                  alt="Registered photo"
                  className="h-full w-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 bg-emerald-600 py-0.5 text-center text-[11px] font-semibold text-white">
                  Registered ✓
                </span>
              </div>
            </div>
          )}

          {/* Sidebar Content */}
          <div className={sidebarStyles.sidebarContent}>
            {isQuizStarted && !isSubmitted ? (
              // While a test is running, the list of tests is hidden so the
              // student cannot open or switch to another test.
              <div className="mx-2 mt-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-center">
                <p className="text-sm font-semibold text-indigo-700">
                  Test in progress
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  The list of tests is hidden until you finish this test.
                </p>
              </div>
            ) : (
              <div className="mx-2 mt-4 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-center">
                <p className="text-sm font-semibold text-indigo-700">
                  Speed Math Test
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  Enter your details and choose your class group on the main
                  screen to begin your test.
                </p>
              </div>
            )}

            {/* Sidebar Footer */}
            <div className={sidebarStyles.sidebarFooter}>
              {isQuizStarted && !isSubmitted ? (
                (() => {
                  const paletteQuestions = getQuestions();
                  // One box for each screen (a screen can hold several parts)
                  const paletteScreens = buildScreens(paletteQuestions);
                  const isAnsweredAt = (i) =>
                    userAnswers[i] !== undefined &&
                    userAnswers[i] !== -1 &&
                    userAnswers[i] !== "";
                  const isScreenAnswered = (sc) => sc.every(isAnsweredAt);
                  const answeredCount = paletteScreens.filter((sc) =>
                    isScreenAnswered(sc),
                  ).length;
                  const notAnsweredCount = paletteScreens.filter(
                    (sc) => !isScreenAnswered(sc) && visitedQuestions.has(sc[0]),
                  ).length;
                  const unattemptedCount =
                    paletteScreens.length - answeredCount - notAnsweredCount;
                  const markedCount = paletteScreens.filter((sc) =>
                    markedForReview.has(sc[0]),
                  ).length;

                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                      <p className="mb-2 text-sm font-semibold text-slate-800">
                        Question Palette
                      </p>

                      {/* Numbered grid */}
                      <div className="grid max-h-48 grid-cols-5 gap-2 overflow-y-auto p-1">
                        {paletteScreens.map((sc, i) => {
                          const answered = isScreenAnswered(sc);
                          const visited = visitedQuestions.has(sc[0]);
                          let boxColor =
                            "bg-slate-100 text-slate-600 border-slate-300"; // Unattempted
                          if (answered)
                            boxColor =
                              "bg-green-500 text-white border-green-600"; // Answered
                          else if (visited)
                            boxColor = "bg-red-500 text-white border-red-600"; // Not Answered
                          const marked = markedForReview.has(sc[0]);
                          if (marked)
                            boxColor =
                              "bg-purple-600 text-white border-purple-700"; // Marked for review

                          return (
                            <button
                              key={i}
                              type="button"
                              disabled={isPaced && sc[0] > paceLive}
                              onClick={() => {
                                handleDirectQuestionClick(sc[0]);
                                if (windowWidth < 1024) setIsSidebarOpen(false);
                              }}
                              title={`Question ${i + 1}`}
                              className={`relative flex h-9 items-center justify-center rounded-lg border text-sm font-semibold ${
                                isPaced && sc[0] > paceLive ? "cursor-not-allowed opacity-40" : ""
                              } ${boxColor} ${
                                sc.includes(currentQuestion)
                                  ? "ring-2 ring-indigo-500 ring-offset-1"
                                  : ""
                              }`}
                            >
                              {i + 1}
                              {marked && answered && (
                                <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-green-400 ring-2 ring-white" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Legend */}
                      <div className="mt-3 space-y-1.5 text-xs text-slate-700">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2">
                            <span className="h-3 w-3 rounded bg-green-500" />
                            Answered
                          </span>
                          <span className="font-semibold">{answeredCount}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2">
                            <span className="h-3 w-3 rounded bg-red-500" />
                            Not Answered
                          </span>
                          <span className="font-semibold">
                            {notAnsweredCount}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2">
                            <span className="h-3 w-3 rounded border border-slate-300 bg-slate-100" />
                            Unattempted
                          </span>
                          <span className="font-semibold">
                            {unattemptedCount}
                          </span>
                        </div>
                        {!isPaced && (
                          <>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2">
                            <span className="h-3 w-3 rounded bg-purple-600" />
                            Marked for Review
                          </span>
                          <span className="font-semibold">{markedCount}</span>
                        </div>
                        <p className="pt-1 text-[11px] text-slate-500">
                          A green dot on a purple box means it is answered and
                          also marked for review.
                        </p>
                          </>
                        )}
                        {isPaced && (
                          <p className="pt-1 text-[11px] text-slate-500">
                            Earlier questions can only be viewed. Questions
                            ahead open one by one.
                          </p>
                        )}
                      </div>

                      {/* Submit button sits below the palette */}
                      <button
                        type="button"
                        onClick={() => {
                          if (!isSignedIn) openSignIn();
                          else handleSubmitQuiz();
                          if (windowWidth < 1024) setIsSidebarOpen(false);
                        }}
                        className={`mt-4 w-full rounded-xl px-4 py-3 text-sm font-bold text-white shadow-md transition ${
                          isSignedIn
                            ? "bg-red-600 hover:bg-red-700"
                            : "bg-amber-500 hover:opacity-90"
                        }`}
                      >
                        {isSignedIn ? "Submit Quiz" : "Login to Submit"}
                      </button>
                    </div>
                  );
                })()
              ) : (
                <p className="text-center text-xs text-slate-500">
                  The question palette will appear here when you start a test.
                </p>
              )}
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className={sidebarStyles.mainContent}>
          {/* Mobile/Header with hamburger - now visible on tablet (md) and mobile */}
          <div className={sidebarStyles.mobileHeader}>
            <button
              onClick={toggleSidebar}
              className={sidebarStyles.hamburgerButton}
              aria-label="Toggle sidebar"
            >
              <Menu size={20} className="text-slate-700" />
            </button>
          </div>

          {/* Mobile/Tablet Level Selection */}
          {selectedTech && !selectedLevel && (
            <div className={sidebarStyles.mobileLevelContainer}>
              <div className={sidebarStyles.mobileLevelScroll}>
                {getLevelsForTech(selectedTech).map((l) => {
                  const progress = getProgressForTechLevel(selectedTech, l.id);
                  const isCompleted = isTechLevelCompleted(selectedTech, l.id);

                  return (
                    <button
                      key={l.id}
                      onClick={() => handleLevelSelect(l.id)}
                      className={sidebarStyles.mobileLevelButton}
                    >
                      <div className={sidebarStyles.mobileLevelContent}>
                        <span className={sidebarStyles.mobileLevelName}>
                          {l.name}
                        </span>

                        <div className={sidebarStyles.mobileLevelStats}>
                          <span className={sidebarStyles.questionCountBadge}>
                            {l.questions} Qs
                          </span>
                        </div>

                        <div className="flex items-center space-x-1 mt-1">
                          {progress.answered > 0 && (
                            <span className={sidebarStyles.answeredBadge}>
                              {progress.answered}
                            </span>
                          )}
                          {isCompleted && (
                            <span className={sidebarStyles.completedBadge}>
                              ✓
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!selectedTech ? (
            <div className={sidebarStyles.emptyState}>
              <div className={sidebarStyles.emptyStateCard}>
                <div className={sidebarStyles.emptyStateHeader}>
                  <div className={sidebarStyles.emptyStateIconContainer}>
                    <Brain className="w-6 h-6 text-rose-600" />
                  </div>
                  <h2 className={sidebarStyles.emptyStateTitle}>
                    SPEED MATH TEST
                  </h2>
                  <p className={sidebarStyles.emptyStateSubtitle}>
                    Test your calculation speed, accuracy and problem-solving skills
                  </p>
                </div>

                {/* Entry form: details + class group */}
                <form
                  onSubmit={handleEntrySubmit}
                  noValidate
                  className="mx-auto mb-8 w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-lg sm:p-6"
                >
                  <h3 className="text-lg font-bold text-slate-800">
                    Enter your details
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Fill in the form and choose your class group to begin.
                  </p>

                  <div className="mt-5 space-y-4">
                    <div>
                      <label className="mb-1 block text-sm font-medium text-slate-700">
                        Name
                      </label>
                      <input
                        type="text"
                        value={entryForm.name}
                        onChange={(e) => {
                          setEntryForm({ ...entryForm, name: e.target.value });
                          setEntryErrors({ ...entryErrors, name: "" });
                        }}
                        placeholder="Enter your name"
                        className={`w-full rounded-lg border px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 ${entryErrors.name ? "border-red-400" : "border-slate-300"}`}
                      />
                      {entryErrors.name && (
                        <p className="mt-1 text-xs text-red-600">{entryErrors.name}</p>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-medium text-slate-700">
                        Email
                      </label>
                      <input
                        type="email"
                        value={entryForm.email}
                        onChange={(e) => {
                          setEntryForm({ ...entryForm, email: e.target.value });
                          setEntryErrors({ ...entryErrors, email: "" });
                        }}
                        placeholder="Enter email address"
                        className={`w-full rounded-lg border px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 ${entryErrors.email ? "border-red-400" : "border-slate-300"}`}
                      />
                      {entryErrors.email && (
                        <p className="mt-1 text-xs text-red-600">{entryErrors.email}</p>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-medium text-slate-700">
                        Mobile Number
                      </label>
                      <input
                        type="tel"
                        value={entryForm.phone}
                        onChange={(e) => {
                          setEntryForm({ ...entryForm, phone: e.target.value });
                          setEntryErrors({ ...entryErrors, phone: "" });
                        }}
                        placeholder="Enter mobile number"
                        className={`w-full rounded-lg border px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500 ${entryErrors.phone ? "border-red-400" : "border-slate-300"}`}
                      />
                      {entryErrors.phone && (
                        <p className="mt-1 text-xs text-red-600">{entryErrors.phone}</p>
                      )}
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-medium text-slate-700">
                        Choose your class group
                      </label>

                      {technologies.length === 0 ? (
                        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-500">
                          Loading tests... If this takes long, please wait a
                          minute and refresh the page.
                        </p>
                      ) : (
                        <div className="grid gap-2 sm:grid-cols-3">
                          {[...technologies]
                            .sort((x, y) =>
                              String(x.name).localeCompare(String(y.name), undefined, { numeric: true }),
                            )
                            .map((t) => {
                              const lv = getLevelsForTech(t.id)[0];
                              const selected = entryForm.group === t.id;
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => {
                                    setEntryForm({ ...entryForm, group: t.id });
                                    setEntryErrors({ ...entryErrors, group: "" });
                                  }}
                                  className={`rounded-xl border-2 px-3 py-3 text-center transition ${
                                    selected
                                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm"
                                      : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300"
                                  }`}
                                >
                                  <span className="flex items-center justify-center gap-2 text-base font-bold">
                                    {selected && <CheckCircle size={16} />}
                                    {t.name}
                                  </span>
                                  {lv && (
                                    <span className="mt-1 block text-xs text-slate-500">
                                      {lv.questions} Qs • {lv.time}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                        </div>
                      )}
                      {entryErrors.group && (
                        <p className="mt-1 text-xs text-red-600">{entryErrors.group}</p>
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="mt-6 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:opacity-90"
                  >
                    {isSignedIn ? "Continue" : "Sign in & Continue"}
                  </button>
                  {!isSignedIn && (
                    <p className="mt-2 text-center text-xs text-slate-500">
                      You will be asked to sign in first. Your details stay in
                      the form.
                    </p>
                  )}
                </form>

                <div className={sidebarStyles.featureCardsGrid}>
                  {/* Card 1 */}
                  <div className={sidebarStyles.featureCard}>
                    <div
                      className={`${sidebarStyles.featureCardGlow} bg-gradient-to-r from-rose-300 to-orange-300`}
                    ></div>
                    <div
                      className={`${sidebarStyles.featureCardBody} border-rose-100/60`}
                    >
                      <div
                        className={`${sidebarStyles.featureCardIconContainer} bg-gradient-to-br from-rose-50 to-orange-50 ring-rose-100`}
                      >
                        <Star className="w-5 h-5 text-rose-600" />
                      </div>
                      <h3 className={sidebarStyles.featureCardTitle}>
                        Conceptual Clarity over Memorization
                      </h3>
                      <div className={sidebarStyles.featureCardList}>
                        <div className={sidebarStyles.featureListItem}>
                          <div
                            className={`${sidebarStyles.listDot} bg-rose-400`}
                          ></div>
                          <span>Focus on logic, not blind shortcuts</span>
                        </div>
                        <div className={sidebarStyles.featureListItem}>
                          <div
                            className={`${sidebarStyles.listDot} bg-orange-400`}
                          ></div>
                          <span>Build strong mathematical foundations</span>
                        </div>
                        <div className={sidebarStyles.featureListItem}>
                          <div
                            className={`${sidebarStyles.listDot} bg-amber-400`}
                          ></div>
                          <span>Use concepts for real academic success</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card 2 */}
                  <div className={sidebarStyles.featureCard}>
                    <div
                      className={`${sidebarStyles.featureCardGlow} bg-gradient-to-r from-amber-300 to-yellow-300`}
                    ></div>
                    <div
                      className={`${sidebarStyles.featureCardBody} border-amber-100/60`}
                    >
                      <div
                        className={`${sidebarStyles.featureCardIconContainer} bg-gradient-to-br from-amber-50 to-yellow-50 ring-amber-100`}
                      >
                        <Zap className="w-5 h-5 text-amber-600" />
                      </div>
                      <h3 className={sidebarStyles.featureCardTitle}>
                        Interactive & Engaging Ecosystem
                      </h3>

                      <div className="space-y-2 flex-grow">
                        <div className={sidebarStyles.levelStatRow}>
                          <span
                            className={`${sidebarStyles.levelStatBadge} text-amber-700 bg-amber-50`}
                          >
                            Digital
                          </span>
                          <span className={sidebarStyles.levelStatTime}>
                            Game-based learning
                          </span>
                        </div>
                        <div className={sidebarStyles.levelStatRow}>
                          <span
                            className={`${sidebarStyles.levelStatBadge} text-orange-700 bg-orange-50`}
                          >
                            Puzzles
                          </span>
                          <span className={sidebarStyles.levelStatTime}>
                            Pattern recognition
                          </span>
                        </div>
                        <div className={sidebarStyles.levelStatRow}>
                          <span
                            className={`${sidebarStyles.levelStatBadge} text-rose-700 bg-rose-50`}
                          >
                            Competition
                          </span>
                          <span className={sidebarStyles.levelStatTime}>
                            Badges & championships
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card 3 */}
                  <div className={sidebarStyles.featureCard}>
                    <div
                      className={`${sidebarStyles.featureCardGlow} bg-gradient-to-r from-teal-300 to-emerald-300`}
                    ></div>
                    <div
                      className={`${sidebarStyles.featureCardBody} border-teal-100/60`}
                    >
                      <div
                        className={`${sidebarStyles.featureCardIconContainer} bg-gradient-to-br from-teal-50 to-emerald-50 ring-teal-100`}
                      >
                        <Target className="w-5 h-5 text-teal-600" />
                      </div>
                      <h3 className={sidebarStyles.featureCardTitle}>
                        Comprehensive & Scalable Practice
                      </h3>
                      <div className="space-y-2 flex-grow">
                        <div className={sidebarStyles.featureCheckItem}>
                          <CheckCircle
                            className={`${sidebarStyles.checkIcon} text-teal-500`}
                          />
                          <span>Track your speed and accuracy</span>
                        </div>
                        <div className={sidebarStyles.featureCheckItem}>
                          <CheckCircle
                            className={`${sidebarStyles.checkIcon} text-teal-500`}
                          />
                          <span>Progress from basic to advanced</span>
                        </div>
                        <div className={sidebarStyles.featureCheckItem}>
                          <CheckCircle
                            className={`${sidebarStyles.checkIcon} text-teal-500`}
                          />
                          <span>Practice anytime, fully digital</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          ) : !selectedLevel ? (
            <div className={sidebarStyles.techSelectedState}>
              <div className={sidebarStyles.techSelectedCard}>
                <div
                  className={`${sidebarStyles.techSelectedIcon} ${selectedTechObj?.color || ""}`}
                >
                  {(() => {
                    const Icon = selectedTechObj.icon;
                    return Icon ? <Icon size={28} /> : null;
                  })()}
                </div>
                <h2 className={sidebarStyles.techSelectedTitle}>
                  {selectedTechObj?.name?.charAt(0).toUpperCase() +
                    selectedTechObj?.name?.slice(1)}{" "}
                  Quiz
                </h2>
                <p className={sidebarStyles.techSelectedSubtitle}>
                  Select a difficulty level to begin your challenge
                </p>

                {isLoggedIn && selectedLevel && (
                  <div className={sidebarStyles.progressList}>
                    {(() => {
                      const progress = getProgressForTechLevel(
                        selectedTech,
                        selectedLevel,
                      );
                      if (progress.answered > 0) {
                        return (
                          <div className={sidebarStyles.progressItem}>
                            <p className={sidebarStyles.progressText}>
                              {selectedLevel === "default"
                                ? "Test"
                                : selectedLevel.charAt(0).toUpperCase() + selectedLevel.slice(1)}
                              : {progress.answered}/{progress.total} answered
                            </p>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                )}

                <div className={sidebarStyles.readyMessage}>
                  <p className={sidebarStyles.readyText}>
                    Get ready to test your{" "}
                    {selectedTechObj?.name?.charAt(0).toUpperCase() +
                      selectedTechObj?.name?.slice(1)}{" "}
                    knowledge!
                  </p>
                </div>
              </div>
            </div>
          ) : showResults ? (
            <div className="flex min-h-[420px] items-center justify-center p-6">
              <div className="w-full max-w-2xl rounded-3xl border border-green-200 bg-white p-10 text-center shadow-xl">
                <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-green-100">
                  <CheckCircle size={48} className="text-green-600" />
                </div>
                <h2 className="mb-3 text-3xl font-bold text-gray-900">
                  Test Submitted Successfully!
                </h2>
                <p className="text-lg text-gray-600">
                  Thank you for completing the test, {getStudentDetails().name || "Student"}.
                  Your responses have been recorded securely. You may now close this window.
                </p>
                {ALLOW_RETAKE_FOR_TESTING && (
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="mt-6 rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
                  >
                    Testing mode: take the test again
                  </button>
                )}
              </div>
            </div>
          ) : !isQuizStarted && !reviewMode && selectedTech && selectedLevel ? (
            // Start Quiz Screen
            <div className={sidebarStyles.startQuizScreen}>
              <div className={sidebarStyles.startQuizCard}>
                <div className={sidebarStyles.startQuizHeader}>
                  <h2 className={sidebarStyles.startQuizTitle}>
                    Ready to Start?
                  </h2>
                  <p className={sidebarStyles.startQuizSubtitle}>
                    Please read the instructions carefully
                  </p>

                  <div className={sidebarStyles.quizInfoCard}>
                    <div className={sidebarStyles.quizInfoHeader}>
                      <div className={sidebarStyles.techDisplay}>
                        <div
                          className={`${sidebarStyles.techDisplayIcon} ${selectedTechObj?.color || ""}`}
                        >
                          {(() => {
                            const Icon = selectedTechObj.icon;
                            return Icon ? <Icon size={28} /> : null;
                          })()}
                        </div>
                        <div className={sidebarStyles.techDisplayText}>
                          <p className={sidebarStyles.techDisplayName}>
                            {selectedTechObj.name}
                          </p>
                        
                        </div>
                      </div>

                      <div className={sidebarStyles.quizStats}>
                        <div className={sidebarStyles.statItem}>
                          <div className={sidebarStyles.statNumber}>
                            {buildScreens(questions).length}
                          </div>
                          <div className={sidebarStyles.statLabel}>
                            Questions
                          </div>
                        </div>

                        <div className={sidebarStyles.statItem}>
                          <div className={sidebarStyles.statNumber}>
                            <Clock size={16} className="mr-1" />
                            {getTimeLimit(selectedTech, selectedLevel) / 60} min
                          </div>
                          <div className={sidebarStyles.statLabel}>
                            Time Limit
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className={sidebarStyles.instructionsContainer}>
                      <h4 className={sidebarStyles.instructionsTitle}>
                        Quiz Instructions
                      </h4>

                      {(() => {
                        const instructionGroups = [
                          {
                            title: "About the test",
                            tone: "text-indigo-700 bg-indigo-50 border-indigo-100",
                            items: [
                              `This test has ${buildScreens(questions).length} questions and a time limit of ${getTimeLimit(selectedTech, selectedLevel) / 60} minutes.`,
                              'The timer starts as soon as you click "Start Quiz". It cannot be paused.',
                              "You can move between questions using the Question Palette, or the Previous and Next buttons. You can change an answer any time before you submit.",
                              "Your answers are saved automatically.",
                              "When the time is over, your test is submitted automatically. If you finish early, click Submit Quiz.",
                            ],
                          },
                          {
                            title: "Before you begin",
                            tone: "text-emerald-700 bg-emerald-50 border-emerald-100",
                            items: [
                              "You will be asked for your name, email and phone number.",
                              "Camera permission is required. Keep your camera on and your face clearly visible during the whole test.",
                              "Only you should be in front of the camera. Photos are taken during the test for monitoring.",
                              "Stay silent during the test. The microphone only checks for talking or voices. No sound is recorded.",
                            ],
                          },
                          {
                            title: "Rules you must follow",
                            tone: "text-rose-700 bg-rose-50 border-rose-100",
                            items: [
                              "The test opens in full screen. Do not exit full screen.",
                              "Do not switch to another tab or window.",
                              `If you leave full screen or switch tabs, you get a warning. You get ${WARNINGS_BEFORE_AUTO_SUBMIT} warnings. On the ${WARNINGS_BEFORE_AUTO_SUBMIT + 1}th time, your test is submitted automatically.`,
                              `If more than one person is seen in the camera, you get ${WARNINGS_BEFORE_AUTO_SUBMIT} warnings. On the ${WARNINGS_BEFORE_AUTO_SUBMIT + 1}th time, your test is submitted automatically.`,
                              `If a phone or book is seen in the camera, you get ${WARNINGS_BEFORE_AUTO_SUBMIT} warnings. On the ${WARNINGS_BEFORE_AUTO_SUBMIT + 1}th time, your test is submitted automatically.`,
                              `If nobody is seen in the camera, the test pauses and you get ${WARNINGS_BEFORE_AUTO_SUBMIT} warnings. On the ${WARNINGS_BEFORE_AUTO_SUBMIT + 1}th time, your test is submitted automatically.`,
                              `Do not take screenshots. You get ${WARNINGS_BEFORE_AUTO_SUBMIT} warnings. On the ${WARNINGS_BEFORE_AUTO_SUBMIT + 1}th time, your test is submitted automatically.`,
                              "Do not connect earphones, headphones or a headset. It counts like leaving the test screen.",
                            ],
                          },
                        ];

                        return (
                          <div className="mt-3 space-y-4">
                            {instructionGroups.map((group) => (
                              <div key={group.title} className="text-left">
                                <p
                                  className={`mb-2 inline-block rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${group.tone}`}
                                >
                                  {group.title}
                                </p>
                                <ul className="space-y-2">
                                  {group.items.map((text, idx) => (
                                    <li
                                      key={idx}
                                      className="flex items-start gap-2 text-sm leading-6 text-slate-700"
                                    >
                                      <CheckCircle
                                        size={16}
                                        className="mt-1 flex-shrink-0 text-emerald-500"
                                      />
                                      <span>{text}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {getProgressForTechLevel(selectedTech, selectedLevel)
                    .answered > 0 && (
                      <div className={sidebarStyles.progressWarning}>
                        <p className={sidebarStyles.warningText}>
                          You have previously answered{" "}
                          {
                            getProgressForTechLevel(selectedTech, selectedLevel)
                              .answered
                          }{" "}
                          questions. Starting fresh will reset your progress.
                        </p>
                      </div>
                    )}

                  <div className={sidebarStyles.startButtonsContainer}>
                    <button
                      onClick={handleStartQuiz}
                      className={sidebarStyles.startButton}
                    >
                      <PlayCircle size={20} />
                      <span className="font-bold">Start Quiz</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleHomeClick}
                      className="mt-3 text-sm font-medium text-slate-500 underline hover:text-indigo-600"
                    >
                      Change class group
                    </button>

                  </div>
                </div>
              </div>
            </div>
          ) : currentQ && (isQuizStarted || reviewMode) ? (
            // Quiz in progress OR Review Mode
            <div className={sidebarStyles.quizContainer}>
              {/* Timer and progress bar */}
              <div className="mb-8 rounded-2xl border border-green-200 bg-white p-5 shadow-sm sm:p-6">
                {(() => {
                  const progressScreens = buildScreens(questions);
                  const totalQs = progressScreens.length || 1;
                  const isFilled = (i) => {
                    const a = userAnswers[i];
                    return (
                      a !== undefined &&
                      a !== null &&
                      a !== -1 &&
                      !(typeof a === "string" && a.trim() === "")
                    );
                  };
                  const answeredCount = progressScreens.filter((sc) =>
                    sc.every(isFilled),
                  ).length;
                  const notAnsweredCount = totalQs - answeredCount;
                  const percentDone = Math.round((answeredCount / totalQs) * 100);
                  const percentLeft = 100 - percentDone;
                  const groupName = selectedTechObj?.name
                    ? selectedTechObj.name.charAt(0).toUpperCase() + selectedTechObj.name.slice(1)
                    : "";

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        {/* Test name */}
                        <div className="flex items-center gap-3">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-green-50">
                            <FileText size={24} className="text-green-600" />
                          </div>
                          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
                            <span className="font-medium text-slate-500">Test Name :</span>{" "}
                            {groupName}{/assessment|test|quiz/i.test(groupName) ? "" : " Quiz"}
                            {reviewMode && (
                              <span className="ml-3 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                                Review Mode
                              </span>
                            )}
                          </h1>
                        </div>

                        {SHOW_TIMER && (
                        <div
                          className="flex items-center gap-3 rounded-2xl px-5 py-3 shadow-md"
                          style={{
                            background: "linear-gradient(135deg, #16A34A 0%, #22C55E 100%)",
                          }}
                        >
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/25">
                            <Clock size={24} className="text-white" />
                          </div>
                          <div className="leading-tight">
                            <p className="text-xs font-medium uppercase tracking-wider text-green-50">
                              Time Remaining
                            </p>
                            <p
                              className="text-3xl font-extrabold text-white sm:text-4xl"
                              style={{ fontVariantNumeric: "tabular-nums", letterSpacing: "0.04em" }}
                            >
                              {isSubmitted || reviewMode ? "00:00" : formatTime(timeLeft)}
                            </p>
                          </div>
                        </div>
                        )}
                      </div>

                      {/* Progress */}
                      <div className="mt-5">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="font-semibold text-green-700">
                            Attempted: {answeredCount} / {progressScreens.length} ({percentDone}%)
                          </span>
                          <span className="font-medium text-slate-500">
                            Not attempted: {notAnsweredCount} ({percentLeft}%)
                          </span>
                        </div>
                        <div className="h-3 w-full overflow-hidden rounded-full bg-gray-200">
                          <div
                            className="h-full rounded-full bg-green-600 transition-all duration-300"
                            style={{ width: `${percentDone}%` }}
                          />
                        </div>
                      </div>
                    </>
                  );
                })()}

                {/* Time warning */}
                {SHOW_TIMER && !isSubmitted && !reviewMode && timeLeft < 60 && (
                  <div className={sidebarStyles.timeWarning}>
                    <AlertCircle
                      size={16}
                      className={sidebarStyles.warningIcon}
                    />
                    Less than 1 minute remaining!
                  </div>
                )}
              </div>

              {/* Question Card */}
              {/* Add the filled-question class when the current question is answered */}
              <div
                className={`${sidebarStyles.questionCard} ${isCurrentAnswered ? "filled-question" : ""}`}
              >
                {/* Paced test: timer of the open question */}
                {paceActive && (
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800">
                        Question {currentQuestion + 1} of {questions.length}
                      </p>
                      {currentQuestion !== paceLive && (
                        <p className="text-xs text-slate-500">
                          This question is closed. You can only look at it.
                        </p>
                      )}
                    </div>
                    <div className="min-w-[150px] text-right">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        {currentQuestion === paceLive
                          ? "Time for this question"
                          : `Time for question ${paceLive + 1}`}
                      </p>
                      <p
                        className={`text-3xl font-extrabold ${
                          paceLeftSec <= 5 ? "text-red-600" : "text-slate-900"
                        }`}
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {Math.floor(paceLeftSec / 60)}:{String(paceLeftSec % 60).padStart(2, "0")}
                      </p>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full ${
                            paceLeftSec <= 5 ? "bg-red-500" : "bg-green-600"
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              (paceLeftMs / (paceSecondsList[paceLive] * 1000)) * 100,
                            )}%`,
                            transition: "width 1000ms linear",
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Question status badge */}
                <div className={sidebarStyles.questionHeader}>
                  <div className={sidebarStyles.questionIconContainer}>
                    <div className={sidebarStyles.questionIcon}>
                      <Target size={24} />
                    </div>
                    <div>
                      <h2 className={sidebarStyles.questionTextContainer}>
                        {isGroupedScreen && groupHeading
                          ? groupHeading
                          : renderQuestionText(currentQuestion)}
                      </h2>
                    </div>
                  </div>

                  {/* Show status badge only in review mode */}
                  {reviewMode && !isGroupedScreen ? (
                    <div
                      className={`${sidebarStyles.statusBadge} ${answerFeedback.isCorrect
                          ? "bg-gradient-to-r from-emerald-100 to-teal-100 text-emerald-700"
                          : answerFeedback.userAnswer !== undefined &&
                            answerFeedback.userAnswer !== -1
                            ? "bg-gradient-to-r from-rose-100 to-pink-100 text-rose-700"
                            : "bg-gradient-to-r from-amber-100 to-orange-100 text-amber-700"
                        }`}
                    >
                      {answerFeedback.isCorrect
                        ? " Correct"
                        : answerFeedback.userAnswer !== undefined &&
                          answerFeedback.userAnswer !== -1
                          ? " Incorrect"
                          : " Unattempted"}
                    </div>
                  ) : null}
                </div>

                {/* Picture(s) of this question */}
                {screenImages.map((u) => (
                  <QuestionImage key={u} src={u} />
                ))}

                {/* Options / Short Answer. A screen with several parts shows one
                    answer box for each part, all on this one screen. */}
                <TimedChallenge
                  seconds={timedSecs}
                  startedAt={timedStarts[timedId]}
                  disabled={!isQuizStarted}
                  locked={isSubmitted || reviewMode}
                  onStart={() => markTimedStart(timedId)}
                >
                {isGroupedScreen ? (
                  <div className="w-full space-y-5">
                    {currentScreen.map((qi, k) => {
                      const partStatus = reviewMode ? getQuestionStatus(qi) : "";
                      return (
                        <div
                          key={qi}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                        >
                          <div className="mb-3 flex items-start justify-between gap-3">
                            <p className="text-base font-semibold text-slate-800">
                              <span className="mr-2 text-indigo-600">
                                ({String.fromCharCode(97 + k)})
                              </span>
                              {renderQuestionText(qi)}
                            </p>
                            {reviewMode && (
                              <span
                                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                                  partStatus === "correct"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : partStatus === "incorrect"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-700"
                                }`}
                              >
                                {partStatus === "correct"
                                  ? "Correct"
                                  : partStatus === "incorrect"
                                    ? "Incorrect"
                                    : "Unattempted"}
                              </span>
                            )}
                          </div>
                          {imageOf(qi) && imageUseCount[imageOf(qi)] === 1 && (
                            <QuestionImage src={imageOf(qi)} />
                          )}
                          {renderAnswerBody(qi)}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  renderAnswerBody(currentQuestion)
                )}
                </TimedChallenge>

                {/* Explanation for review mode */}
                {reviewMode && !isGroupedScreen && (
                  <div className={sidebarStyles.explanationContainer}>
                    <div className={sidebarStyles.explanationHeader}>
                      <BarChart3
                        size={20}
                        className={sidebarStyles.explanationIcon}
                      />
                      <span className={sidebarStyles.explanationTitle}>
                        Explanation
                      </span>
                    </div>
                    <div className={sidebarStyles.explanationContent}>
                      <p className={sidebarStyles.explanationText}>
                        {answerFeedback.isCorrect
                          ? " Your answer is correct!"
                          : answerFeedback.userAnswer !== undefined &&
                            answerFeedback.userAnswer !== -1
                            ? ` Your answer was incorrect. The correct answer is option ${answerFeedback.correctAnswer + 1}.`
                            : ` This question was unattempted. The correct answer is option ${answerFeedback.correctAnswer + 1}.`}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Navigation Buttons */}
              <div className={sidebarStyles.navButtonsContainer}>
                <button
                  onClick={() => handleQuestionNavigation("prev")}
                  disabled={
                    currentScreenIdx === 0 || (!isQuizStarted && !reviewMode)
                  }
                  className={`${sidebarStyles.prevButton} ${currentScreenIdx === 0 || (!isQuizStarted && !reviewMode)
                      ? sidebarStyles.prevButtonDisabled
                      : sidebarStyles.prevButtonEnabled
                    } hover:brightness-110`}
                  style={{
                    backgroundImage: "none",
                    backgroundColor:
                      currentScreenIdx === 0 || (!isQuizStarted && !reviewMode)
                        ? "#D1D5DB"
                        : "#6B7280",
                    color:
                      currentScreenIdx === 0 || (!isQuizStarted && !reviewMode)
                        ? "#6B7280"
                        : "#FFFFFF",
                    opacity: 1,
                  }}
                >
                  <ArrowLeft size={18} />
                  <span>Previous Question</span>
                </button>

                <div className={sidebarStyles.navRightContainer}>
                  {/* Mark for Review (purple) */}
                  {!isSubmitted && !reviewMode && isQuizStarted && !isPaced && (
                    <button
                      type="button"
                      onClick={toggleMarkForReview}
                      className="flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold shadow-sm transition hover:brightness-110"
                      style={
                        markedForReview.has(screenKey)
                          ? {
                              backgroundColor: "#7E22CE",
                              color: "#FFFFFF",
                              border: "2px solid #7E22CE",
                            }
                          : {
                              backgroundColor: "#F5F3FF",
                              color: "#7E22CE",
                              border: "2px solid #A855F7",
                            }
                      }
                    >
                      <Flag size={18} />
                      <span>
                        {markedForReview.has(screenKey)
                          ? "Marked for Review (click to undo)"
                          : "Mark for Review"}
                      </span>
                    </button>
                  )}

                  {!isSubmitted &&
                    !reviewMode &&
                    isQuizStarted &&
                    currentScreenIdx < screens.length - 1 && (
                      <button
                        onClick={() => handleQuestionNavigation("next")}
                        className={`${sidebarStyles.nextButton} hover:brightness-110`}
                        style={{
                          backgroundImage: "none",
                          backgroundColor: "#16A34A",
                          color: "#FFFFFF",
                        }}
                      >
                        <span>Next Question</span>
                        <ArrowRight size={18} />
                      </button>
                    )}

                  {/* Submit/Results button - Only show in quiz mode, not review mode */}
                  {questions.length > 0 && isQuizStarted && !reviewMode && (
                    <button
                      onClick={!isSignedIn ? openSignIn : handleSubmitQuiz} // Agar login nahi toh login modal, varna submit modal
                      className={`${sidebarStyles.submitButton} ${isSubmitted
                          ? sidebarStyles.submitButtonResults
                          : sidebarStyles.submitButtonQuiz
                        } ${!isSignedIn ? "bg-amber-500" : ""} ${!isSubmitted ? "lg:hidden" : ""}`}
                      style={
                        isSignedIn && !isSubmitted
                          ? { backgroundImage: "none", backgroundColor: "#DC2626" }
                          : undefined
                      }
                    >
                      {!isSignedIn
                        ? "Login to Submit"
                        : isSubmitted
                          ? "See Results"
                          : "Submit Quiz"}
                    </button>
                  )}

                  {/* In review mode, show "Back to Results" button */}
                  {reviewMode && (
                    <button
                      onClick={() => {
                        setReviewMode(false);
                        setShowResults(true);
                      }}
                      className={sidebarStyles.backToResultsButton}
                    >
                      Back to Results
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className={sidebarStyles.loadingState}>
              <div className={sidebarStyles.loadingCard}>
                <div className={sidebarStyles.loadingSpinner} />
                <h3 className={sidebarStyles.loadingText}>
                  Preparing Your Quiz
                </h3>
                <p className={sidebarStyles.loadingSubtext}>
                  Loading questions and setting up timer...
                </p>
              </div>
            </div>
          )}
        </main>
      </div>
      {isQuizStarted && cameraStream && (
        <div className="fixed right-4 top-4 z-[9998] w-36 sm:w-44 overflow-hidden rounded-xl border-2 border-emerald-500 bg-black shadow-2xl">
          <video
            ref={cameraVideoRef}
            autoPlay
            muted
            playsInline
            className="h-28 sm:h-32 w-full object-cover"
          />
          <div className="flex items-center justify-center gap-2 bg-emerald-600 px-2 py-1 text-xs font-semibold text-white">
            <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
            Camera On
          </div>
        </div>
      )}

      {showMultiplePeopleWarning && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-0 z-[10002] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative w-[460px] max-w-[92vw] rounded-2xl bg-white p-7 shadow-2xl">
            <div className="flex items-center gap-3 mb-3">
              <div className={`h-10 w-10 rounded-full flex items-center justify-center ${
                multiplePeopleWarningCount > MAX_MULTIPLE_PEOPLE_WARNINGS ? "bg-red-100" : "bg-amber-100"
              }`}>
                <AlertCircle
                  className={multiplePeopleWarningCount > MAX_MULTIPLE_PEOPLE_WARNINGS ? "text-red-600" : "text-amber-600"}
                  size={23}
                />
              </div>
              <h3 className="text-xl font-semibold text-slate-800">
                {multiplePeopleWarningCount > MAX_MULTIPLE_PEOPLE_WARNINGS
                  ? "Automatic Submission"
                  : `Warning ${multiplePeopleWarningCount} of ${MAX_MULTIPLE_PEOPLE_WARNINGS}`}
              </h3>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed">
              {multiplePeopleWarningMessage}
            </p>
            {multiplePeopleWarningCount >= 1 &&
              multiplePeopleWarningCount <= MAX_MULTIPLE_PEOPLE_WARNINGS && (
              <p className="mt-3 text-xs font-medium text-slate-500">
                This warning is counted once for this multiple-person incident.
              </p>
            )}
          </div>
        </div>
      )}

      {showFullscreenPrompt && isQuizStarted && !isSubmitted && !reviewMode && (
        <div className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-900 px-4">
          <div className="w-[480px] max-w-[92vw] rounded-2xl bg-white p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-100">
              <AlertCircle className="text-amber-600" size={30} />
            </div>
            <h3 className="text-2xl font-semibold text-slate-800">
              Return to Full Screen
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              This test must stay in full screen. Your questions are hidden until
              you return, and the timer is still running.
            </p>
            {screenViolationCount > 0 && (
              <p className="mt-3 text-xs font-medium text-slate-500">
                Warnings used: {Math.min(screenViolationCount, MAX_SCREEN_VIOLATIONS - 1)} of {MAX_SCREEN_VIOLATIONS - 1}.{" "}
                {afterWarningText(
                  Math.min(screenViolationCount, MAX_SCREEN_VIOLATIONS - 1),
                  MAX_SCREEN_VIOLATIONS - 1
                )}
              </p>
            )}
            <button
              onClick={async () => {
                const ok = await enterFullscreen();
                if (ok) setShowFullscreenPrompt(false);
              }}
              className="mt-6 rounded-lg bg-indigo-600 px-6 py-2.5 font-semibold text-white shadow-md transition hover:bg-indigo-700"
            >
              Return to Full Screen
            </button>
          </div>
        </div>
      )}

      {showNavigationWarning && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-0 z-[10001] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative w-[420px] max-w-[92vw] rounded-2xl bg-white p-7 shadow-2xl">
            <div className="flex items-center gap-3 mb-3">
              <div className="h-10 w-10 rounded-full bg-amber-100 flex items-center justify-center">
                <AlertCircle className="text-amber-600" size={23} />
              </div>
              <h3 className="text-xl font-semibold text-slate-800">
                Warning!
              </h3>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed">
              You left the quiz screen. This is warning {screenViolationCount} of {MAX_SCREEN_VIOLATIONS - 1}. {afterWarningText(screenViolationCount, MAX_SCREEN_VIOLATIONS - 1)}
            </p>
            <p className="mt-3 text-xs font-medium text-slate-500">
              Screen violations: {screenViolationCount}/{MAX_SCREEN_VIOLATIONS}
            </p>
            <div className="flex justify-end mt-6">
              <button
                onClick={() => setShowNavigationWarning(false)}
                className="px-5 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition font-semibold shadow-md"
              >
                Return to Test
              </button>
            </div>
          </div>
        </div>
      )}

      {showStudentDetailsModal && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

          <div className="relative bg-white rounded-2xl shadow-2xl p-7 w-[420px] max-w-[92vw]">
            <div className="flex items-center gap-3 mb-2">
              <div className="h-10 w-10 rounded-full bg-indigo-100 flex items-center justify-center">
                <CheckCircle className="text-indigo-600" size={22} />
              </div>
              <div>
                <h3 className="text-xl font-semibold text-slate-800">Student Details</h3>
                <p className="text-sm text-slate-500">Enter your details before starting the test.</p>
              </div>
            </div>

            {getStudentDetails().name &&
            getStudentDetails().email &&
            getStudentDetails().phone ? (
              <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <p className="font-semibold text-slate-800">
                  {getStudentDetails().name}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {getStudentDetails().email} • {getStudentDetails().phone}
                </p>
              </div>
            ) : (
            <div className="space-y-4 mt-6">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
                <input
                  type="text"
                  value={studentInfo.name}
                  onChange={(e) => setStudentInfo({ ...studentInfo, name: e.target.value })}
                  placeholder="Enter your name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Mobile Number</label>
                <input
                  type="tel"
                  value={studentInfo.phone}
                  onChange={(e) => setStudentInfo({ ...studentInfo, phone: e.target.value })}
                  placeholder="Enter mobile number"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={studentInfo.email}
                  onChange={(e) => setStudentInfo({ ...studentInfo, email: e.target.value })}
                  placeholder="Enter email address"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            )}

            <div className="mt-5 rounded-lg border border-indigo-100 bg-indigo-50 p-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={proctoringConsent}
                  onChange={(e) => setProctoringConsent(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-indigo-600"
                />
                <span className="text-xs leading-5 text-slate-700">
                  I consent to webcam-based proctoring. Periodic photos and event
                  evidence may be captured for assessment review.
                </span>
              </label>
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-600">
                  Proctoring status
                </span>
                <span className={`text-xs font-semibold ${
                  cameraError
                    ? "text-red-600"
                    : proctoringStatus === "Camera ready"
                    ? "text-green-600"
                    : "text-indigo-600"
                }`}>
                  {proctoringStatus}
                </span>
              </div>
              {cameraError && (
                <p className="mt-2 text-xs leading-5 text-red-600">
                  {cameraError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-3 mt-7">
              <button
                onClick={() => setShowStudentDetailsModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                onClick={confirmStudentDetails}
                disabled={isStartingTest}
                className="px-5 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition font-semibold shadow-md disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isStartingTest ? "Starting..." : "Start Quiz"}
              </button>
            </div>
          </div>
        </div>
      )}

      {sessionLost && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-0 z-[10100] flex items-center justify-center bg-slate-900 p-6">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-amber-100">
              <AlertCircle size={32} className="text-amber-600" />
            </div>
            <h2 className="mb-2 text-2xl font-bold text-gray-900">
              Test is already open somewhere else
            </h2>
            <p className="text-sm leading-6 text-gray-600">
              This test is already running in another tab or on another
              device, so it cannot be opened here. Please go back to that tab
              and continue there. If you have closed it, wait about a minute
              and press the button below. This has been recorded.
            </p>
            <button
              type="button"
              autoFocus
              onClick={claimTestSession}
              className="mt-6 w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {noPersonNotice && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-0 z-[10097] flex items-center justify-center bg-slate-900/95 p-6">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-orange-100">
              <VideoOff size={32} className="text-orange-600" />
            </div>
            <h2 className="mb-2 text-2xl font-bold text-gray-900">
              {noPersonNotice.final ? "Test is being submitted" : "Test paused: no person in camera"}
            </h2>
            <p className="text-sm leading-6 text-gray-600">{noPersonNotice.text}</p>
            {!noPersonNotice.final && (
              <p className="mt-4 text-xs font-medium text-gray-500">
                The test continues by itself when you are back in front of the camera.
              </p>
            )}
          </div>
        </div>
      )}

      {screenshotNotice && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-0 z-[10096] flex items-center justify-center bg-slate-900/90 p-6">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-orange-100">
              <AlertCircle size={32} className="text-orange-600" />
            </div>
            <h2 className="mb-2 text-2xl font-bold text-gray-900">
              {screenshotNotice.final ? "Test is being submitted" : "Warning: screenshot"}
            </h2>
            <p className="text-sm leading-6 text-gray-600">{screenshotNotice.text}</p>
            {!screenshotNotice.final && (
              <button
                type="button"
                autoFocus
                onClick={() => setScreenshotNotice(null)}
                className="mt-6 w-full rounded-xl bg-green-600 px-5 py-3 text-sm font-bold text-white hover:bg-green-700"
              >
                OK, back to test
              </button>
            )}
          </div>
        </div>
      )}

      {forbiddenObjectNotice && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-0 z-[10095] flex items-center justify-center bg-slate-900/90 p-6">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-orange-100">
              <AlertCircle size={32} className="text-orange-600" />
            </div>
            <h2 className="mb-2 text-2xl font-bold text-gray-900">
              {forbiddenObjectNotice.final ? "Test is being submitted" : "Warning: test paused"}
            </h2>
            <p className="text-sm leading-6 text-gray-600">{forbiddenObjectNotice.text}</p>
            {!forbiddenObjectNotice.final && (
              <button
                type="button"
                autoFocus
                onClick={acknowledgeForbiddenObject}
                className="mt-6 w-full rounded-xl bg-green-600 px-5 py-3 text-sm font-bold text-white hover:bg-green-700"
              >
                OK
              </button>
            )}
          </div>
        </div>
      )}

      {cameraLost && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-0 z-[10090] flex items-center justify-center bg-slate-900 p-6">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
              <VideoOff size={32} className="text-red-600" />
            </div>
            <h2 className="mb-2 text-2xl font-bold text-gray-900">
              {cameraLostKind === "covered"
                ? "Test paused: camera is covered"
                : "Test paused: camera is off"}
            </h2>
            <p className="text-sm leading-6 text-gray-600">
              {cameraLostKind === "covered"
                ? "Your camera is covered or the picture is too dark. Please remove your hand or whatever is covering the camera, open the camera shutter, and make sure your face is clearly visible."
                : "Your camera has stopped working. Plug it back in or turn it on."}{" "}
              The test will open again by itself when the camera is back.
              Your answers are saved. The timer keeps running.
            </p>
            <button
              type="button"
              autoFocus
              onClick={retryCamera}
              className="mt-6 w-full rounded-xl bg-green-600 px-5 py-3 text-sm font-bold text-white hover:bg-green-700"
            >
              Try camera again
            </button>
          </div>
        </div>
      )}

      {blockedNotice && isQuizStarted && !isSubmitted && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[10075] flex justify-center px-4">
          <div className="max-w-xl rounded-xl bg-slate-900 px-5 py-3 text-sm font-medium text-white shadow-xl">
            {blockedNotice}
          </div>
        </div>
      )}

      {showExtraScreenWarning && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-x-0 top-0 z-[10070] flex justify-center p-3">
          <div className="flex w-full max-w-2xl items-start gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 shadow-lg">
            <AlertCircle className="mt-0.5 shrink-0 text-orange-600" size={20} />
            <p className="flex-1 text-sm font-medium text-orange-800">
              A second screen or display was detected. Please disconnect it
              and use only this screen for the test. This has been recorded.
            </p>
            <button
              type="button"
              onClick={() => setShowExtraScreenWarning(false)}
              className="rounded px-2 text-orange-700 hover:bg-orange-100"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {deviceWarning && isQuizStarted && !isSubmitted && (
        <div className="fixed inset-x-0 top-20 z-[10070] flex justify-center p-3">
          <div className="flex w-full max-w-2xl items-start gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 shadow-lg">
            <AlertCircle className="mt-0.5 shrink-0 text-orange-600" size={20} />
            <p className="flex-1 text-sm font-medium text-orange-800">{deviceWarning}</p>
            <button
              type="button"
              onClick={() => setDeviceWarning("")}
              className="rounded px-2 text-orange-700 hover:bg-orange-100"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {showSubmitModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center">
          {/* BACKDROP */}
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setShowSubmitModal(false)}
          />

          {/* MODAL */}
          <div className="relative bg-white rounded-2xl shadow-2xl p-8 w-[420px] animate-[scaleIn_0.25s_ease]">
            <div className="flex items-center gap-3 mb-4">
              <AlertCircle className="text-orange-500" size={26} />
              <h3 className="text-xl font-semibold text-slate-800">
                Submit Quiz?
              </h3>
            </div>

            <p className="text-slate-600 text-sm leading-relaxed">
              Once submitted, you cannot change your answers. Unattempted
              questions will be marked as incomplete.
            </p>
            {markedForReview.size > 0 && (
              <p
                className="mt-3 rounded-lg px-3 py-2 text-sm font-medium"
                style={{ backgroundColor: "#F5F3FF", color: "#7E22CE" }}
              >
                You still have {markedForReview.size} question
                {markedForReview.size > 1 ? "s" : ""} marked for review.
              </p>
            )}

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
              >
                Cancel
              </button>

              {/* ✅ FIXED BUTTON: Seedha confirmSubmit call hoga yahan */}
              <button
                onClick={() => confirmSubmit("manual")}
                className="px-5 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 transition font-semibold shadow-md"
              >
                Submit Quiz
              </button>
            </div>
          </div>
        </div>
      )}
      {/* restart attention */}
      {showRestartModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center">
          {/* backdrop */}
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setShowRestartModal(false)}
          />

          {/* modal */}
          <div className="relative bg-white rounded-2xl shadow-2xl p-8 w-[420px] animate-[scaleIn_0.25s_ease]">
            <div className="flex items-center gap-3 mb-4">
              <AlertCircle className="text-red-500" size={26} />
              <h3 className="text-xl font-semibold text-slate-800">
                Restart Quiz ?
              </h3>
            </div>

            <p className="text-slate-600 text-sm leading-relaxed">
              All your progress for this technology/level will be lost. Timer
              will start fresh from the beginning.
            </p>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowRestartModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
              >
                Cancel
              </button>

              <button
                onClick={() => {
                  setShowRestartModal(false);
                  confirmRestart();
                }}
                className="px-5 py-2 rounded-lg bg-red-500 text-white hover:bg-red-600 transition font-semibold shadow-md"
              >
                Restart Quiz
              </button>
            </div>
          </div>
        </div>
      )}
      {/* login required for start quiz */}
      {showLoginModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center">
          {/* backdrop */}
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setShowLoginModal(false)}
          />

          {/* modal */}
          <div className="relative bg-white rounded-2xl shadow-2xl p-8 w-[420px] animate-[scaleIn_0.25s_ease]">
            <div className="flex items-center gap-3 mb-4">
              <AlertCircle className="text-amber-500" size={26} />
              <h3 className="text-xl font-semibold text-slate-800">
                Login Required
              </h3>
            </div>

            <p className="text-slate-600 text-sm leading-relaxed">
              Please login to start the quiz.
            </p>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowLoginModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
              >
                Cancel
              </button>

              <button
                onClick={() => {
                  setShowLoginModal(false);
                  openSignIn();
                }}
                className="px-5 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition font-semibold shadow-md"
              >
                Login
              </button>
            </div>
          </div>
        </div>
      )}

      {/* append existing cssStyles and our lightweight extraCss */}
      <style>{cssStyles + extraCss}</style>
    </div>
  );
};

export default Sidebar;
