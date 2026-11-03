import mongoose from "mongoose";

// A certificate the student has earned. One per student per module / streak milestone.
const certificateSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true },
    classGroup: { type: String, default: "" },
    kind: { type: String, enum: ["module", "streak"], required: true },
    key: { type: String, required: true }, // module number ("2") or streak days ("30")
    title: { type: String, required: true }, // "Module 2 · Addition" or "30-day streak"
    number: { type: String, required: true, unique: true }, // BZ-SM-2026-ABC123
    issuedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

certificateSchema.index({ email: 1, kind: 1, key: 1 }, { unique: true });

export default mongoose.model("Certificate", certificateSchema);