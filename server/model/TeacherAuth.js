import mongoose from "mongoose";

// The 6-digit code e-mailed to a teacher (or to an approved admin). One row per e-mail and panel.
const otpSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true }, // "email|teacher" or "email|admin"
  email: { type: String, default: "" },
  panel: { type: String, default: "teacher" },
  name: { type: String, default: "" },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
  lastSentAt: { type: Date, default: Date.now },
  windowStart: { type: Date, default: Date.now },
  sentCount: { type: Number, default: 1 },
});
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // old codes clean themselves up

// A signed-in teacher (30 days). Only a hash of the token is stored.
const sessionSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    expiresAt: { type: Date, required: true },
    lastSeenAt: { type: Date },
  },
  { timestamps: true }
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const TeacherOtp = mongoose.model("TeacherOtp", otpSchema);
export const TeacherSession = mongoose.model("TeacherSession", sessionSchema);
