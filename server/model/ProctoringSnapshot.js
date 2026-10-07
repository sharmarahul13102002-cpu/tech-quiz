import mongoose from "mongoose";

const proctoringSnapshotSchema = new mongoose.Schema(
  {
    // ==========================================
    // CLERK USER ID
    // ==========================================
    userId: {
      type: String,
      required: true,
    },

    // ==========================================
    // TEST SESSION ID
    // ==========================================
    sessionId: {
      type: String,
      required: true,
      index: true,
    },

    // ==========================================
    // RESULT ID
    //
    // Final quiz result se snapshot connect karne
    // ke liye. Initially null ho sakta hai.
    // ==========================================
    resultId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Result",
      default: null,
    },

    // ==========================================
    // STUDENT DETAILS
    // ==========================================
    studentName: {
      type: String,
      required: true,
    },

    grade: {
      type: String,
      required: true,
    },

    // ==========================================
    // QUESTION NUMBER
    // ==========================================
    questionNumber: {
      type: Number,
      default: 0,
    },

    // ==========================================
    // CAPTURE TIME
    // ==========================================
    capturedAt: {
      type: Date,
      default: Date.now,
    },

    // ==========================================
    // TIME ELAPSED SINCE TEST START
    // ==========================================
    elapsedTime: {
      type: Number,
      default: 0,
    },

    // ==========================================
    // IMAGE INFORMATION
    // ==========================================
    imageUrl: {
      type: String,
      required: true,
    },

    storageKey: {
      type: String,
      default: "",
    },

    // ==========================================
    // PROCTORING EVENT TYPE
    //
    // periodic
    // test_start
    // multiple_people
    // voice_activity
    // no_face
    // screen_navigation
    // fullscreen_exit
    // camera_disconnected
    // ==========================================
    eventType: {
      type: String,
      default: "periodic",
    },

    // ==========================================
    // SCREEN VIOLATIONS AT THAT MOMENT
    // ==========================================
    screenViolations: {
      type: Number,
      default: 0,
    },

    // ==========================================
    // PROCTORING CONSENT TIME
    // ==========================================
    consentAt: {
      type: Date,
      default: null,
    },
  },

  {
    timestamps: true,
  }
);


// ==========================================
// CREATE MODEL
// ==========================================

const ProctoringSnapshot = mongoose.model(
  "ProctoringSnapshot",
  proctoringSnapshotSchema
);

export default ProctoringSnapshot;