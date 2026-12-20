import React, { useEffect, useState, useRef } from "react";
import AnalyticsPanel from "./AnalyticsPanel.jsx";
import GamesPanel from "./GamesPanel.jsx";
import SendTestPanel from "./SendTestPanel.jsx";
import PilotResponsesPanel from "./PilotResponsesPanel.jsx";
import EnrollmentsPanel from "./EnrollmentsPanel.jsx";
import LiveClassesPanel from "./LiveClassesPanel.jsx";
import AttendancePanel from "./AttendancePanel.jsx";
import RankingPanel from "./RankingPanel.jsx";
import ReportCard from "./ReportCard.jsx";
import BatchesPanel from "./BatchesPanel.jsx";
import TeachersPanel from "./TeachersPanel.jsx";
import { TOPICS, detectTopic } from "./topicDetect.js";
import {
  Upload,
  Users,
  FileText,
  CheckCircle,
  XCircle,
  BarChart,
  Eye,
  EyeOff,
  ChevronRight,
  AlertCircle,
  Clock,
  Download,
  Trash2,
} from "lucide-react";

import { dashboardStyles } from "../../assets/dummyStyles";
import { useApi } from "../../services/api/api.js";
import * as XLSX from "xlsx";

const letterForIndex = (i) => ["A", "B", "C", "D"][i] || "";

// Server address for images (proctoring photos). Falls back to local server.
const API_ORIGIN = import.meta.env.VITE_API_URL || "http://localhost:8080";
const imageSrc = (url) =>
  !url ? "" : /^https?:\/\//i.test(url) ? url : `${API_ORIGIN}${url}`;

/* =========================================================
   CSV PARSER
   ========================================================= */


/* =========================================================
   PICTURE + FLASH CARD helpers
   Image        = link to a picture shown above the question
   Flash_Items  = the numbers of a sequence, shown ALL TOGETHER, then hidden
   Flash_Seconds= seconds the whole sequence stays on the screen (default 2)
   Timed_Seconds= for a "solve all within 90 seconds" screen: the questions
                  appear after Start, stay this many seconds, then disappear
   ========================================================= */
const IMAGE_LINK_OK = (v) => !v || /^https?:\/\/\S+$/i.test(v) || /^\/\S+$/.test(v);

