import mongoose from "mongoose";

// A student's submitted worksheet. One per student per worksheet (the first submit counts).
const schema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    worksheetId: { type: String, required: true },
    classGroup: { type: String, required: true },
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
    explanations: { type: mongoose.Schema.Types.Mixed, default: {} }, // optional "explain" text, not marked
    score: { type: Number, required: true },
    maxScore: { type: Number, required: true },
    byLevel: { type: mongoose.Schema.Types.Mixed, default: {} },
    submittedAt: { type: Date, default: Date.now },
    late: { type: Boolean, default: false },
  },
  { timestamps: true }
);
schema.index({ email: 1, worksheetId: 1 }, { unique: true });

export default mongoose.model("WorksheetSubmission", schema);