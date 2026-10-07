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
    // SUBMISSION REASON
    //
    // manual
    // time_up
    // screen_navigation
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

export default Result;