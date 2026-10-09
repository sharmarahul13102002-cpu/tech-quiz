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
} from "lucide-react";
import { useApi } from "../../services/api/api.js";
import DetailsScreen from "../DetailsScreen/DetailsScreen";
import InstructionsScreen from "../InstructionsScreen/InstructionsScreen";
import WelcomeHero from "../WelcomeHero/WelcomeHero";
import PostLoginLoader from "../WelcomeHero/PostLoginLoader";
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
// The 3rd screen violation (tab switch or leaving full screen) ends the test.
// Violations 1 and 2 only show a warning.
const MAX_SCREEN_VIOLATIONS = 3;

// TESTING MODE: while this is true, a student can take the same test again and
// again (the "already submitted" result is not restored).
// BEFORE GOING LIVE: change this to false.
const ALLOW_RETAKE_FOR_TESTING = true;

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

  const captureProctoringSnapshot = async (eventType = "periodic") => {
    // Do not use isQuizStarted here. React state updates are asynchronous, and
    // this function is also called from the start sequence before the next render.
    // proctoringActiveRef is the authoritative guard for an active evidence session.
    if (!proctoringActiveRef.current || !cameraStreamRef.current || !cameraVideoRef.current) {
      console.warn("PROCTORING SNAPSHOT SKIPPED: camera/session not ready", {
        eventType,
        active: proctoringActiveRef.current,
        hasStream: !!cameraStreamRef.current,
        hasVideo: !!cameraVideoRef.current,
      });
      return false;
    }

    const video = cameraVideoRef.current;
    if (!video.videoWidth || !video.videoHeight) return;

    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.72)
      );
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

  const recordProctoringEvent = async (eventType) => {
    if (!proctoringActiveRef.current) return;
    if (!canCaptureProctoringEvent(eventType)) return;
    await captureProctoringSnapshot(eventType);
  };

  const initializeFaceDetection = async () => {
    try {
      if (faceDetectorRef.current) return faceDetectorRef.current;

      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm"
      );

      faceDetectorRef.current = await FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_detector/short_range/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        minDetectionConfidence: 0.55,
      });

      return faceDetectorRef.current;
    } catch (error) {
      console.error("FACE DETECTION INIT ERROR:", error);
      return null;
    }
  };

  const startVoiceMonitoring = async () => {
    try {
      if (!cameraStreamRef.current || voiceCheckIntervalRef.current) return;

      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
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
      voiceCheckIntervalRef.current = setInterval(() => {
        if (!proctoringActiveRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const normalized = (data[i] - 128) / 128;
          sum += normalized * normalized;
        }
        const rms = Math.sqrt(sum / data.length);
        if (rms > 0.08) recordProctoringEvent("voice_activity");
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
    setProctoringStatus("Stopped");
  };

  // Handle one NEW multiple-person incident. The face detector runs every 2.5s,
  // so this function deliberately ignores repeated detections until the number
  // of visible faces goes below 2 again.
  const handleMultiplePeopleDetected = async () => {
    if (
      !proctoringActiveRef.current ||
      !isQuizStarted ||
      isSubmitted ||
      reviewMode ||
      hasAutoSubmittedRef.current ||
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

    if (nextWarningCount === 1) {
      setMultiplePeopleWarningMessage(
        "⚠️ Warning 1: Multiple people detected. Please ensure only the candidate is visible."
      );
      setShowMultiplePeopleWarning(true);

      // Keep the first warning visible briefly, then allow the test to continue.
      if (multiplePeopleWarningTimeoutRef.current) {
        clearTimeout(multiplePeopleWarningTimeoutRef.current);
      }
      multiplePeopleWarningTimeoutRef.current = setTimeout(() => {
        setShowMultiplePeopleWarning(false);
        multiplePeopleWarningTimeoutRef.current = null;
      }, 5000);

      await recordProctoringEvent("multiple_people");
      return;
    }

    // Second separate incident: lock submission immediately.
    hasAutoSubmittedRef.current = true;
    autoSubmissionInProgressRef.current = true;
    setShowNavigationWarning(false);
    setShowStudentDetailsModal(false);
    setShowSubmitModal(false);
    setMultiplePeopleWarningMessage(
      "⚠️ Multiple people detected again. Your test has been automatically submitted."
    );
    setShowMultiplePeopleWarning(true);

    // Always capture the second violation as evidence, even if the normal
    // event cooldown would otherwise block another multiple_people snapshot.
    await captureProctoringSnapshot("multiple_people");

    // Give the student a moment to see the final warning before submission.
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (proctoringWarningStillActive()) {
      await confirmSubmit("multiple_people");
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
    multiplePeopleIncidentRef.current = false;
    multiplePeopleWarningCountRef.current = 0;
    setMultiplePeopleWarningCount(0);
    setShowMultiplePeopleWarning(false);
    setMultiplePeopleWarningMessage("");
    setProctoringStatus("Monitoring");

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
        if (!proctoringActiveRef.current || !cameraVideoRef.current) return;
        try {
          const result = detector.detectForVideo(cameraVideoRef.current, Date.now());
          const count = result?.detections?.length || 0;

          if (count >= 2) {
            await handleMultiplePeopleDetected();
          } else {
            // Fewer than two faces means the previous multiple-person incident
            // has ended. A later multiple-person detection can therefore count
            // as the next warning.
            multiplePeopleIncidentRef.current = false;

            if (count === 0) {
              await recordProctoringEvent("no_face");
            }
          }
        } catch (error) {
          console.error("FACE DETECTION ERROR:", error);
        }
      }, 2500);
    }

    await startVoiceMonitoring();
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

      if (cameraStreamRef.current) return true;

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

      const videoTrack = stream.getVideoTracks?.()[0];
      if (videoTrack) {
        videoTrack.addEventListener("ended", () => {
          if (proctoringActiveRef.current || cameraStreamRef.current) {
            setCameraError("Camera disconnected. Please reconnect the camera.");
            setProctoringStatus("Camera disconnected");
          }
        });
      }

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
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }

    setCameraStream(null);

    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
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
        const userText = String(userAns).trim().toLowerCase();
        const correctText = String(q.answerText || q.correctAnswerText || "")
          .trim()
          .toLowerCase();

        if (correctText && userText === correctText) {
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

  // Manage Time Up: Auto-submit quiz, calculate score, save result, and update UI state
  const handleTimeUp = async () => {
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

      await request("/result/save-result", "POST", {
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
        questionTimes: questions.map((_, index) => ({
          questionNumber: index + 1,
          timeTaken: questionTimesRef.current[index] || 0,
        })),
        startDate: new Date(),
        screenViolations: screenViolationCountRef.current,
        submissionReason: "time_up",
      });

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

      // Everything is ready: show the banner loading screen.
      setShowStartLoading(true);
    } finally {
      setIsStartingTest(false);
    }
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

    testGraceUntilRef.current = Date.now() + 2500;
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
        const data = await request("/admin/quizzes");

        console.log("REAL DB:", data);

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
    if (!entryForm.group) errors.group = "Please choose your class group";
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

  const handleShortAnswerChange = (answer) => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;

    const newAnswers = {
      ...userAnswers,
      [currentQuestion]: answer,
    };

    setUserAnswers(newAnswers);

    const newCompleted = new Set(completedQuestions);
    if (String(answer).trim() !== "") {
      newCompleted.add(currentQuestion);
    } else {
      newCompleted.delete(currentQuestion);
    }

    setCompletedQuestions(newCompleted);

    persistProgressForLevel(selectedTech, selectedLevel, {
      ...progressByTech[selectedTech]?.[selectedLevel],
      userAnswers: newAnswers,
      completedQuestions: Array.from(newCompleted),
      questionTimes: questionTimesRef.current,
    });
  };

  const handleAnswerSelect = (answerIndex) => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;

    const newAnswers = {
      ...userAnswers,
      [currentQuestion]: answerIndex,
    };

    setUserAnswers(newAnswers);

    const newCompleted = new Set(completedQuestions);
    newCompleted.add(currentQuestion);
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
    setVisitedQuestions((prev) => {
      if (prev.has(currentQuestion)) return prev;
      const next = new Set(prev);
      next.add(currentQuestion);
      return next;
    });
  }, [isQuizStarted, isSubmitted, currentQuestion]);

  const toggleMarkForReview = () => {
    if (!isQuizStarted || isSubmitted || reviewMode) return;
    setMarkedForReview((prev) => {
      const next = new Set(prev);
      if (next.has(currentQuestion)) next.delete(currentQuestion);
      else next.add(currentQuestion);
      return next;
    });
  };

  const handleQuestionNavigation = (direction) => {
    if (!isQuizStarted && !reviewMode) return;

    const questions = getQuestions();

    // Review/submitted mode does not track question time
    if (isSubmitted || reviewMode) {
      if (direction === "prev" && currentQuestion > 0) {
        setCurrentQuestion(currentQuestion - 1);
      } else if (
        direction === "next" &&
        currentQuestion < questions.length - 1
      ) {
        setCurrentQuestion(currentQuestion + 1);
      }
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

    if (direction === "prev" && currentQuestion > 0) {
      setCurrentQuestion(currentQuestion - 1);
      questionStartedAtRef.current = Date.now();
    } else if (
      direction === "next" &&
      currentQuestion < questions.length - 1
    ) {
      setCurrentQuestion(currentQuestion + 1);
      questionStartedAtRef.current = Date.now();
    }

    // Persist latest timing immediately
    persistProgressForLevel(selectedTech, selectedLevel, {
      currentQuestion:
        direction === "prev" && currentQuestion > 0
          ? currentQuestion - 1
          : direction === "next" && currentQuestion < questions.length - 1
            ? currentQuestion + 1
            : currentQuestion,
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
    const isProctoringAutoSubmit = isScreenAutoSubmit || isMultiplePeopleAutoSubmit;

    if (isProctoringAutoSubmit) {
      autoSubmissionInProgressRef.current = true;
      hasAutoSubmittedRef.current = true;
      setShowNavigationWarning(false);
      setShowStudentDetailsModal(false);
      setShowSubmitModal(false);
    }

    if (isSubmitted && !isProctoringAutoSubmit) return;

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

      // 🚀 Step 6: Backend Call
      await request("/result/save-result", "POST", {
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
        questionTimes: questions.map((_, index) => ({
          questionNumber: index + 1,
          timeTaken: questionTimesRef.current[index] || 0,
        })),
        startDate: new Date(),
        screenViolations: screenViolationCountRef.current,
        submissionReason,
      });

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

  // Counts one screen violation (tab switch, window switch or leaving full
  // screen). The first 2 warn, the 3rd automatically submits the test.
  const registerScreenViolation = (source) => {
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

  // Anti-navigation: first 2 exits warn, 3rd exit auto-submits the test.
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
      const userText = String(answer).trim().toLowerCase();
      const correctText = String(
        question.answerText || question.correctAnswer || ""
      ).trim().toLowerCase();
      return userText === correctText ? "correct" : "incorrect";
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

  // compute boolean for "is mobile" usage in markup
  // NOTE: treat widths < 1024 (lg) as mobile/tablet for layout/overlay behavior
  const isMobile = windowWidth < 1024;

  // ======= New small UI additions (non-functional) =======
  // Determine if current question is filled (answered) so we can show blue light
  const isCurrentAnswered =
    userAnswers[currentQuestion] !== undefined &&
    userAnswers[currentQuestion] !== -1;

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
    const groupOptions = [
      { key: "1-2", name: "Grade 1-2" },
      { key: "3-4", name: "Grade 3-4" },
      { key: "5-7", name: "Grade 5-7" },
    ].map((g) => {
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
          `This test has ${totalQuestions} questions and a time limit of ${minutes} minutes.`,
          "The timer starts when your test opens, after the loading screen. It cannot be paused.",
          "You can move between questions using the Question Palette, or the Previous and Next buttons. You can change an answer any time before you submit.",
          "Your answers are saved automatically.",
          "When the time is over, your test is submitted automatically. If you finish early, click Submit.",
        ],
      },
      {
        title: "Before you begin",
        items: [
          "Allow camera permission when your browser asks. Keep your camera on and your face clearly visible during the whole test.",
          "Only you should be in front of the camera. Photos are taken during the test for monitoring.",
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
        timeMinutes={minutes}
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

          {/* Sidebar Content */}
          <div className={sidebarStyles.sidebarContent}>
            {isQuizStarted && !isSubmitted ? (
              // While a test is running, the list of tests is hidden so the
              // student cannot open or switch to another test.
              <div className="mx-2 mt-4 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-center">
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
                  const isAnsweredAt = (i) =>
                    userAnswers[i] !== undefined &&
                    userAnswers[i] !== -1 &&
                    userAnswers[i] !== "";
                  const answeredCount = paletteQuestions.filter((_, i) =>
                    isAnsweredAt(i),
                  ).length;
                  const notAnsweredCount = paletteQuestions.filter(
                    (_, i) => !isAnsweredAt(i) && visitedQuestions.has(i),
                  ).length;
                  const unattemptedCount =
                    paletteQuestions.length - answeredCount - notAnsweredCount;
                  const markedCount = paletteQuestions.filter((_, i) =>
                    markedForReview.has(i),
                  ).length;

                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                      <p className="mb-2 text-sm font-semibold text-slate-800">
                        Question Palette
                      </p>

                      {/* Numbered grid */}
                      <div className="grid max-h-48 grid-cols-5 gap-2 overflow-y-auto p-1">
                        {paletteQuestions.map((_, i) => {
                          const answered = isAnsweredAt(i);
                          const visited = visitedQuestions.has(i);
                          let boxColor =
                            "bg-slate-100 text-slate-600 border-slate-300"; // Unattempted
                          if (answered)
                            boxColor =
                              "bg-green-500 text-white border-green-600"; // Answered
                          else if (visited)
                            boxColor = "bg-red-500 text-white border-red-600"; // Not Answered
                          const marked = markedForReview.has(i);
                          if (marked)
                            boxColor =
                              "bg-purple-600 text-white border-purple-700"; // Marked for review

                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                handleDirectQuestionClick(i);
                                if (windowWidth < 1024) setIsSidebarOpen(false);
                              }}
                              title={`Question ${i + 1}`}
                              className={`relative flex h-9 items-center justify-center rounded-lg border text-sm font-semibold ${boxColor} ${
                                i === currentQuestion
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
                            {questions.length}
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
                              `This test has ${questions.length} questions and a time limit of ${getTimeLimit(selectedTech, selectedLevel) / 60} minutes.`,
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
                            ],
                          },
                          {
                            title: "Rules you must follow",
                            tone: "text-rose-700 bg-rose-50 border-rose-100",
                            items: [
                              "The test opens in full screen. Do not exit full screen.",
                              "Do not switch to another tab or window.",
                              "If you leave full screen or switch tabs, you get a warning. You get 2 warnings. On the 3rd time, your test is submitted automatically.",
                              "If more than one person is seen in the camera, you get a warning. If it happens again, your test is submitted automatically.",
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
                  const totalQs = questions.length || 1;
                  const answeredCount = questions.filter((_, i) => {
                    const a = userAnswers[i];
                    return (
                      a !== undefined &&
                      a !== null &&
                      a !== -1 &&
                      !(typeof a === "string" && a.trim() === "")
                    );
                  }).length;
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
                            {groupName} Quiz
                            {reviewMode && (
                              <span className="ml-3 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                                Review Mode
                              </span>
                            )}
                          </h1>
                        </div>

                        {/* Running timer (green) */}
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
                      </div>

                      {/* Progress */}
                      <div className="mt-5">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="font-semibold text-green-700">
                            Attempted: {answeredCount} / {questions.length} ({percentDone}%)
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
                {!isSubmitted && !reviewMode && timeLeft < 60 && (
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
                {/* Question status badge */}
                <div className={sidebarStyles.questionHeader}>
                  <div className={sidebarStyles.questionIconContainer}>
                    <div className={sidebarStyles.questionIcon}>
                      <Target size={24} />
                    </div>
                    <div>
                      <h2 className={sidebarStyles.questionTextContainer}>
                        {currentQ.question}
                      </h2>
                    </div>
                  </div>

                  {/* Show status badge only in review mode */}
                  {reviewMode ? (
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

                {/* Options / Short Answer */}
                {(() => {
                  const isShortAnswer =
                    currentQ?.type === "short" ||
                    currentQ?.type === "short-answer" ||
                    currentQ?.type === "shortAnswer" ||
                    currentQ?.type === "short_answer" ||
                    ((!currentQ?.options || currentQ.options.length === 0) &&
                      currentQ?.answerText);

                  if (isShortAnswer) {
                    const currentAnswer = userAnswers[currentQuestion] || "";
                    const shortCorrect = String(
                      currentQ?.answerText || currentQ?.correctAnswer || ""
                    ).trim();
                    const shortCorrectLower = shortCorrect.toLowerCase();
                    const userLower = String(currentAnswer).trim().toLowerCase();
                    const shortIsCorrect = userLower !== "" && userLower === shortCorrectLower;

                    return (
                      <div className="w-full space-y-3">
                        <label className="block text-sm font-semibold text-slate-700">
                          Your Answer
                        </label>
                        <input
                          type="text"
                          id={`sm-answer-${currentQuestion}`}
                          name={`sm-answer-${currentQuestion}`}
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          aria-autocomplete="none"
                          data-lpignore="true"
                          data-1p-ignore="true"
                          value={currentAnswer}
                          onChange={(e) => handleShortAnswerChange(e.target.value)}
                          disabled={!isQuizStarted || isSubmitted || reviewMode}
                          placeholder="Enter your answer..."
                          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-100 disabled:cursor-not-allowed"
                        />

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
                  }

                  return (
                    <div className={sidebarStyles.optionsContainer}>
                      {currentQ?.options?.map((option, index) => {
                        const isSelected = userAnswers[currentQuestion] === index;
                        const isCorrect = index === currentQ.correctAnswer;
                        const showFeedback = reviewMode || isSubmitted;

                        const optionStyle = getOptionButtonStyle(
                          isSelected,
                          isCorrect,
                          showFeedback,
                          index,
                          currentQ.correctAnswer,
                        );

                        return (
                          <button
                            key={index}
                            onClick={() => handleAnswerSelect(index)}
                            disabled={!isQuizStarted || isSubmitted || reviewMode}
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
                })()}

                {/* Explanation for review mode */}
                {reviewMode && (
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
                    currentQuestion === 0 || (!isQuizStarted && !reviewMode)
                  }
                  className={`${sidebarStyles.prevButton} ${currentQuestion === 0 || (!isQuizStarted && !reviewMode)
                      ? sidebarStyles.prevButtonDisabled
                      : sidebarStyles.prevButtonEnabled
                    } hover:brightness-110`}
                  style={{
                    backgroundImage: "none",
                    backgroundColor:
                      currentQuestion === 0 || (!isQuizStarted && !reviewMode)
                        ? "#D1D5DB"
                        : "#6B7280",
                    color:
                      currentQuestion === 0 || (!isQuizStarted && !reviewMode)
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
                  {!isSubmitted && !reviewMode && isQuizStarted && (
                    <button
                      type="button"
                      onClick={toggleMarkForReview}
                      className="flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold shadow-sm transition hover:brightness-110"
                      style={
                        markedForReview.has(currentQuestion)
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
                        {markedForReview.has(currentQuestion)
                          ? "Marked for Review (click to undo)"
                          : "Mark for Review"}
                      </span>
                    </button>
                  )}

                  {!isSubmitted &&
                    !reviewMode &&
                    isQuizStarted &&
                    currentQuestion < questions.length - 1 && (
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
                multiplePeopleWarningCount >= 2 ? "bg-red-100" : "bg-amber-100"
              }`}>
                <AlertCircle
                  className={multiplePeopleWarningCount >= 2 ? "text-red-600" : "text-amber-600"}
                  size={23}
                />
              </div>
              <h3 className="text-xl font-semibold text-slate-800">
                {multiplePeopleWarningCount >= 2 ? "Automatic Submission" : "Warning 1"}
              </h3>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed">
              {multiplePeopleWarningMessage}
            </p>
            {multiplePeopleWarningCount === 1 && (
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
                Warnings used: {Math.min(screenViolationCount, MAX_SCREEN_VIOLATIONS - 1)} of {MAX_SCREEN_VIOLATIONS - 1}.
                If you leave the test screen one more time, your test will be
                submitted automatically.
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
              You left the quiz screen. This is warning {screenViolationCount} of {MAX_SCREEN_VIOLATIONS - 1}. If you leave the quiz screen one more time, your test will be submitted automatically.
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
