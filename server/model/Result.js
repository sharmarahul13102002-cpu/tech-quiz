import mongoose from "mongoose";

const resultSchema = new mongoose.Schema(
  {
    // ==========================================
    // CLERK USER ID
    // ==========================================
    userId: {
      type: String,
      required: true,
    },

    // ==========================================
    // STUDENT DETAILS
    // ==========================================
    studentName: {
      type: String,
      required: true,
    },

    email: {
      type: String,
      required: true,
    },

    phone: {
      type: String,
      required: true,
    },

    // ==========================================
    // GRADE / CLASS
    // ==========================================
    grade: {
      type: String,
      required: true,
    },

    // ==========================================
    // QUIZ RESULT
    // ==========================================
    totalQuestions: {
      type: Number,
      required: true,
    },

    correct: {
      type: Number,
      required: true,
    },

    wrong: {
      type: Number,
      required: true,
    },

    accuracy: {
      type: Number,
      required: true,
    },

    // ==========================================
    // TOTAL TEST TIME
    // ==========================================
    timeTaken: {
      type: Number,
      required: true,
    },

    // ==========================================
    // INDIVIDUAL QUESTION TIME
    // ==========================================
    questionTimes: [
      {
        questionNumber: {
          type: Number,
        },

        timeTaken: {
          type: Number,
        },
      },
    ],

    // ==========================================
    // SCREEN VIOLATIONS
    // ==========================================
    screenViolations: {
      type: Number,
      default: 0,
    },

    // ==========================================
    // TAB SWITCH / WINDOW BLUR LOG
    // Every time the student left the test tab or clicked another window.
    //   focusLossCount   = how many times
    //   focusLossSeconds = total seconds away
    //   focusLossEvents  = one entry per time (when left, when back, reason)
    //   reason: "tab_switch" or "window_blur"
    // ==========================================
    focusLossCount: {
      type: Number,
      default: 0,
    },

    focusLossSeconds: {
      type: Number,
      default: 0,
    },

    focusLossEvents: [
      {
        _id: false,
        leftAt: { type: Date },
        returnedAt: { type: Date, default: null },
        secondsAway: { type: Number, default: 0 },
        reason: { type: String },
      },
    ],

    // ==========================================
    // EXTRA SCREEN + CAMERA / MICROPHONE CHANGES
    //   extraScreenAtStart: "yes" | "no" | "unknown" (browser cannot tell)
    //   deviceEvents: one entry per event (second screen connected/removed,
    //   camera or microphone plugged in / removed, test camera stopped)
    // ==========================================
    extraScreenAtStart: {
      type: String,
      default: "unknown",
    },

    deviceEventCount: {
      type: Number,
      default: 0,
    },

    deviceEvents: [
      {
        _id: false,
        at: { type: Date },
        type: { type: String },
        detail: { type: String, default: "" },
      },
    ],

    // How many times the student tried to copy, paste, right-click,
    // print, save or open developer tools during the test
    blockedActionCount: {
      type: Number,
      default: 0,
    },

    // How many times the test was opened in another tab / device
    // while this student was taking it
    sessionTakeovers: {
      type: Number,
      default: 0,
    },

    // ==========================================
    // MARKS (tests where every question has its own marks)
    //   marksGot / marksTotal = marks scored / marks possible
    //   sectionScores = marks section by section (for the Excel report)
    // ==========================================
    marksGot: {
      type: Number,
      default: 0,
    },

    marksTotal: {
      type: Number,
      default: 0,
    },

    sectionScores: [
      {
        _id: false,
        section: { type: String },
        got: { type: Number, default: 0 },
        total: { type: Number, default: 0 },
      },
    ],

    // The student's answers, marked on the server.
    // One entry per question, in order: "A"/"B"/"C"/"D" for MCQ,
    // the typed text for short answer, "" when not attempted.
    answers: {
      type: [String],
      default: [],
    },

    // ==========================================
    // SUBMISSION REASON
    //
    // manual
    // time_up
    // screen_navigation
    // multiple_people
    // ==========================================
    submissionReason: {
      type: String,
      default: "manual",
    },

    // ==========================================
    // TEST START DATE
    // ==========================================
    startDate: {
      type: Date,
      default: Date.now,
    },
  },

  {
    timestamps: true,
  }
);


// ==========================================
// CREATE MODEL
// ==========================================

const Result = mongoose.model("Result", resultSchema);

export default Result; //server/model/Result.js
