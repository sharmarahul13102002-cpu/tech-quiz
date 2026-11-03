import mongoose from "mongoose";

// The 6-digit code e-mailed to a student or parent who wants to open the Student Dashboard.
// Only a scrambled (hashed) copy of the code is stored, never the code itself.
// MongoDB deletes the row by itself once expiresAt has passed.
// "email" holds a key made of the e-mail AND the enrollment number, so a parent with
// several children can ask for a separate code for each child.
const studentOtpSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    realEmail: { type: String, default: "", trim: true, lowercase: true },
    enrollmentNo: { type: String, default: "", trim: true },
    role: { type: String, enum: ["student", "parent"], default: "student" },
    name: { type: String, default: "", trim: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    lastSentAt: { type: Date, default: Date.now },
    // Limit how many codes one e-mail can ask for per hour
    windowStart: { type: Date, default: Date.now },
    sentCount: { type: Number, default: 1 },
  },
  { timestamps: true }
);

studentOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("StudentOtp", studentOtpSchema);