const parseFlashItems = (raw) =>
  String(raw || "")
    .split(/[,|;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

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

// Small box in the admin preview: shows the picture and/or the flash numbers
// of a question, so the admin can check them before saving the quiz.
const QuestionExtras = ({ q }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const hasFlash = !!(q && q.flashItems && q.flashItems.length > 0);
  const hasTimed = !!(q && q.timedSeconds > 0);
  const hasPace = !!(q && (q.questionSeconds > 0 || q.section || q.level));
  if (!q || (!q.image && !hasFlash && !hasTimed && !hasPace)) return null;
  const isWebLink = /^https?:\/\//i.test(q.image || "");
  return (
    <div className="mb-3 space-y-2">
      {q.image && isWebLink && !imgFailed && (
        <img
          src={q.image}
          alt="Question picture"
          className="max-h-56 max-w-full rounded-lg border border-gray-200 bg-white object-contain"
          onError={() => setImgFailed(true)}
        />
      )}
      {q.image && (imgFailed || !isWebLink) && (
        <p className="text-xs text-rose-600">
          Picture: {q.image}{" "}
          {isWebLink
            ? "(could not be loaded - please check the link)"
            : "(a file on the quiz site)"}
        </p>
      )}
      {hasPace && (
        <div className="inline-flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-sm text-emerald-800">
          <Clock size={16} />
          <span className="font-semibold">
            {q.questionSeconds > 0 ? `${q.questionSeconds}s` : "No timer"}
          </span>
          <span>
            {`${q.marks ?? 1} ${(q.marks ?? 1) === 1 ? "mark" : "marks"}`}
            {q.section ? ` · ${q.section}` : ""}
            {q.level ? ` · ${q.level}` : ""}
          </span>
        </div>
      )}
      {hasTimed && (
        <div className="inline-flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-1.5 text-sm text-sky-800">
          <Clock size={16} />
          <span className="font-semibold">Timed:</span>
          <span>
            shown for {q.timedSeconds}s after Start, then hidden
          </span>
        </div>
      )}
      {hasFlash && (
        <div className="inline-flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-1.5 text-sm text-amber-800">
          <Clock size={16} />
          <span className="font-semibold">Flash cards:</span>
          <span>{q.flashItems.join(", ")}</span>
          <span className="text-amber-600">
            (all numbers together for {q.flashSeconds || 2}s, shown once)
          </span>
        </div>
      )}
    </div>
  );
};

function parseCSVText(csvText) {
  const rows = [];

  let current = "";
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const next = csvText[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(current);
      current = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (current !== "" || row.length > 0) {
        row.push(current);
        rows.push(row);
      }

      current = "";
      row = [];

      if (char === "\r" && csvText[i + 1] === "\n") {
        i++;
      }

      continue;
    }

    current += char;
  }

  if (current !== "" || row.length > 0) {
    row.push(current);
    rows.push(row);
  }

  return rows.map((r) => r.map((c) => c.trim()));
}

/* =========================================================
   DASHBOARD
   ========================================================= */

const Dashboard = () => {
  const [grade, setGrade] = useState("");

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const saved = sessionStorage.getItem("adminTab");
      return ["quiz", "test", "sendtest", "pilot", "enrollments", "liveclasses", "attendance", "games", "report", "batches", "teachers"].includes(saved) ? saved : "quiz";
    } catch {
      return "quiz";
    }
  });
  const changeTab = (id) => {
    setActiveTab(id);
    try {
      sessionStorage.setItem("adminTab", id);
    } catch {
      /* ignore */
    }
  };
  const [timeLimit, setTimeLimit] = useState(30);
  const [questions, setQuestions] = useState([]);
  const [isDragging, setIsDragging] = useState(false);

  const [toast, setToast] = useState({
    show: false,
    type: "success",
    message: "",
  });

  const [showPreview, setShowPreview] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const fileInputRef = useRef(null);

  /* =========================================================
     ADMIN STATS
     ========================================================= */

  const [adminStats, setAdminStats] = useState({
    totalUsers: 0,
    totalLoggedIn: 0,
    loggedInPercentage: 0,
  });

  /* =========================================================
     STUDENT RESULTS
     ========================================================= */

  const [studentResults, setStudentResults] = useState([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [evidenceSnapshots, setEvidenceSnapshots] = useState([]);
  const [showEvidenceModal, setShowEvidenceModal] = useState(false);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const [selectedEvidenceStudent, setSelectedEvidenceStudent] = useState("");
  const evidenceQueryHandledRef = useRef(false);

  /* =========================================================
     LATEST QUIZ
     ========================================================= */

  const [latestQuiz, setLatestQuiz] = useState(null);
  const [loadingQuiz, setLoadingQuiz] = useState(false);

  /* ALL CLASS TESTS (list, replace check, delete) */
  const [allQuizzes, setAllQuizzes] = useState([]);
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const { request } = useApi();

  /* =========================================================
     LOAD ADMIN STATS
     ========================================================= */

  useEffect(() => {
    const loadStats = async () => {
      try {
        const data = await request("/admin/stats");

        console.log("ADMIN STATS:", data);

        setAdminStats({
          totalUsers: data.totalUsers || 0,
          totalLoggedIn: data.loggedInUsers || 0,
          loggedInPercentage: data.loggedInPercentage || 0,
        });
      } catch (err) {
        console.log("Stats error:", err);
      }
    };

    loadStats();
  }, []);

  const openProctoringEvidence = async (result) => {
    if (!result?.userId) {
      setToast({
        show: true,
        type: "error",
        message: "This result has no Clerk user ID, so evidence cannot be matched.",
      });
      return;
    }

    try {
      setLoadingEvidence(true);
      setShowEvidenceModal(true);
      setSelectedEvidenceStudent(result.studentName || "Student");
      setEvidenceSnapshots([]);

      const before = result.createdAt || result.startDate || new Date().toISOString();
      const data = await request(
        `/proctoring/admin/evidence/${encodeURIComponent(result.userId)}?before=${encodeURIComponent(before)}`
      );

      setEvidenceSnapshots(Array.isArray(data?.snapshots) ? data.snapshots : []);
    } catch (error) {
      console.error("EVIDENCE LOAD ERROR:", error);
      setEvidenceSnapshots([]);
      setToast({
        show: true,
        type: "error",
        message: error.message || "Failed to load proctoring evidence",
      });
    } finally {
      setLoadingEvidence(false);
    }
  };

  const buildProctoringEvidenceLink = (result) => {
    if (!result?.userId || typeof window === "undefined") {
      return "";
    }

    const before = result.createdAt || result.startDate || "";
    const params = new URLSearchParams();
    params.set("proctoringUserId", result.userId);

    if (before) {
      params.set("proctoringBefore", before);
    }

    return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
  };

  /* =========================================================
     LOAD STUDENT RESULTS
     ========================================================= */

  const loadStudentResults = async () => {
    try {
      setLoadingResults(true);

      const data = await request("/result/all-results");

      console.log("STUDENT RESULTS:", data);

      if (Array.isArray(data)) {
        setStudentResults(data);
      } else {
        setStudentResults([]);
      }
    } catch (err) {
      console.log("RESULTS ERROR:", err);

      setToast({
        show: true,
        type: "error",
        message: err.message || "Failed to load student results",
      });
    } finally {
      setLoadingResults(false);
    }
  };

  /* =========================================================
     LOAD LATEST QUIZ
     ========================================================= */

  const loadLatestQuiz = async () => {
    try {
      setLoadingQuiz(true);

      const data = await request("/admin/quizzes");

      console.log("ALL QUIZZES:", data);

      if (Array.isArray(data) && data.length > 0) {
        setLatestQuiz(data[0]);
        setAllQuizzes(data);
      } else {
        setLatestQuiz(null);
        setAllQuizzes([]);
      }
    } catch (err) {
      console.log("QUIZ LOAD ERROR:", err);
      setLatestQuiz(null);
      setAllQuizzes([]);
    } finally {
      setLoadingQuiz(false);
    }
  };

  /* =========================================================
     LOAD RESULTS + LATEST QUIZ
     ========================================================= */

  useEffect(() => {
    loadStudentResults();
    loadLatestQuiz();
  }, []);

  /* =========================================================
     OPEN EVIDENCE FROM EXCEL LINK
     ========================================================= */

  useEffect(() => {
    if (evidenceQueryHandledRef.current || studentResults.length === 0) {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const evidenceUserId = params.get("proctoringUserId");
    const evidenceBefore = params.get("proctoringBefore");

    if (!evidenceUserId) {
      return;
    }

    const matchingResult = studentResults.find(
      (result) => String(result.userId || "") === String(evidenceUserId)
    );

    if (!matchingResult) {
      return;
    }

    evidenceQueryHandledRef.current = true;

    openProctoringEvidence({
      ...matchingResult,
      createdAt: evidenceBefore || matchingResult.createdAt || matchingResult.startDate,
    });
  }, [studentResults]);

  /* =========================================================
     TOAST
     ========================================================= */

  useEffect(() => {
    if (toast.show) {
      const timer = setTimeout(() => {
        setToast((prev) => ({
          ...prev,
          show: false,
        }));
      }, 4000);

      return () => clearTimeout(timer);
    }
  }, [toast.show]);

  /* =========================================================
     FORM VALIDATION
     ========================================================= */

  const validateForm = () => {
    const errors = {};

    if (!grade.trim()) {
      errors.grade = "Grade/Class is required";
    }

    if (!timeLimit || Number(timeLimit) < 1) {
      errors.timeLimit = "Time limit must be at least 1 minute";
    }

    if (questions.length === 0) {
      errors.questions = "Please upload CSV with questions";
    }

    setValidationErrors(errors);

    return Object.keys(errors).length === 0;
  };

  /* =========================================================
     DRAG EVENTS
     ========================================================= */

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);

    const file = e.dataTransfer.files[0];

    if (
      file &&
      (file.type === "text/csv" ||
        file.name.toLowerCase().endsWith(".csv"))
    ) {
      processCSVFile(file);
    } else {
      setToast({
        show: true,
        type: "error",
        message: "Please upload a valid CSV file",
      });
    }
  };

  /* =========================================================
     FILE UPLOAD
     ========================================================= */

  const handleFileUpload = (event) => {
    const file = event.target.files?.[0];

    if (file) {
      processCSVFile(file);
    }
  };

  const processCSVFile = (file) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      const text = e.target.result;
      processCSVText(text);
    };

    reader.onerror = () => {
      setToast({
        show: true,
        type: "error",
        message: "Could not read CSV file",
      });
    };

    reader.readAsText(file);
  };

  /* =========================================================
     CSV PROCESSING

     SUPPORTED CSV FORMAT:

     Question,Question_Type,Option_A,Option_B,Option_C,Option_D,
     Correct_Option,Correct_Answer,Answer_Input

     Also supports:
     Question,Option A,Option B,Option C,Option D,Correct Answer,Type
     ========================================================= */

  const processCSVText = (csvText) => {
    if (!csvText) return;

    const rows = parseCSVText(csvText);

    if (rows.length === 0) {
      setToast({
        show: true,
        type: "error",
        message: "Uploaded CSV is empty or invalid",
      });
      return;
    }

    /* =====================================================
       NORMALIZE HEADER

       Correct_Option -> correct option
       Correct-Option -> correct option
       Question_Type  -> question type
       Option_A       -> option a
       ===================================================== */

    const normalizeHeader = (value) => {
      return String(value || "")
        .replace(/^\uFEFF/, "")
        .trim()
        .toLowerCase()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ");
    };

    const header = rows[0].map(normalizeHeader);

    console.log("CSV HEADER:", header);

    /* =====================================================
       HEADER COLUMN DETECTION
       ===================================================== */

    const questionColumnIndex = header.findIndex(
      (h) =>
        h === "question" ||
        h === "question text" ||
        h === "q" ||
        h === "q."
    );

    const typeColumnIndex = header.findIndex(
      (h) =>
        h === "type" ||
        h === "question type" ||
        h === "questiontype"
    );

    const correctOptionColumnIndex = header.findIndex(
      (h) =>
        h === "correct option" ||
        h === "correct choice"
    );

    const correctAnswerColumnIndex = header.findIndex(
      (h) =>
        h === "correct answer" ||
        h === "answer" ||
        h === "correct"
    );

    /* GROUP columns: rows with the same Group value are shown together
       on ONE test screen. Group_Text is the shared question/story. */
    const groupColumnIndex = header.findIndex(
      (h) =>
        h === "group" ||
        h === "group id" ||
        h === "group no" ||
        h === "question group"
    );

    const groupTextColumnIndex = header.findIndex(
      (h) =>
        h === "group text" ||
        h === "group question" ||
        h === "common question" ||
        h === "shared question"
    );

    /* OPTIONAL columns:
       Image         = link to a picture shown above the question
       Flash_Items   = the sequence of numbers (for example 4, 7, 2),
                       shown all together on the test screen, then hidden
       Flash_Seconds = seconds the whole sequence stays (blank = 2) */
    const imageColumnIndex = header.findIndex(
      (h) =>
        h === "image" ||
        h === "image url" ||
        h === "image link" ||
        h === "picture" ||
        h === "picture url" ||
        h === "picture link" ||
        h === "question image"
    );

    const flashItemsColumnIndex = header.findIndex(
      (h) =>
        h === "flash items" ||
        h === "flash numbers" ||
        h === "flash cards" ||
        h === "flash"
    );

    const timedSecondsColumnIndex = header.findIndex(
      (h) =>
        h === "timed seconds" ||
        h === "show seconds" ||
        h === "challenge seconds" ||
        h === "display seconds"
    );

    /* PACED TEST columns (every question has its own time and marks):
       Marks            = marks of the question (blank = 1)
       Question_Seconds = seconds for this one question
       Section / Level  = used for the section-wise marks in the Excel */
    const marksColumnIndex = header.findIndex(
      (h) =>
        h === "marks" ||
        h === "mark" ||
        h === "points" ||
        h === "question marks"
    );

    const questionSecondsColumnIndex = header.findIndex(
      (h) =>
        h === "question seconds" ||
        h === "seconds per question" ||
        h === "question time" ||
        h === "time per question" ||
        h === "question sec"
    );

    const sectionColumnIndex = header.findIndex(
      (h) => h === "section" || h === "section name" || h === "topic"
    );

    const levelColumnIndex = header.findIndex(
      (h) => h === "level" || h === "difficulty"
    );

    const flashSecondsColumnIndex = header.findIndex(
      (h) =>
        h === "flash seconds" ||
        h === "flash time" ||
        h === "flash sec" ||
        h === "seconds per number"
    );

    /* =====================================================
       OPTION COLUMN DETECTION
       Supports:
       Option_A, Option_B, Option_C, Option_D
       Option A, Option B, Option C, Option D
       Choice A, Choice B, Choice C, Choice D
       ===================================================== */

    const optionColumnIndexes = [];

    ["a", "b", "c", "d"].forEach((letter) => {
      const index = header.findIndex(
        (h) =>
          h === `option ${letter}` ||
          h === `choice ${letter}` ||
          h === `answer ${letter}`
      );

      if (index !== -1) {
        optionColumnIndexes.push(index);
      }
    });

    console.log("Question Column:", questionColumnIndex);
    console.log("Type Column:", typeColumnIndex);
    console.log(
      "Correct Option Column:",
      correctOptionColumnIndex
    );
    console.log(
      "Correct Answer Column:",
      correctAnswerColumnIndex
    );
    console.log("Option Columns:", optionColumnIndexes);

    /* =====================================================
       HEADER DETECTION
       ===================================================== */

    const hasHeader =
      questionColumnIndex !== -1 ||
      typeColumnIndex !== -1 ||
      correctOptionColumnIndex !== -1 ||
      correctAnswerColumnIndex !== -1 ||
      optionColumnIndexes.length > 0;

    const startIdx = hasHeader ? 1 : 0;

    /* =====================================================
       PARSED QUESTIONS
       ===================================================== */

    const parsedQuestions = [];

    for (let i = startIdx; i < rows.length; i++) {
      const row = rows[i];

      if (
        !row ||
        row.length === 0 ||
        row.every((cell) => !String(cell || "").trim())
      ) {
        continue;
      }

      /* ===================================================
         QUESTION
         =================================================== */

      const questionIndex =
        questionColumnIndex !== -1
          ? questionColumnIndex
          : 0;

      const question = String(
        row[questionIndex] || ""
      ).trim();

      if (!question) {
        continue;
      }

      /* ===================================================
         QUESTION TYPE
         =================================================== */

      let questionType = "";

      if (typeColumnIndex !== -1) {
        questionType = String(
          row[typeColumnIndex] || ""
        ).trim();
      }

      const normalizedType = questionType
        .toLowerCase()
        .trim()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ");

      const isShortAnswer =
        normalizedType === "short answer" ||
        normalizedType === "short" ||
        normalizedType === "text" ||
        normalizedType === "subjective" ||
        normalizedType === "written";

      /* ===================================================
         OPTIONS
         =================================================== */

      let options = [];

      if (optionColumnIndexes.length >= 4) {
        options = optionColumnIndexes
          .slice(0, 4)
          .map((index) =>
            String(row[index] || "").trim()
          );
      } else {
        /*
         * OLD FORMAT:
         *
         * Question,
         * Option A,
         * Option B,
         * Option C,
         * Option D,
         * Correct Answer
         */

        const excludedIndexes = new Set();

        if (questionColumnIndex !== -1) {
          excludedIndexes.add(questionColumnIndex);
        }

        if (typeColumnIndex !== -1) {
          excludedIndexes.add(typeColumnIndex);
        }

        if (correctOptionColumnIndex !== -1) {
          excludedIndexes.add(correctOptionColumnIndex);
        }

        if (correctAnswerColumnIndex !== -1) {
          excludedIndexes.add(correctAnswerColumnIndex);
        }

        if (groupColumnIndex !== -1) {
          excludedIndexes.add(groupColumnIndex);
        }

        if (groupTextColumnIndex !== -1) {
          excludedIndexes.add(groupTextColumnIndex);
        }

        [
          imageColumnIndex,
          flashItemsColumnIndex,
          flashSecondsColumnIndex,
          timedSecondsColumnIndex,
          marksColumnIndex,
          questionSecondsColumnIndex,
          sectionColumnIndex,
          levelColumnIndex,
        ].forEach(
          (ix) => {
            if (ix !== -1) excludedIndexes.add(ix);
          }
        );

        options = row
          .map((value, index) => ({
            value: String(value || "").trim(),
            index,
          }))
          .filter(
            ({ index }) => !excludedIndexes.has(index)
          )
          .map(({ value }) => value)
          .filter((value) => value !== "")
          .slice(0, 4);
      }

      while (options.length < 4) {
        options.push("");
      }

      /* ===================================================
         CORRECT OPTION / CORRECT ANSWER
         =================================================== */

      const correctOptionRaw =
        correctOptionColumnIndex !== -1
          ? String(
              row[correctOptionColumnIndex] || ""
            ).trim()
          : "";

      const correctAnswerRaw =
        correctAnswerColumnIndex !== -1
          ? String(
              row[correctAnswerColumnIndex] || ""
            ).trim()
          : "";

      const group =
        groupColumnIndex !== -1
          ? String(row[groupColumnIndex] || "").trim()
          : "";

      const groupText =
        groupTextColumnIndex !== -1
          ? String(row[groupTextColumnIndex] || "").trim()
          : "";

      const image =
        imageColumnIndex !== -1
          ? String(row[imageColumnIndex] || "").trim()
          : "";

      const flashItems =
        flashItemsColumnIndex !== -1
          ? parseFlashItems(row[flashItemsColumnIndex])
          : [];

      let flashSeconds = 0;
      if (flashItems.length > 0) {
        const n = Number(
          flashSecondsColumnIndex !== -1
            ? String(row[flashSecondsColumnIndex] || "").trim()
            : ""
        );
        flashSeconds = Number.isFinite(n) && n > 0 ? Math.min(30, n) : 2;
      }

      const timedRaw =
        timedSecondsColumnIndex !== -1
          ? Number(String(row[timedSecondsColumnIndex] || "").trim())
          : 0;
      const timedSeconds =
        Number.isFinite(timedRaw) && timedRaw > 0
          ? Math.min(900, Math.round(timedRaw))
          : 0;

      const marksRaw =
        marksColumnIndex !== -1
          ? String(row[marksColumnIndex] || "").trim()
          : "";
      const marksNum = marksRaw === "" ? 1 : Number(marksRaw);
      const marks =
        Number.isFinite(marksNum) && marksNum >= 0
          ? Math.min(100, marksNum)
          : 1;

      const questionSecondsRaw =
        questionSecondsColumnIndex !== -1
          ? Number(String(row[questionSecondsColumnIndex] || "").trim())
          : 0;
      const questionSeconds =
        Number.isFinite(questionSecondsRaw) && questionSecondsRaw > 0
          ? Math.min(3600, Math.round(questionSecondsRaw))
          : 0;

      const section =
        sectionColumnIndex !== -1
          ? String(row[sectionColumnIndex] || "").trim()
          : "";

      const level =
        levelColumnIndex !== -1
          ? String(row[levelColumnIndex] || "").trim()
          : "";

      console.log(`CSV ROW ${i}:`, {
        question,
        questionType,
        options,
        correctOptionRaw,
        correctAnswerRaw,
      });

      /* ===================================================
         SHORT ANSWER
         =================================================== */

      if (isShortAnswer) {
        parsedQuestions.push({
          question,
          type: "short_answer",
          options: [],
          answerKey: "",
          answerText:
            correctAnswerRaw ||
            correctOptionRaw ||
            "",
          group,
          groupText,
          image,
          flashItems,
          flashSeconds,
          timedSeconds,
          marks,
          questionSeconds,
          section,
          level,
        });

        continue;
      }

      /* ===================================================
         AUTO-DETECT TYPE IF TYPE IS EMPTY
         =================================================== */

      let finalQuestionType = questionType;

      if (!finalQuestionType) {
        const hasAnyOption = options.some(
          (option) => option.trim() !== ""
        );

        finalQuestionType = hasAnyOption
          ? "MCQ"
          : "Short Answer";
      }

      const finalNormalizedType =
        finalQuestionType
          .toLowerCase()
          .trim()
          .replace(/[_-]+/g, " ")
          .replace(/\s+/g, " ");

      const finalIsShortAnswer =
        finalNormalizedType === "short answer" ||
        finalNormalizedType === "short" ||
        finalNormalizedType === "text" ||
        finalNormalizedType === "subjective" ||
        finalNormalizedType === "written";

      if (finalIsShortAnswer) {
        parsedQuestions.push({
          question,
          type: "short_answer",
          options: [],
          answerKey: "",
          answerText:
            correctAnswerRaw ||
            correctOptionRaw ||
            "",
          group,
          groupText,
          image,
          flashItems,
          flashSeconds,
          timedSeconds,
          marks,
          questionSeconds,
          section,
          level,
        });

        continue;
      }

      /* ===================================================
         MCQ ANSWER PROCESSING

         IMPORTANT:
         Correct_Option gets PRIORITY.

         Example:
         Correct_Option = B
         Correct_Answer = 59

         Result:
         answerKey = B
         answerText = 59
         =================================================== */

      let answerKey = "";
      let answerText = "";

      /* ===================================================
         PRIORITY 1: Correct_Option = A/B/C/D
         =================================================== */

      const correctOptionUpper =
        correctOptionRaw.toUpperCase();

      if (
        ["A", "B", "C", "D"].includes(
          correctOptionUpper
        )
      ) {
        answerKey = correctOptionUpper;

        const answerIndex =
          ["A", "B", "C", "D"].indexOf(
            answerKey
          );

        answerText =
          options[answerIndex] ||
          correctAnswerRaw ||
          answerKey;
      }

      /* ===================================================
         PRIORITY 2: Correct_Option = 1/2/3/4
         =================================================== */

      if (
        !answerKey &&
        ["1", "2", "3", "4"].includes(
          correctOptionRaw
        )
      ) {
        const answerIndex =
          parseInt(correctOptionRaw, 10) - 1;

        answerKey =
          ["A", "B", "C", "D"][answerIndex];

        answerText =
          options[answerIndex] ||
          correctAnswerRaw ||
          correctOptionRaw;
      }

      /* ===================================================
         PRIORITY 3:
         Correct_Answer = A/B/C/D
         =================================================== */

      if (!answerKey && correctAnswerRaw) {
        const answerUpper =
          correctAnswerRaw.toUpperCase();

        if (
          ["A", "B", "C", "D"].includes(
            answerUpper
          )
        ) {
          answerKey = answerUpper;

          const answerIndex =
            ["A", "B", "C", "D"].indexOf(
              answerKey
            );

          answerText =
            options[answerIndex] ||
            correctAnswerRaw;
        }
      }

      /* ===================================================
         PRIORITY 4:
         Correct_Answer = 1/2/3/4
         =================================================== */

      if (
        !answerKey &&
        ["1", "2", "3", "4"].includes(
          correctAnswerRaw
        )
      ) {
        const answerIndex =
          parseInt(correctAnswerRaw, 10) - 1;

        answerKey =
          ["A", "B", "C", "D"][answerIndex];

        answerText =
          options[answerIndex] ||
          correctAnswerRaw;
      }

      /* ===================================================
         PRIORITY 5:
         Correct_Answer = EXACT OPTION TEXT
         =================================================== */

      if (!answerKey && correctAnswerRaw) {
        for (
          let j = 0;
          j < options.length;
          j++
        ) {
          if (
            options[j]
              .trim()
              .toLowerCase() ===
            correctAnswerRaw
              .trim()
              .toLowerCase()
          ) {
            answerKey =
              ["A", "B", "C", "D"][j];

            answerText = options[j];
            break;
          }
        }
      }

      /* ===================================================
         PRIORITY 6:
         PARTIAL OPTION TEXT MATCH
         =================================================== */

      if (!answerKey && correctAnswerRaw) {
        const answerLower =
          correctAnswerRaw
            .trim()
            .toLowerCase();

        for (
          let j = 0;
          j < options.length;
          j++
        ) {
          const optionLower =
            options[j]
              .trim()
              .toLowerCase();

          if (
            optionLower &&
            (
              optionLower.includes(answerLower) ||
              answerLower.includes(optionLower)
            )
          ) {
            answerKey =
              ["A", "B", "C", "D"][j];

            answerText = options[j];
            break;
          }
        }
      }

      /* ===================================================
         IMPORTANT:
         DO NOT DEFAULT TO A.

         If CSV has no answer, leave answerKey empty.
         This prevents a wrong answer from being silently
         created.
         =================================================== */

      if (!answerKey) {
        console.warn(
          `No valid correct answer found for question ${i}:`,
          question
        );
      }

      /* ===================================================
         SAVE MCQ
         =================================================== */

      parsedQuestions.push({
        question,
        type: "mcq",
        options,
        answerKey,
        answerText,
        group,
        groupText,
        image,
        flashItems,
        flashSeconds,
        timedSeconds,
        marks,
        questionSeconds,
        section,
        level,
      });
    }

    /* A group shares ONE common text: take the first non-empty one
       and give it to every row of the same group. */
    const sharedGroupText = {};
    parsedQuestions.forEach((q) => {
      if (q.group && q.groupText && !sharedGroupText[q.group]) {
        sharedGroupText[q.group] = q.groupText;
      }
    });
    parsedQuestions.forEach((q) => {
      q.groupText = q.group ? sharedGroupText[q.group] || "" : "";
    });

    /* =====================================================
       VALIDATION
       ===================================================== */

    if (parsedQuestions.length === 0) {
      setToast({
        show: true,
        type: "error",
        message: "No valid questions found in CSV",
      });

      return;
    }

    // Picture links and flash numbers must be usable
    const badImage = parsedQuestions.findIndex((q) => !IMAGE_LINK_OK(q.image));
    if (badImage !== -1) {
      setToast({
        show: true,
        type: "error",
        message: `Question ${badImage + 1}: the picture link must start with https:// (found: ${parsedQuestions[badImage].image})`,
      });
      return;
    }

    const badFlash = parsedQuestions.findIndex(
      (q) =>
        q.flashItems.length > 0 &&
        (q.type !== "short_answer" ||
          q.flashItems.length > 20 ||
          q.flashItems.some((x) => x.length > 12))
    );
    if (badFlash !== -1) {
      setToast({
        show: true,
        type: "error",
        message: `Question ${badFlash + 1}: flash numbers only work for Short Answer questions (up to 20 numbers)`,
      });
      return;
    }

    // Per-question timer: either EVERY question has Question_Seconds or none.
    const withQSeconds = parsedQuestions.filter((q) => q.questionSeconds > 0).length;
    if (withQSeconds > 0 && withQSeconds < parsedQuestions.length) {
      const firstMissing = parsedQuestions.findIndex((q) => !(q.questionSeconds > 0));
      setToast({
        show: true,
        type: "error",
        message: `Question ${firstMissing + 1} has no Question_Seconds. Fill the seconds for every question, or leave the column out.`,
      });
      return;
    }

    if (withQSeconds > 0 && parsedQuestions.some((q) => q.group)) {
      setToast({
        show: true,
        type: "error",
        message: "A test with Question_Seconds cannot use the Group column. Please remove Group.",
      });
      return;
    }

    /* TOPIC of every question: the CSV "Section"/"Topic" value if there is one,
       otherwise the question is read and a main topic is chosen (the admin can change it
       in the preview before saving). */
    parsedQuestions.forEach((q) => {
      if (!q.section) {
        q.section = detectTopic(q.question);
        q.topicAuto = true;
      }
    });

    console.log(
      "FINAL PARSED QUESTIONS:",
      parsedQuestions
    );

    /* =====================================================
       SAVE QUESTIONS
       ===================================================== */

    setQuestions(parsedQuestions);
    setShowPreview(true);

    setValidationErrors((prev) => ({
      ...prev,
      questions: "",
    }));

    const mcqCount = parsedQuestions.filter(
      (q) => q.type === "mcq"
    ).length;

    // Rows with the same Group share one screen; others have their own.
    const screenCount = new Set(
      parsedQuestions.map((q, n) => q.group || `__single_${n}`)
    ).size;

    const shortAnswerCount =
      parsedQuestions.filter(
        (q) => q.type === "short_answer"
      ).length;

    setToast({
      show: true,
      type: "success",
      message:
        `${parsedQuestions.length} questions loaded successfully ` +
        `(${mcqCount} MCQ, ${shortAnswerCount} Short Answer` +
        (parsedQuestions.some((q) => q.image)
          ? `, ${parsedQuestions.filter((q) => q.image).length} with a picture`
          : "") +
        (parsedQuestions.some((q) => q.flashItems.length)
          ? `, ${parsedQuestions.filter((q) => q.flashItems.length).length} flash card`
          : "") +
        (parsedQuestions.some((q) => q.timedSeconds)
          ? `, ${parsedQuestions.filter((q) => q.timedSeconds).length} timed`
          : "") +
        (withQSeconds > 0
          ? `, each question has its own timer (${Math.round(
              parsedQuestions.reduce((t, q) => t + q.questionSeconds, 0) / 60
            )} min in all), ${parsedQuestions.reduce((t, q) => t + q.marks, 0)} marks in all`
          : "") +
        `)` +
        (screenCount !== parsedQuestions.length
          ? ` - shown on ${screenCount} test screens`
          : ""),
    });
  };

  /* =========================================================
     CREATE QUIZ
     ========================================================= */

  // The test for this class already exists? Then ask before replacing it.
  const existingQuizForGrade = allQuizzes.find(
    (q) =>
      String(q.grade || "").trim().toLowerCase() ===
      grade.trim().toLowerCase()
  );

  // change the topic of one question in the preview
  const changeTopic = (index, value) => {
    setQuestions((prev) =>
      prev.map((x, i) => (i === index ? { ...x, section: value, topicAuto: false } : x))
    );
  };

  const topicEditor = (q) => (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
      <span className="font-semibold text-gray-600">Topic:</span>
      <select
        value={q.section || ""}
        onChange={(e) => changeTopic(questions.indexOf(q), e.target.value)}
        className="rounded-lg border-2 border-gray-200 bg-white px-2 py-1 text-sm outline-none focus:border-[#e5672b]"
      >
        <option value="">Not sure</option>
        {TOPICS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
        {q.section && !TOPICS.includes(q.section) && <option value={q.section}>{q.section}</option>}
      </select>
      {q.topicAuto && q.section && <span className="text-xs text-gray-500">(found automatically)</span>}
    </div>
  );

  const handleSubmit = async () => {
    if (!validateForm()) {
      setToast({
        show: true,
        type: "error",
        message: "Please fill all required fields",
      });

      return;
    }

    if (existingQuizForGrade) {
      setShowReplaceConfirm(true);
      return;
    }

    await performUpload();
  };

  const performUpload = async () => {
    setShowReplaceConfirm(false);

    try {
      setIsUploading(true);

      const payload = {
        grade: grade.trim(),
        timeLimit: parseInt(timeLimit, 10),
        questions: questions.map(({ topicAuto, ...rest }) => rest),
        totalQuestions: questions.length,
      };

      const response = await request(
        "/admin/upload-quiz",
        "POST",
        payload
      );

      await loadLatestQuiz();

      setToast({
        show: true,
        type: "success",
        message: `Quiz "${grade.trim()}" ${
          response?.replaced ? "replaced" : "created"
        } successfully`,
      });

      resetForm();
    } catch (err) {
      console.log("UPLOAD ERROR:", err);

      setToast({
        show: true,
        type: "error",
        message:
          err.message || "Quiz upload failed",
      });
    } finally {
      setIsUploading(false);
    }
  };

  /* =========================================================
     DELETE A CLASS TEST
     (student results are NOT deleted)
     ========================================================= */

  const confirmDeleteQuiz = async () => {
    if (!deleteTarget?._id) return;

    try {
      setIsDeleting(true);

      await request(
        `/admin/quiz/${deleteTarget._id}`,
        "DELETE"
      );

      await loadLatestQuiz();

      setToast({
        show: true,
        type: "success",
        message: `"${deleteTarget.grade}" deleted`,
      });
    } catch (err) {
      console.log("DELETE QUIZ ERROR:", err);

      setToast({
        show: true,
        type: "error",
        message: err.message || "Could not delete the test",
      });
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  /* =========================================================
     RESET FORM
     ========================================================= */

  const resetForm = () => {
    setGrade("");
    setTimeLimit(30);
    setQuestions([]);
    setShowPreview(false);
    setValidationErrors({});

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  /* =========================================================
     FORM VALID
     ========================================================= */

  const isFormValid =
    grade.trim() &&
    Number(timeLimit) >= 1 &&
    questions.length > 0;

  /* =========================================================
     FORMAT TIME
     ========================================================= */

  const formatTime = (seconds) => {
    if (seconds === undefined || seconds === null) {
      return "0 sec";
    }

    const totalSeconds = Number(seconds);

    if (isNaN(totalSeconds)) {
      return "0 sec";
    }

    const minutes = Math.floor(
      totalSeconds / 60
    );

    const remainingSeconds =
      totalSeconds % 60;

    if (minutes > 0) {
      return `${minutes}m ${remainingSeconds}s`;
    }

    return `${remainingSeconds}s`;
  };

  /* =========================================================
     EXPORT STUDENT RESULTS TO EXCEL
     (the results are only shown in this Excel file)
     Sheet 1 "Student Results"  = one row per student
     Sheet 2 "Away Log"         = one row every time a student left the
                                  test tab / clicked another window
     ========================================================= */

  const exportResultsToExcel = async () => {
    try {
      setIsExporting(true);

      // always download the newest results
      const fresh = await request("/result/all-results");
      const allResults = Array.isArray(fresh) ? fresh : [];
      setStudentResults(allResults);

      // Only the 3 real class groups go in the Excel (Grade 1-2, 3-4, 5-7).
      // Other groups (used only for testing) are left out.
      // Works for names like "Grade 1-2", "Class 3-4", "5-7", "Grade 5 - 7", "1 to 2".
      const REAL_GROUPS = ["1-2", "3-4", "5-7"];
      const isRealGroup = (grade) => {
        // "Speed Math Assessment - 1" style tests (sent with a personal link) are real tests too
        if (/speed\s*math\s*assessment/i.test(String(grade || ""))) return true;
        const match = String(grade || "").match(/(\d+)\s*(?:-|–|—|to)\s*(\d+)/i);
        return !!match && REAL_GROUPS.includes(`${match[1]}-${match[2]}`);
      };
      const results = allResults.filter((r) => isRealGroup(r.grade));

      if (results.length === 0) {
        setToast({
          show: true,
          type: "error",
          message: "No results found for Grade 1-2, 3-4, 5-7 or Speed Math Assessment to export",
        });
        return;
      }

      const getSubmissionReason = (reason) => {
        if (reason === "screen_navigation") return "Auto submitted - left quiz screen again after the warnings";
        if (reason === "multiple_people") return "Auto submitted - multiple people detected again after the warnings";
        if (reason === "forbidden_object") return "Auto submitted - phone / book seen again after the warnings";
        if (reason === "screenshot_attempt") return "Auto submitted - screenshot taken again after the warnings";
        if (reason === "no_person") return "Auto submitted - no person in camera again after the warnings";
        if (reason === "voice_detected") return "Auto submitted - another voice heard again after the warnings";
        if (reason === "screen_navigation_warning") return "Left quiz screen before submission";
        if (reason === "time_up") return "Time limit exceeded";
        return "Manual submission";
      };

      const getAwayReason = (reason) =>
        reason === "window_blur" ? "Clicked another window" : "Switched tab / app";

      // how many "Q time" columns are needed (tests can have 30, 45, 67... questions)
      let maxQuestions = 0;
      results.forEach((r) => {
        maxQuestions = Math.max(maxQuestions, Number(r.totalQuestions) || 0);
        (Array.isArray(r.questionTimes) ? r.questionTimes : []).forEach((q) => {
          maxQuestions = Math.max(maxQuestions, Number(q.questionNumber) || 0);
        });
      });

      /* ---------- SHEET 1: STUDENT RESULTS ---------- */

      // One "Results" sheet for each test (each uploaded CSV = one class group)
      const buildResultsSheet = (groupResults) => {
      let groupMaxQuestions = 0;
      groupResults.forEach((r) => {
        groupMaxQuestions = Math.max(groupMaxQuestions, Number(r.totalQuestions) || 0);
        (Array.isArray(r.questionTimes) ? r.questionTimes : []).forEach((q) => {
          groupMaxQuestions = Math.max(groupMaxQuestions, Number(q.questionNumber) || 0);
        });
      });

      // Section names used by this test (for the section-wise marks columns)
      const sectionNames = [];
      groupResults.forEach((r) => {
        (Array.isArray(r.sectionScores) ? r.sectionScores : []).forEach((s) => {
          if (s && s.section && !sectionNames.includes(s.section)) sectionNames.push(s.section);
        });
      });

      const excelData = groupResults.map((result, index) => {
        const questionTimes = Array.isArray(result.questionTimes) ? result.questionTimes : [];

        const row = {
          "#": index + 1,
          "Student Name": result.studentName || "—",
          "Clerk User ID": result.userId || "—",
          "Email": result.email || "—",
          "Mobile": result.phone || "—",
          "Grade / Class": result.grade || "—",
          "Total Questions": result.totalQuestions ?? 0,
          "Correct": result.correct ?? 0,
          "Wrong": result.wrong ?? 0,
          "Accuracy": `${result.accuracy ?? 0}%`,
          "Marks": result.marksTotal ? `${result.marksGot ?? 0} / ${result.marksTotal}` : "—",
          "Total Time": formatTime(result.timeTaken),
          "Times Left Test (tab / window)":
            result.focusLossCount === undefined ? "—" : result.focusLossCount,
          "Total Time Away From Test":
            result.focusLossCount === undefined ? "—" : formatTime(result.focusLossSeconds),
          "Extra Screen at Start":
            result.extraScreenAtStart === "yes"
              ? "Yes"
              : result.extraScreenAtStart === "no"
              ? "No"
              : result.extraScreenAtStart === "unknown"
              ? "Could not check"
              : "—",
          "Screen / Device Events":
            result.deviceEventCount === undefined ? "—" : result.deviceEventCount,
          "Opened in Another Tab / Device":
            result.sessionTakeovers === undefined ? "—" : result.sessionTakeovers,
          "Blocked Attempts (copy / paste / keys)":
            result.blockedActionCount === undefined ? "—" : result.blockedActionCount,
          "Screen Violations": result.screenViolations ?? 0,
          "Proctoring Evidence": result.userId ? "View Images" : "—",
          "Submission Reason": getSubmissionReason(result.submissionReason),
          "Submitted": formatDate(result.createdAt || result.startDate),
        };

        sectionNames.forEach((name) => {
          const found = (Array.isArray(result.sectionScores) ? result.sectionScores : []).find(
            (s) => s && s.section === name
          );
          row[`${name} (marks)`] = found ? `${found.got ?? 0} / ${found.total ?? 0}` : "—";
        });

        for (let n = 1; n <= groupMaxQuestions; n++) {
          const q = questionTimes.find((item) => Number(item.questionNumber) === n);
          row[`Q${n} Time`] = q ? `${Number(q.timeTaken) || 0}s` : "0s";
        }

        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(excelData);
      const columnNames = Object.keys(excelData[0]);

      const evidenceColumnIndex = columnNames.indexOf("Proctoring Evidence");

      if (evidenceColumnIndex !== -1) {
        groupResults.forEach((result, index) => {
          if (!result?.userId) return;

          const cellAddress = XLSX.utils.encode_cell({
            r: index + 1,
            c: evidenceColumnIndex,
          });

          if (worksheet[cellAddress]) {
            worksheet[cellAddress].l = {
              Target: buildProctoringEvidenceLink(result),
              Tooltip: "Open all proctoring images for this test",
            };
          }
        });
      }

      const columnWidths = {
        "#": 5,
        "Student Name": 22,
        "Clerk User ID": 32,
        "Email": 32,
        "Mobile": 16,
        "Grade / Class": 16,
        "Total Questions": 16,
        "Correct": 10,
        "Wrong": 10,
        "Accuracy": 10,
        "Marks": 12,
        "Total Time": 12,
        "Times Left Test (tab / window)": 28,
        "Total Time Away From Test": 26,
        "Extra Screen at Start": 22,
        "Screen / Device Events": 22,
        "Opened in Another Tab / Device": 30,
        "Blocked Attempts (copy / paste / keys)": 34,
        "Screen Violations": 18,
        "Proctoring Evidence": 20,
        "Submission Reason": 45,
        "Submitted": 24,
      };
      worksheet["!cols"] = columnNames.map((name) => ({
        wch: columnWidths[name] || (name.endsWith("(marks)") ? 26 : 10),
      }));
      return worksheet;
      };

      /* ---------- SHEET 2: AWAY LOG ---------- */

      const awayRows = [];
      results.forEach((result) => {
        const events = Array.isArray(result.focusLossEvents) ? result.focusLossEvents : [];
        events.forEach((event, eventIndex) => {
          awayRows.push({
            "Student Name": result.studentName || "—",
            "Email": result.email || "—",
            "Grade / Class": result.grade || "—",
            "Test Submitted": formatDate(result.createdAt || result.startDate),
            "Time #": eventIndex + 1,
            "Left Test At": formatDate(event.leftAt),
            "Came Back At": event.returnedAt ? formatDate(event.returnedAt) : "Did not come back",
            "Seconds Away": Number(event.secondsAway) || 0,
            "Time Away": formatTime(event.secondsAway),
            "What Happened": getAwayReason(event.reason),
          });
        });
      });

      const awaySheet =
        awayRows.length > 0
          ? XLSX.utils.json_to_sheet(awayRows)
          : XLSX.utils.aoa_to_sheet([
              ["No student left the test tab or clicked another window."],
            ]);

      if (awayRows.length > 0) {
        awaySheet["!cols"] = [
          { wch: 22 }, { wch: 32 }, { wch: 16 }, { wch: 24 }, { wch: 8 },
          { wch: 24 }, { wch: 24 }, { wch: 14 }, { wch: 12 }, { wch: 26 },
        ];
      } else {
        awaySheet["!cols"] = [{ wch: 60 }];
      }

      /* ---------- SHEET 3: DEVICE LOG ---------- */

      const deviceLabels = {
        extra_screen_at_start: "Second screen found when test started",
        extra_screen_connected: "Second screen connected during test",
        extra_screen_removed: "Second screen removed",
        camera_added: "Camera plugged in",
        camera_removed: "Camera removed",
        mic_added: "Microphone plugged in",
        mic_removed: "Microphone removed",
        speaker_added: "Speaker / headphone plugged in",
        speaker_removed: "Speaker / headphone removed",
        gamepad_connected: "Game controller connected",
        gamepad_removed: "Game controller removed",
        earphone_connected: "Earphones / headset connected during test (not allowed)",
        earphone_at_start: "Earphones / Bluetooth headset already connected at test start",
        different_person: "Different person detected (face did not match test start)",
        voice_detected: "Talking / voices heard during the test",
        no_face: "No person in the camera for 4 seconds (test paused)",
        phone_detected: "Mobile phone seen in camera view",
        book_detected: "Book / notebook seen in camera view",
        proctor_camera_stopped: "Test camera stopped (test was blocked)",
        proctor_camera_restored: "Test camera back on (test continued)",
        camera_covered: "Camera covered / shutter closed (test was blocked)",
        camera_uncovered: "Camera uncovered (test continued)",
        copy_attempt: "Tried to copy (blocked)",
        cut_attempt: "Tried to cut (blocked)",
        paste_attempt: "Tried to paste (blocked)",
        right_click: "Right-click (blocked)",
        key_blocked: "Blocked shortcut key pressed",
        print_screen: "PrintScreen key pressed (cannot be blocked)",
        screenshot_attempt: "Screenshot / screen recording key pressed (warned)",
        other: "Other device change",
      };

      const deviceRows = [];
      results.forEach((result) => {
        const events = Array.isArray(result.deviceEvents) ? result.deviceEvents : [];
        events.forEach((event) => {
          deviceRows.push({
            "Student Name": result.studentName || "—",
            "Email": result.email || "—",
            "Grade / Class": result.grade || "—",
            "Test Submitted": formatDate(result.createdAt || result.startDate),
            "Time": formatDate(event.at),
            "What Happened": deviceLabels[event.type] || deviceLabels.other,
            "Device / Detail": event.detail || "—",
          });
        });
      });

      const deviceSheet =
        deviceRows.length > 0
          ? XLSX.utils.json_to_sheet(deviceRows)
          : XLSX.utils.aoa_to_sheet([
              ["No extra screen or camera / microphone change was recorded."],
            ]);

      deviceSheet["!cols"] =
        deviceRows.length > 0
          ? [{ wch: 22 }, { wch: 32 }, { wch: 16 }, { wch: 24 }, { wch: 24 }, { wch: 38 }, { wch: 40 }]
          : [{ wch: 60 }];

      const workbook = XLSX.utils.book_new();

      // Group the results by test (class group) and add one sheet for each
      const resultsByTest = new Map();
      results.forEach((result) => {
        const key = String(result.grade || "Unknown").trim() || "Unknown";
        if (!resultsByTest.has(key)) resultsByTest.set(key, []);
        resultsByTest.get(key).push(result);
      });

      const usedSheetNames = new Set(["Away Log", "Device Log"]);
      const makeSheetName = (testName) => {
        // Excel sheet names: max 31 characters, no  \ / ? * [ ] :
        const clean = String(testName).replace(/[\\/?*[\]:]/g, "-").trim();
        let name = `${clean} Results`.slice(0, 31);
        let counter = 2;
        while (usedSheetNames.has(name.toLowerCase()) || usedSheetNames.has(name)) {
          const suffix = ` (${counter})`;
          name = `${clean} Results`.slice(0, 31 - suffix.length) + suffix;
          counter += 1;
        }
        usedSheetNames.add(name);
        return name;
      };

      Array.from(resultsByTest.keys())
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .forEach((testName) => {
          XLSX.utils.book_append_sheet(
            workbook,
            buildResultsSheet(resultsByTest.get(testName)),
            makeSheetName(testName)
          );
        });

      XLSX.utils.book_append_sheet(workbook, awaySheet, "Away Log");
      XLSX.utils.book_append_sheet(workbook, deviceSheet, "Device Log");

      const fileName = `SPEED_MATH_STUDENT_RESULTS_${new Date().toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(workbook, fileName);

      setToast({ show: true, type: "success", message: "Student results downloaded as Excel" });
    } catch (error) {
      console.log("EXCEL EXPORT ERROR:", error);
      setToast({ show: true, type: "error", message: error.message || "Failed to export student results" });
    } finally {
      setIsExporting(false);
    }
  };


  /* =========================================================
     FORMAT DATE
     ========================================================= */

  const formatDate = (date) => {
    if (!date) {
      return "—";
    }

    try {
      return new Date(date).toLocaleString();
    } catch (error) {
      return "—";
    }
  };

  /* =========================================================
     QUESTION COUNTS
     ========================================================= */

  const mcqCount = questions.filter(
    (q) => q.type === "mcq"
  ).length;

  const shortAnswerCount =
    questions.filter(
      (q) => q.type === "short_answer"
    ).length;

  /* =========================================================
     LATEST QUIZ SUMMARY COUNTS
     ========================================================= */

  const latestQuizQuestions =
    Array.isArray(latestQuiz?.questions)
      ? latestQuiz.questions
      : [];

  const latestMcqCount =
    latestQuizQuestions.filter(
      (q) => q.type === "mcq"
    ).length;

  const latestShortAnswerCount =
    latestQuizQuestions.filter(
      (q) => q.type === "short_answer"
    ).length;

  /* =========================================================
     RETURN
     ========================================================= */

  return (
    <div className={dashboardStyles.page}>
      <div className={dashboardStyles.container}>

        {/* HEADER */}

        <div className={dashboardStyles.headerWrapper}>
          <div className={dashboardStyles.headerInner}>
            <div>
              <h1 className={dashboardStyles.title}>
                SPEED MATH
              </h1>
            </div>
          </div>
        </div>

        {/* TABS */}

        <div className="sticky top-2 z-20 mb-5 flex gap-1.5 overflow-x-auto rounded-2xl bg-white p-1.5 shadow-lg">
          {[
            { id: "quiz", label: "Quiz Creation", icon: "\u{1F4DD}" },
            { id: "test", label: "Enrollment Test Data", icon: "\u{1F4CA}" },
            { id: "sendtest", label: "Send Test", icon: "\u2709\uFE0F" },
            { id: "pilot", label: "Registrations", icon: "\u{1F4CB}" },
            { id: "enrollments", label: "Enrollments", icon: "\u{1F465}" },
            { id: "liveclasses", label: "Live Classes", icon: "\u{1F3A5}" },
            { id: "attendance", label: "Attendance", icon: "\u2705" },
            { id: "games", label: "Speed Math Games", icon: "\u{1F3AE}" },
            { id: "report", label: "Report Cards", icon: "\u{1F4C4}" },
            { id: "batches", label: "Batches", icon: "\u{1F3EB}" },
            { id: "teachers", label: "Teachers", icon: "\u{1F9D1}\u200D\u{1F3EB}" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => changeTab(t.id)}
              style={{ minWidth: "max-content" }}
              className={`flex flex-1 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-3 text-sm font-bold transition ${
                activeTab === t.id
                  ? "bg-[#e5672b] text-white shadow-[0_3px_0_#b44e1f]"
                  : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              }`}
            >
              <span>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>


        {/* TAB 1: QUIZ CREATION */}
        <div className={activeTab === "quiz" ? "" : "hidden"}>
        <div className={dashboardStyles.grid}>

          <div className={dashboardStyles.mainColumn}>

            {/* CREATE QUIZ CARD */}

            <div className={dashboardStyles.card}>

              <h2 className={dashboardStyles.cardTitle}>
                Create New Quiz
              </h2>

              <div className={dashboardStyles.formFields}>

                {/* GRADE */}

                <div>
                  <label className={dashboardStyles.label}>
                    Grade / Class Name *
                  </label>

                  <input
                    type="text"
                    value={grade}
                    onChange={(e) => {
                      setGrade(e.target.value);

                      setValidationErrors((prev) => ({
                        ...prev,
                        grade: "",
                      }));
                    }}
                    placeholder="Grade / Class"
                    className={`${dashboardStyles.inputBase} ${
                      validationErrors.grade
                        ? dashboardStyles.inputErrorBorder
                        : dashboardStyles.inputNormalBorder
                    }`}
                    aria-label="Grade or class name"
                  />

                  {validationErrors.grade && (
                    <p
                      className={
                        dashboardStyles.errorMessage
                      }
                    >
                      <AlertCircle
                        className={
                          dashboardStyles.errorIcon
                        }
                      />
                      {validationErrors.grade}
                    </p>
                  )}
                </div>

                {/* TIME LIMIT */}

                <div>
                  <label className={dashboardStyles.label}>
                    Time Limit (Minutes) *
                  </label>

                  <div
                    className={
                      dashboardStyles.timeContainer
                    }
                  >
                    <div
                      className={
                        dashboardStyles.timeInputWrapper
                      }
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        value={timeLimit}
                        onChange={(e) => {
                          const value =
                            e.target.value;

                          if (
                            value === "" ||
                            /^\d+$/.test(value)
                          ) {
                            setTimeLimit(value);

                            setValidationErrors(
                              (prev) => ({
                                ...prev,
                                timeLimit: "",
                              })
                            );
                          }
                        }}
                        onBlur={(e) => {
                          if (
                            e.target.value === ""
                          ) {
                            setTimeLimit(30);
                          }
                        }}
                        className={`${dashboardStyles.timeInputBase} ${
                          validationErrors.timeLimit
                            ? dashboardStyles.inputErrorBorder
                            : dashboardStyles.inputNormalBorder
                        }`}
                        placeholder="Enter time in minutes"
                        aria-label="Time limit in minutes"
                      />
                    </div>

                    <div
                      className={
                        dashboardStyles.timeDisplay
                      }
                    >
                      {timeLimit} min
                    </div>
                  </div>

                  <div
                    className={
                      dashboardStyles.timeHint
                    }
                  >
                    <AlertCircle
                      className={
                        dashboardStyles.timeHintIcon
                      }
                    />

                    <span>
                      Time allocated per participant to complete
                      the quiz
                    </span>
                  </div>

                  {validationErrors.timeLimit && (
                    <p
                      className={
                        dashboardStyles.errorMessage
                      }
                    >
                      <AlertCircle
                        className={
                          dashboardStyles.errorIcon
                        }
                      />
                      {validationErrors.timeLimit}
                    </p>
                  )}
                </div>

                {/* UPLOAD CSV */}

                <div>
                  <label className={dashboardStyles.label}>
                    Upload Questions CSV *
                  </label>

                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() =>
                      fileInputRef.current?.click()
                    }
                    className={`${dashboardStyles.dropzoneBase} ${
                      isDragging
                        ? dashboardStyles.dropzoneDragging
                        : validationErrors.questions
                        ? dashboardStyles.dropzoneError
                        : dashboardStyles.dropzoneNormal
                    }`}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" ||
                        e.key === " "
                      ) {
                        fileInputRef.current?.click();
                      }
                    }}
                    aria-label="Upload questions CSV"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv"
                      onChange={handleFileUpload}
                      className={
                        dashboardStyles.hiddenInput
                      }
                    />

                    <Upload
                      className={`${dashboardStyles.uploadIconBase} ${
                        isDragging
                          ? dashboardStyles.uploadIconDragging
                          : dashboardStyles.uploadIconNormal
                      }`}
                    />

                    <p
                      className={
                        dashboardStyles.dropzoneTextPrimary
                      }
                    >
                      {isDragging
                        ? "Drop your CSV file here"
                        : "Drag & drop or click to upload"}
                    </p>

                    <p
                      className={
                        dashboardStyles.dropzoneTextSecondary
                      }
                    >
                      Supports MCQ and Short Answer questions.
                      MCQ uses 4 options; Short Answer uses a
                      text answer. Optional columns: Image (picture
                      link), Flash_Items (a sequence of numbers shown
                      together for a few seconds), Flash_Seconds and
                      Timed_Seconds (questions shown only for that long).
                    </p>
                  </div>

                  {validationErrors.questions && (
                    <p
                      className={
                        dashboardStyles.errorMessage
                      }
                    >
                      <AlertCircle
                        className={
                          dashboardStyles.errorIcon
                        }
                      />
                      {validationErrors.questions}
                    </p>
                  )}

                  {questions.length > 0 && (
                    <div
                      className={
                        dashboardStyles.successContainer
                      }
                    >
                      <div
                        className={
                          dashboardStyles.successInner
                        }
                      >
                        <div
                          className={
                            dashboardStyles.successLeft
                          }
                        >
                          <CheckCircle
                            className={
                              dashboardStyles.successIcon
                            }
                          />

                          <div>
                            <p
                              className={
                                dashboardStyles.successText
                              }
                            >
                              {questions.length} questions loaded
                            </p>

                            <p className="text-xs text-gray-500 mt-1">
                              {mcqCount} MCQ{" • "}
                              {shortAnswerCount} Short Answer
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={() =>
                            setShowPreview(!showPreview)
                          }
                          className={
                            dashboardStyles.previewToggleButton
                          }
                        >
                          {showPreview ? (
                            <EyeOff
                              className={
                                dashboardStyles.previewIcon
                              }
                            />
                          ) : (
                            <Eye
                              className={
                                dashboardStyles.previewIcon
                              }
                            />
                          )}

                          {showPreview
                            ? "Hide Preview"
                            : "Show Preview"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* SUBMIT */}

                <div>
                  <button
                    onClick={handleSubmit}
                    disabled={!isFormValid || isUploading}
                    className={`${dashboardStyles.submitBase} ${
                      isFormValid
                        ? dashboardStyles.submitValid
                        : dashboardStyles.submitInvalid
                    }`}
                  >
                    {isFormValid ? (
                      <div
                        className={
                          dashboardStyles.submitInner
                        }
                      >
                        {isUploading
                          ? "Saving..."
                          : existingQuizForGrade
                          ? "Replace Quiz"
                          : "Create Quiz"}

                        <ChevronRight
                          className={
                            dashboardStyles.submitIcon
                          }
                        />
                      </div>
                    ) : (
                      "Fill all fields to continue"
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* PREVIEW CARD */}

            {showPreview && questions.length > 0 && (
              <div
                className={
                  dashboardStyles.previewCard
                }
              >
                <div
                  className={
                    dashboardStyles.previewHeader
                  }
                >
                  <div>
                    <h3
                      className={
                        dashboardStyles.previewTitle
                      }
                    >
                      Questions Preview
                    </h3>

                    <p
                      className={
                        dashboardStyles.previewSubtitle
                      }
                    >
                      Review all questions before creating quiz
                    </p>
                  </div>

                  <div
                    className={
                      dashboardStyles.previewRight
                    }
                  >
                    <div
                      className={
                        dashboardStyles.timeBadge
                      }
                    >
                      <Clock
                        className={
                          dashboardStyles.timeBadgeIcon
                        }
                      />

                      <span
                        className={
                          dashboardStyles.timeBadgeText
                        }
                      >
                        {timeLimit} min total
                      </span>
                    </div>

                    <span
                      className={
                        dashboardStyles.countBadge
                      }
                    >
                      {new Set(
                        questions.map((x, n) => x.group || `__single_${n}`)
                      ).size}{" "}
                      questions
                    </span>
                  </div>
                </div>

                {/* TOPICS FOUND IN THIS TEST */}
                {(() => {
                  const byTopic = new Map();
                  questions.forEach((q, i) => {
                    const k = q.section || "Not sure";
                    if (!byTopic.has(k)) byTopic.set(k, []);
                    byTopic.get(k).push(i + 1);
                  });
                  const rank = (n) => (TOPICS.indexOf(n) === -1 ? 99 : TOPICS.indexOf(n));
                  const rows = Array.from(byTopic.entries()).sort((a, b) => rank(a[0]) - rank(b[0]));
                  const unsure = byTopic.get("Not sure")?.length || 0;
                  return (
                    <div className="mx-4 mb-4 rounded-2xl border-2 border-[#e5672b]/30 bg-[#fff7f2] p-4">
                      <h4 className="mb-1 text-base font-bold text-[#1f2547]">Topics in this test</h4>
                      <p className="mb-3 text-sm text-gray-600">
                        Every question was read and given a main topic. You can change the topic of any question below.
                        The report card and the e-mail will use these topics.
                      </p>
                      <div className="space-y-2">
                        {rows.map(([name, nums]) => (
                          <div key={name} className="text-sm">
                            <span className="mr-2 inline-block rounded-full bg-[#1f2547] px-3 py-0.5 font-bold text-white">
                              {name} · {nums.length}
                            </span>
                            <span className="text-gray-600">Q{nums.join(", Q")}</span>
                          </div>
                        ))}
                      </div>
                      {unsure > 0 && (
                        <p className="mt-3 text-sm text-amber-700">
                          {unsure} question{unsure === 1 ? "" : "s"} marked "Not sure". Please choose a topic for
                          them below, or leave them as they are (they still count in the total score).
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* QUESTION LIST */}

                <div
                  className={
                    dashboardStyles.previewList
                  }
                >
                  {questions.map((q, idx) => {
                    // Only the FIRST part of a group draws the card;
                    // the other parts are drawn inside it.
                    if (
                      q.group &&
                      questions
                        .slice(0, idx)
                        .some((x) => x.group === q.group)
                    ) {
                      return null;
                    }

                    // The number of this test screen (rows of one group = one screen)
                    const screenNo =
                      new Set(
                        questions
                          .slice(0, idx)
                          .map((x, n) => x.group || `__single_${n}`)
                      ).size + 1;

                    const screenTotal = new Set(
                      questions.map((x, n) => x.group || `__single_${n}`)
                    ).size;

                    // GROUP CARD: one card, one answer box per part
                    if (q.group) {
                      const parts = questions.filter(
                        (x) => x.group === q.group
                      );

                      return (
                        <div
                          key={idx}
                          className={dashboardStyles.previewItem}
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={dashboardStyles.previewNumber}
                            >
                              {screenNo}
                            </div>

                            <div
                              className={dashboardStyles.previewContent}
                            >
                              <div className="mb-3">
                                <div className="flex items-center gap-2 mb-2">
                                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                                    {parts.length} questions on this screen
                                  </span>
                                </div>

                                <h4
                                  className={
                                    dashboardStyles.previewQuestion
                                  }
                                >
                                  <StackedText text={q.groupText || parts[0].question} />
                                </h4>
                              </div>

                              <div className="space-y-4">
                                {parts.map((part, k) => (
                                  <div
                                    key={k}
                                    className="rounded-xl border border-gray-200 bg-gray-50 p-4"
                                  >
                                    <p className="mb-3 text-base font-semibold text-gray-800">
                                      <span className="mr-2 text-indigo-600">
                                        ({String.fromCharCode(97 + k)})
                                      </span>
                                      <StackedText text={part.question} />
                                    </p>

                                    <QuestionExtras q={part} />
                                    {topicEditor(part)}

                                    {part.type === "mcq" ? (
                                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        {part.options.map((opt, oi) => (
                                          <div
                                            key={oi}
                                            className={`rounded-lg border px-3 py-2 text-sm ${
                                              part.answerKey ===
                                              letterForIndex(oi)
                                                ? "border-green-400 bg-green-50 font-semibold text-green-800"
                                                : "border-gray-200 bg-white text-gray-700"
                                            }`}
                                          >
                                            {letterForIndex(oi)}. {opt}
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <>
                                        <div className="w-full rounded-lg border border-orange-200 bg-white px-4 py-3 text-sm text-gray-400">
                                          Enter your answer...
                                        </div>

                                        <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-green-50 px-3 py-1.5">
                                          <CheckCircle
                                            size={16}
                                            className="text-green-600"
                                          />
                                          <span className="text-sm font-semibold text-green-700">
                                            Expected Answer:
                                          </span>
                                          <span className="text-sm text-gray-700">
                                            {part.answerText || "—"}
                                          </span>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                ))}
                              </div>

                              <div className="mt-3 flex justify-end">
                                <div
                                  className={dashboardStyles.positionText}
                                >
                                  Question {screenNo} of {screenTotal}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                    <div
                      key={idx}
                      className={
                        dashboardStyles.previewItem
                      }
                    >
                      <div className="flex items-start gap-3">

                        <div
                          className={
                            dashboardStyles.previewNumber
                          }
                        >
                          {screenNo}
                        </div>

                        <div
                          className={
                            dashboardStyles.previewContent
                          }
                        >

                          {/* QUESTION */}

                          <div className="mb-3">
                            <div className="flex items-center gap-2 mb-2">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                                  q.type ===
                                  "short_answer"
                                    ? "bg-orange-100 text-orange-700"
                                    : "bg-indigo-100 text-indigo-700"
                                }`}
                              >
                                {q.type ===
                                "short_answer"
                                  ? "Short Answer"
                                  : "MCQ"}
                              </span>
                            </div>

                            <h4
                              className={
                                dashboardStyles.previewQuestion
                              }
                            >
                              <StackedText text={q.question} />
                            </h4>
                          </div>

                          <QuestionExtras q={q} />
                          {topicEditor(q)}

                          {/* MCQ PREVIEW */}

                          {q.type === "mcq" ? (
                            <>
                              <div
                                className={
                                  dashboardStyles.optionsGrid
                                }
                              >
                                {q.options.map(
                                  (opt, oi) => {
                                    const letter =
                                      letterForIndex(oi);

                                    const isCorrect =
                                      q.answerKey ===
                                      letter;

                                    return (
                                      <div
                                        key={oi}
                                        className={`${
                                          dashboardStyles.optionItemBase
                                        } ${
                                          isCorrect
                                            ? dashboardStyles.optionItemCorrect
                                            : dashboardStyles.optionItemIncorrect
                                        }`}
                                      >
                                        <div className="flex items-center gap-3">
                                          <div
                                            className={`${
                                              dashboardStyles.optionLetterBase
                                            } ${
                                              isCorrect
                                                ? dashboardStyles.optionLetterCorrect
                                                : dashboardStyles.optionLetterIncorrect
                                            }`}
                                          >
                                            {letter}
                                          </div>

                                          <span
                                            className={
                                              isCorrect
                                                ? dashboardStyles.optionTextCorrect
                                                : dashboardStyles.optionTextIncorrect
                                            }
                                          >
                                            {opt || (
                                              <span
                                                className={
                                                  dashboardStyles.optionEmptyText
                                                }
                                              >
                                                Empty option
                                              </span>
                                            )}
                                          </span>

                                          {isCorrect && (
                                            <div
                                              className={
                                                dashboardStyles.correctIcon
                                              }
                                            >
                                              <CheckCircle
                                                className={
                                                  dashboardStyles.correctIconSvg
                                                }
                                              />
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  }
                                )}
                              </div>

                              <div
                                className={
                                  dashboardStyles.optionFooter
                                }
                              >
                                <div
                                  className={
                                    dashboardStyles.answerBadge
                                  }
                                >
                                  <CheckCircle
                                    className={
                                      dashboardStyles.answerBadgeIcon
                                    }
                                  />

                                  <span
                                    className={
                                      dashboardStyles.answerBadgeText
                                    }
                                  >
                                    Correct Answer:{" "}
                                    {q.answerKey || "Not found"}
                                  </span>
                                </div>

                                <div
                                  className={
                                    dashboardStyles.positionText
                                  }
                                >
                                  Question {screenNo} of{" "}
                                  {screenTotal}
                                </div>
                              </div>
                            </>
                          ) : (
                            /* SHORT ANSWER PREVIEW */

                            <div className="mt-3">
                              <div className="rounded-xl border-2 border-dashed border-orange-200 bg-orange-50 p-4">
                                <div className="flex items-center gap-2 mb-2">
                                  <FileText
                                    size={18}
                                    className="text-orange-600"
                                  />

                                  <span className="text-sm font-semibold text-orange-700">
                                    Student will enter a text answer
                                  </span>
                                </div>

                                <div className="w-full rounded-lg border border-orange-200 bg-white px-4 py-3 text-sm text-gray-400">
                                  Enter your answer...
                                </div>
                              </div>

                              <div className="mt-3 flex items-center justify-between gap-3">
                                <div className="inline-flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2">
                                  <CheckCircle
                                    size={16}
                                    className="text-green-600"
                                  />

                                  <span className="text-sm font-semibold text-green-700">
                                    Expected Answer:
                                  </span>

                                  <span className="text-sm text-gray-700">
                                    {q.answerText || "—"}
                                  </span>
                                </div>

                                <div
                                  className={
                                    dashboardStyles.positionText
                                  }
                                >
                                  Question {screenNo} of{" "}
                                  {screenTotal}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* CLASS TESTS */}

            <div className="mt-6 bg-white rounded-2xl shadow-xl overflow-hidden">
              <div className="p-5 border-b border-gray-200">
                <h2 className="text-xl font-bold text-gray-800">
                  Class Tests
                </h2>

                <p className="text-sm text-gray-500 mt-1">
                  Tests students can see. Uploading a test with the same
                  class name replaces it.
                </p>
              </div>

              {allQuizzes.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-400">
                  {loadingQuiz ? "Loading tests..." : "No tests created yet."}
                </div>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {allQuizzes.map((quiz) => (
                    <li
                      key={quiz._id}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4"
                    >
                      <div>
                        <p className="font-semibold text-gray-800">
                          {quiz.grade}
                        </p>

                        <p className="text-xs text-gray-500 mt-1">
                          {Array.isArray(quiz.questions)
                            ? quiz.questions.length
                            : quiz.totalQuestions || 0}{" "}
                          questions • {quiz.timeLimit} min • Updated{" "}
                          {formatDate(quiz.updatedAt || quiz.createdAt)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(quiz)}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-100"
                      >
                        <Trash2 size={15} />
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

          </div>

          <div className={dashboardStyles.rightColumn}>

            {/* QUICK TIPS */}

            <div
              className={
                dashboardStyles.tipsCard
              }
            >
              <h3
                className={
                  dashboardStyles.tipsTitle
                }
              >
                🚀 Quick Tips
              </h3>

              <ul
                className={
                  dashboardStyles.tipsList
                }
              >
                <li
                  className={
                    dashboardStyles.tipsItem
                  }
                >
                  <div
                    className={
                      dashboardStyles.tipsNumber
                    }
                  >
                    1
                  </div>

                  <span
                    className={
                      dashboardStyles.tipsText
                    }
                  >
                    All fields marked with * are required
                  </span>
                </li>

                <li
                  className={
                    dashboardStyles.tipsItem
                  }
                >
                  <div
                    className={
                      dashboardStyles.tipsNumber
                    }
                  >
                    2
                  </div>

                  <span
                    className={
                      dashboardStyles.tipsText
                    }
                  >
                    Preview questions before creating quiz
                  </span>
                </li>

                <li
                  className={
                    dashboardStyles.tipsItem
                  }
                >
                  <div
                    className={
                      dashboardStyles.tipsNumber
                    }
                  >
                    3
                  </div>

                  <span
                    className={
                      dashboardStyles.tipsText
                    }
                  >
                    Set appropriate time limit based on quiz difficulty
                  </span>
                </li>
              </ul>
            </div>

            {/* QUIZ SUMMARY */}

            <div
              className={
                dashboardStyles.summaryCard
              }
            >
              <h3
                className={
                  dashboardStyles.summaryTitle
                }
              >
                📊 Quiz Summary
              </h3>

              <div
                className={
                  dashboardStyles.summaryRow
                }
              >
                <span
                  className={
                    dashboardStyles.summaryLabel
                  }
                >
                  Grade/Class:
                </span>

                <span
                  className={
                    dashboardStyles.summaryValue
                  }
                >
                  {loadingQuiz
                    ? "Loading..."
                    : latestQuiz?.grade || "—"}
                </span>
              </div>

              <div
                className={
                  dashboardStyles.summaryRow
                }
              >
                <span
                  className={
                    dashboardStyles.summaryLabel
                  }
                >
                  Time Limit:
                </span>

                <div className="flex items-center gap-2">
                  <Clock
                    className={
                      dashboardStyles.summaryIcon
                    }
                  />

                  <span
                    className={
                      dashboardStyles.summaryValue
                    }
                  >
                    {loadingQuiz
                      ? "Loading..."
                      : `${latestQuiz?.timeLimit || 0} minutes`}
                  </span>
                </div>
              </div>

              <div
                className={
                  dashboardStyles.summaryRow
                }
              >
                <span
                  className={
                    dashboardStyles.summaryLabel
                  }
                >
                  Total Questions:
                </span>

                <span
                  className={
                    dashboardStyles.summaryValue
                  }
                >
                  {loadingQuiz
                    ? "..."
                    : latestQuizQuestions.length}
                </span>
              </div>

              <div
                className={
                  dashboardStyles.summaryRow
                }
              >
                <span
                  className={
                    dashboardStyles.summaryLabel
                  }
                >
                  MCQ Questions:
                </span>

                <span className="font-semibold text-indigo-600">
                  {loadingQuiz
                    ? "..."
                    : latestMcqCount}
                </span>
              </div>

              <div
                className={
                  dashboardStyles.summaryRow
                }
              >
                <span
                  className={
                    dashboardStyles.summaryLabel
                  }
                >
                  Short Answers:
                </span>

                <span className="font-semibold text-orange-600">
                  {loadingQuiz
                    ? "..."
                    : latestShortAnswerCount}
                </span>
              </div>

              <div
                className={
                  dashboardStyles.summaryStatusRow
                }
              >
                <span
                  className={
                    dashboardStyles.summaryLabel
                  }
                >
                  Status:
                </span>

                <span
                  className={`${
                    dashboardStyles.statusBadgeBase
                  } ${
                    latestQuiz
                      ? dashboardStyles.statusBadgeReady
                      : dashboardStyles.statusBadgeIncomplete
                  }`}
                >
                  {loadingQuiz
                    ? "Loading..."
                    : latestQuiz
                    ? "Complete"
                    : "No Quiz"}
                </span>
              </div>
            </div>
          </div>
        </div>
        </div>

        {/* TAB 2: ENROLLMENT TEST DATA (ranking, stats, overview, feedback, results) */}
        <div className={activeTab === "test" ? "" : "hidden"}>
            {/* RANKING BY ACCURACY + SPEED */}

            <RankingPanel results={studentResults} />

            {/* PLATFORM STATS */}

            <div
              className={
                dashboardStyles.summaryCard
              }
            >
              <h3
                className={
                  dashboardStyles.summaryTitle
                }
              >
                👥 Platform Stats
              </h3>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span
                    className={
                      dashboardStyles.summaryLabel
                    }
                  >
                    Total Registered Users
                  </span>

                  <div className="flex items-center gap-2">
                    <Users
                      className={
                        dashboardStyles.summaryIcon
                      }
                    />

                    <span
                      className={
                        dashboardStyles.summaryValue
                      }
                    >
                      {adminStats.totalUsers}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span
                    className={
                      dashboardStyles.summaryLabel
                    }
                  >
                    Total Logged In Users
                  </span>

                  <div className="flex items-center gap-2">
                    <CheckCircle
                      className={
                        dashboardStyles.summaryIcon
                      }
                    />

                    <span
                      className={
                        dashboardStyles.summaryValue
                      }
                    >
                      {adminStats.totalLoggedIn}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span
                    className={
                      dashboardStyles.summaryLabel
                    }
                  >
                    Login Rate
                  </span>

                  <div className="flex items-center gap-2">
                    <BarChart
                      className={
                        dashboardStyles.summaryIcon
                      }
                    />

                    <span className="text-green-600 font-semibold">
                      {adminStats.loggedInPercentage}%
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* OVERVIEW + FEEDBACK */}

            <AnalyticsPanel />

            {/* STUDENT RESULTS - Excel download only */}

            <div className="mt-6 bg-white rounded-2xl shadow-xl overflow-hidden">
              <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-gray-800">
                    Student Test Results
                  </h2>

                  <p className="text-sm text-gray-500 mt-1">
                    Download all submitted results as an Excel file. It
                    also shows how much time each student was away from
                    the test.
                  </p>
                </div>

                <button
                  onClick={exportResultsToExcel}
                  disabled={isExporting}
                  className="flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
                >
                  <Download size={18} />
                  {isExporting ? "Preparing Excel..." : "Download Excel"}
                </button>
              </div>
            </div>
        </div>

        {/* TAB: SEND TEST (personal 24-hour test links by e-mail) */}
        <div className={activeTab === "sendtest" ? "" : "hidden"}>
          <SendTestPanel />
        </div>

        {/* TAB: REGISTRATIONS (children who filled the registration form, send their test link) */}
        <div className={activeTab === "pilot" ? "" : "hidden"}>
          <PilotResponsesPanel />
        </div>

        {/* TAB: ENROLLMENTS (who enrolled, in which plan) */}
        <div className={activeTab === "enrollments" ? "" : "hidden"}>
          <EnrollmentsPanel />
        </div>

        {/* TAB: LIVE CLASSES (class date, time, links, recording) */}
        <div className={activeTab === "liveclasses" ? "" : "hidden"}>
          <LiveClassesPanel />
        </div>

        {/* TAB: ATTENDANCE (who attended each live class, export) */}
        <div className={activeTab === "attendance" ? "" : "hidden"}>
          <AttendancePanel />
        </div>

        {/* TAB 3: SPEED MATH GAMES */}
        <div className={activeTab === "games" ? "" : "hidden"}>
            {/* SPEED MATH GAMES (who signed in on the games website) */}
            <GamesPanel />

        </div>

        {/* TAB 4: REPORT CARDS */}
        <div className={activeTab === "report" ? "" : "hidden"}>
          <ReportCard results={studentResults} quizzes={allQuizzes} />
        </div>

        <div className={activeTab === "batches" ? "" : "hidden"}>
          <BatchesPanel results={studentResults} quizzes={allQuizzes} />
        </div>

        {/* TAB: TEACHERS (teachers, their batches, class link of every batch class) */}
        <div className={activeTab === "teachers" ? "" : "hidden"}>
          <TeachersPanel />
        </div>

      </div>

      {/* REPLACE TEST CONFIRM */}
      {showReplaceConfirm && (
        <div className="fixed inset-0 z-[10060] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setShowReplaceConfirm(false)}
          />
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-800">
              Replace "{grade.trim()}"?
            </h3>
            <p className="mt-2 text-sm leading-6 text-gray-600">
              A test for this class already exists. The old questions will be
              replaced by the {questions.length} new questions. Other classes
              are not changed, and past student results are kept.
            </p>
            <p className="mt-2 text-xs text-amber-600">
              Tip: avoid replacing a test while students are taking it.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowReplaceConfirm(false)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={performUpload}
                className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-700"
              >
                Yes, replace
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE TEST CONFIRM */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[10060] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => !isDeleting && setDeleteTarget(null)}
          />
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-800">
              Delete "{deleteTarget.grade}"?
            </h3>
            <p className="mt-2 text-sm leading-6 text-gray-600">
              Students will no longer see this test. Past student results are
              kept. This cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteQuiz}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {isDeleting ? "Deleting..." : "Yes, delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PROCTORING EVIDENCE MODAL */}
      {showEvidenceModal && (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70" onClick={() => setShowEvidenceModal(false)} />
          <div className="relative w-full max-w-5xl max-h-[90vh] overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800">📷 Proctoring Evidence</h3>
                <p className="text-sm text-gray-500 mt-1">{selectedEvidenceStudent} • {evidenceSnapshots.length} images</p>
              </div>
              <button type="button" onClick={() => setShowEvidenceModal(false)} className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100">✕</button>
            </div>
            <div className="max-h-[75vh] overflow-y-auto p-5">
              {loadingEvidence ? (
                <div className="py-16 text-center text-gray-500">Loading evidence...</div>
              ) : evidenceSnapshots.length === 0 ? (
                <div className="py-16 text-center text-gray-500">No snapshots found for this test.</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {[...evidenceSnapshots].sort((a, b) => (b.eventType === "registered_photo") - (a.eventType === "registered_photo")).map((item) => (
                    <div key={item._id} className={`overflow-hidden rounded-xl border bg-gray-50 ${item.eventType === "registered_photo" ? "border-emerald-400 ring-2 ring-emerald-200" : "border-gray-200"}`}>
                      <img src={imageSrc(item.imageUrl)} alt={item.eventType || "Proctoring evidence"} className="h-52 w-full object-cover bg-black" />
                      <div className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`rounded-full px-2 py-1 text-xs font-bold ${item.eventType === "registered_photo" ? "bg-emerald-100 text-emerald-700" : "bg-indigo-100 text-indigo-700"}`}>{item.eventType === "registered_photo" ? "registered photo" : (item.eventType || "periodic").replaceAll("_", " ")}</span>
                          <span className="text-xs text-gray-500">{item.capturedAt ? new Date(item.capturedAt).toLocaleTimeString() : ""}</span>
                        </div>
                        <p className="mt-2 text-xs text-gray-600">{item.eventType === "registered_photo" ? "Photo taken by the student before the test started (green circle)" : item.eventType === "periodic" ? "Periodic evidence" : `Proctoring event: ${(item.eventType || "evidence").replaceAll("_", " ")}`}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOAST */}

      {toast.show && (
        <div
          className={`${
            dashboardStyles.toastOuter
          } ${
            toast.show
              ? dashboardStyles.toastVisible
              : dashboardStyles.toastHidden
          }`}
        >
          <div
            className={`${
              dashboardStyles.toastInner
            } ${
              toast.type === "success"
                ? dashboardStyles.toastSuccess
                : toast.type === "error"
                ? dashboardStyles.toastError
                : dashboardStyles.toastInfo
            }`}
          >
            <div className="flex items-start gap-3">
              {toast.type === "success" ? (
                <CheckCircle
                  className={
                    dashboardStyles.toastIconSuccess
                  }
                />
              ) : toast.type === "error" ? (
                <XCircle
                  className={
                    dashboardStyles.toastIconError
                  }
                />
              ) : (
                <AlertCircle
                  className={
                    dashboardStyles.toastIconInfo
                  }
                />
              )}

              <div className="flex-1">
                <p
                  className={`${
                    dashboardStyles.toastTextBase
                  } ${
                    toast.type === "success"
                      ? dashboardStyles.toastTextSuccess
                      : toast.type === "error"
                      ? dashboardStyles.toastTextError
                      : dashboardStyles.toastTextInfo
                  }`}
                >
                  {toast.message}
                </p>
              </div>

              <button
                onClick={() =>
                  setToast((prev) => ({
                    ...prev,
                    show: false,
                  }))
                }
                className={
                  dashboardStyles.toastCloseButton
                }
                aria-label="Close"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;