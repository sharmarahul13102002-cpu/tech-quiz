import mongoose from "mongoose";

// "This browser proved it owns this e-mail" (after a correct OTP).
// The browser keeps a long random token; only its hash is stored here.
// MongoDB deletes the row by itself once expiresAt has passed.
// role = "student" (student e-mail) or "parent" (parent e-mail, sees ONE child: enrollmentNo).
const studentSessionSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    name: { type: String, default: "", trim: true },
    role: { type: String, enum: ["student", "parent"], default: "student" },
    enrollmentNo: { type: String, default: "", trim: true },
    expiresAt: { type: Date, required: true },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

studentSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("StudentSession", studentSessionSchema);