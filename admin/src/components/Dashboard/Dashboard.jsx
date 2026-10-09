import React, { useEffect, useState, useRef } from "react";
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
  RefreshCw,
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
      });
    }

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

    const shortAnswerCount =
      parsedQuestions.filter(
        (q) => q.type === "short_answer"
      ).length;

    setToast({
      show: true,
      type: "success",
      message:
        `${parsedQuestions.length} questions loaded successfully ` +
        `(${mcqCount} MCQ, ${shortAnswerCount} Short Answer)`,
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
        questions,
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
     ========================================================= */

  const exportResultsToExcel = () => {
    if (!Array.isArray(studentResults) || studentResults.length === 0) {
      setToast({ show: true, type: "error", message: "No student results available to export" });
      return;
    }

    try {
      const excelData = studentResults.map((result, index) => {
        const questionTimes = Array.isArray(result.questionTimes) ? result.questionTimes : [];
        const getQuestionTime = (questionNumber) => {
          const question = questionTimes.find(
            (item) => Number(item.questionNumber) === Number(questionNumber)
          );
          return question ? `${Number(question.timeTaken) || 0}s` : "0s";
        };

        const getSubmissionReason = () => {
          if (result.submissionReason === "screen_navigation") return "Auto submitted - left quiz screen twice";
          if (result.submissionReason === "screen_navigation_warning") return "Left quiz screen before submission";
          if (result.submissionReason === "time_up") return "Time limit exceeded";
          return "Manual submission";
        };

        return {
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
          "Total Time": formatTime(result.timeTaken),
          "Q1 Time": getQuestionTime(1), "Q2 Time": getQuestionTime(2),
          "Q3 Time": getQuestionTime(3), "Q4 Time": getQuestionTime(4),
          "Q5 Time": getQuestionTime(5), "Q6 Time": getQuestionTime(6),
          "Q7 Time": getQuestionTime(7), "Q8 Time": getQuestionTime(8),
          "Q9 Time": getQuestionTime(9), "Q10 Time": getQuestionTime(10),
          "Q11 Time": getQuestionTime(11), "Q12 Time": getQuestionTime(12),
          "Q13 Time": getQuestionTime(13), "Q14 Time": getQuestionTime(14),
          "Q15 Time": getQuestionTime(15),
          "Screen Violations": result.screenViolations ?? 0,
          "Proctoring Evidence": result.userId ? "View Images" : "—",
          "Submission Reason": getSubmissionReason(),
          "Submitted": formatDate(result.createdAt || result.startDate),
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(excelData);

      const evidenceColumnIndex = excelData.length > 0
        ? Object.keys(excelData[0]).indexOf("Proctoring Evidence")
        : -1;

      if (evidenceColumnIndex !== -1) {
        studentResults.forEach((result, index) => {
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

      worksheet["!cols"] = [
        {wch:5},{wch:22},{wch:32},{wch:32},{wch:16},{wch:16},{wch:16},{wch:12},{wch:12},{wch:12},{wch:14},
        {wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},{wch:10},
        {wch:20},{wch:20},{wch:45},{wch:25}
      ];

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Student Results");

      const fileName = `SPEED_MATH_STUDENT_RESULTS_${new Date().toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(workbook, fileName);

      setToast({ show: true, type: "success", message: "Student results exported to Excel successfully" });
    } catch (error) {
      console.log("EXCEL EXPORT ERROR:", error);
      setToast({ show: true, type: "error", message: "Failed to export student results" });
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

        {/* GRID */}

        <div className={dashboardStyles.grid}>

          {/* LEFT / MAIN COLUMN */}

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
                      text answer.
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
                      {questions.length} questions
                    </span>
                  </div>
                </div>

                {/* QUESTION LIST */}

                <div
                  className={
                    dashboardStyles.previewList
                  }
                >
                  {questions.map((q, idx) => (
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
                          {idx + 1}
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
                              {q.question}
                            </h4>
                          </div>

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
                                  Question {idx + 1} of{" "}
                                  {questions.length}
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
                                  Question {idx + 1} of{" "}
                                  {questions.length}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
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

            {/* STUDENT RESULTS */}

            <div className="mt-6 bg-white rounded-2xl shadow-xl overflow-hidden">
              <div className="p-5 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-gray-800">
                    Student Test Results
                  </h2>

                  <p className="text-sm text-gray-500 mt-1">
                    View submitted test results from students
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    onClick={exportResultsToExcel}
                    disabled={loadingResults || studentResults.length === 0}
                    className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
                  >
                    <Download size={16} />
                    Export Excel
                  </button>

                  <button
                    onClick={async () => {
                      await loadStudentResults();
                      await loadLatestQuiz();
                    }}
                    disabled={loadingResults || loadingQuiz}
                    className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-purple-600 text-white text-sm font-semibold hover:bg-purple-700 disabled:opacity-50"
                  >
                    <RefreshCw
                      size={16}
                      className={loadingResults || loadingQuiz ? "animate-spin" : ""}
                    />
                    {loadingResults || loadingQuiz ? "Loading..." : "Refresh Results"}
                  </button>
                </div>
              </div>

              {!loadingResults &&
                studentResults.length === 0 && (
                  <div className="p-10 text-center">
                    <FileText
                      size={48}
                      className="mx-auto text-gray-300 mb-3"
                    />

                    <h3 className="text-lg font-semibold text-gray-600">
                      No student results yet
                    </h3>

                    <p className="text-sm text-gray-400 mt-1">
                      Submitted test results will appear here.
                    </p>
                  </div>
                )}

              {studentResults.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold text-gray-600">
                          #
                        </th>

                        <th className="px-4 py-3 text-left font-semibold text-gray-600">
                          Student
                        </th>

                        <th className="px-4 py-3 text-left font-semibold text-gray-600">
                          Contact
                        </th>

                        <th className="px-4 py-3 text-left font-semibold text-gray-600">
                          Test
                        </th>

                        <th className="px-4 py-3 text-center font-semibold text-gray-600">
                          Questions
                        </th>

                        <th className="px-4 py-3 text-center font-semibold text-gray-600">
                          Correct
                        </th>

                        <th className="px-4 py-3 text-center font-semibold text-gray-600">
                          Wrong
                        </th>

                        <th className="px-4 py-3 text-center font-semibold text-gray-600">
                          Accuracy
                        </th>

                        <th className="px-4 py-3 text-center font-semibold text-gray-600">
                          Total Time
                        </th>

                        <th className="px-4 py-3 text-center font-semibold text-gray-600">
                          Question-wise Time
                        </th>

                        <th className="px-4 py-3 text-center font-semibold text-gray-600">
                          Screen Violations
                        </th>

                        <th className="px-4 py-3 text-center font-semibold text-gray-600">
                          Proctoring Evidence
                        </th>

                        <th className="px-4 py-3 text-left font-semibold text-gray-600">
                          Submission Reason
                        </th>

                        <th className="px-4 py-3 text-left font-semibold text-gray-600">
                          Submitted
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-gray-100">
                      {studentResults.map(
                        (result, index) => (
                          <tr
                            key={
                              result._id || index
                            }
                            className="hover:bg-gray-50"
                          >
                            <td className="px-4 py-4 text-gray-500">
                              {index + 1}
                            </td>

                            <td className="px-4 py-4">
                              <div className="font-semibold text-gray-800">
                                {result.studentName ||
                                  "—"}
                              </div>

                              <div className="text-xs text-gray-400 mt-1">
                                ID:{" "}
                                {result.userId || "—"}
                              </div>
                            </td>

                            <td className="px-4 py-4">
                              <div className="text-gray-700">
                                {result.email || "—"}
                              </div>

                              <div className="text-gray-500 text-xs mt-1">
                                {result.phone || "—"}
                              </div>
                            </td>

                            <td className="px-4 py-4">
                              <div className="font-medium text-gray-700">
                                {result.grade || "—"}
                              </div>
                            </td>

                            <td className="px-4 py-4 text-center text-gray-700">
                              {result.totalQuestions ?? 0}
                            </td>

                            <td className="px-4 py-4 text-center">
                              <span className="inline-flex items-center gap-1 text-green-600 font-semibold">
                                <CheckCircle size={15} />
                                {result.correct ?? 0}
                              </span>
                            </td>

                            <td className="px-4 py-4 text-center">
                              <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                                <XCircle size={15} />
                                {result.wrong ?? 0}
                              </span>
                            </td>

                            <td className="px-4 py-4 text-center">
                              <span className="font-bold text-blue-600">
                                {result.accuracy ?? 0}%
                              </span>
                            </td>

                            <td className="px-4 py-4 text-center">
                              <span className="inline-flex items-center gap-1 text-gray-600">
                                <Clock size={15} />
                                {formatTime(
                                  result.timeTaken
                                )}
                              </span>
                            </td>

                            <td className="px-4 py-4">
                              {Array.isArray(
                                result.questionTimes
                              ) &&
                              result.questionTimes
                                .length > 0 ? (
                                <div className="flex flex-wrap gap-1.5 min-w-[220px]">
                                  {result.questionTimes.map(
                                    (
                                      item,
                                      qIndex
                                    ) => (
                                      <span
                                        key={`${result._id || index}-q-${item.questionNumber ?? qIndex + 1}`}
                                        className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700"
                                      >
                                        Q
                                        {item.questionNumber ??
                                          qIndex + 1}
                                        :{" "}
                                        {formatTime(
                                          item.timeTaken
                                        )}
                                      </span>
                                    )
                                  )}
                                </div>
                              ) : (
                                <span className="text-gray-400">
                                  —
                                </span>
                              )}
                            </td>

                            <td className="px-4 py-4 text-center">
                              <span
                                className={`inline-flex items-center justify-center min-w-[32px] px-2 py-1 rounded-full text-xs font-bold ${
                                  (result.screenViolations ??
                                    0) > 0
                                    ? "bg-red-100 text-red-700"
                                    : "bg-green-100 text-green-700"
                                }`}
                              >
                                {result.screenViolations ?? 0}
                              </span>
                            </td>

                            <td className="px-4 py-4 text-center">
                              {result.userId ? (
                                <button
                                  type="button"
                                  onClick={() => openProctoringEvidence(result)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                                >
                                  <Eye size={14} />
                                  View Images
                                </button>
                              ) : (
                                <span className="text-gray-400">—</span>
                              )}
                            </td>

                            <td className="px-4 py-4 min-w-[240px]">
                              <span
                                className={`inline-flex px-2 py-1 rounded-full text-xs font-semibold ${
                                  result.submissionReason ===
                                  "screen_navigation"
                                    ? "bg-red-100 text-red-700"
                                    : result.submissionReason ===
                                      "time_up"
                                    ? "bg-yellow-100 text-yellow-700"
                                    : "bg-green-100 text-green-700"
                                }`}
                              >
                                {result.submissionReason ===
                                "screen_navigation"
                                  ? "Auto submitted - left quiz screen twice"
                                  : result.submissionReason ===
                                    "screen_navigation_warning"
                                  ? "Left quiz screen before submission"
                                  : result.submissionReason ===
                                    "time_up"
                                  ? "Time limit exceeded"
                                  : "Manual submission"}
                              </span>
                            </td>

                            <td className="px-4 py-4 text-gray-500 whitespace-nowrap">
                              {formatDate(
                                result.createdAt ||
                                  result.startDate
                              )}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN */}

          <div className={dashboardStyles.rightColumn}>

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
                  {evidenceSnapshots.map((item) => (
                    <div key={item._id} className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
                      <img src={imageSrc(item.imageUrl)} alt={item.eventType || "Proctoring evidence"} className="h-52 w-full object-cover bg-black" />
                      <div className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-indigo-100 px-2 py-1 text-xs font-bold text-indigo-700">{(item.eventType || "periodic").replaceAll("_", " ")}</span>
                          <span className="text-xs text-gray-500">{item.capturedAt ? new Date(item.capturedAt).toLocaleTimeString() : ""}</span>
                        </div>
                        <p className="mt-2 text-xs text-gray-600">{item.eventType === "periodic" ? "Periodic evidence" : `Proctoring event: ${(item.eventType || "evidence").replaceAll("_", " ")}`}</p>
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
