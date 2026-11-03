import mongoose from "mongoose";

// One row per student per live class.
//   joinedAt   - the student pressed "Join Live Class"
//   lastSeenAt - the last time the open dashboard page told the server "still here"
//   markedAt   - the student pressed "Mark Me Present" (this is what makes them Present)
const attendanceSchema = new mongoose.Schema(
  {
    liveClassId: { type: mongoose.Schema.Types.ObjectId, ref: "LiveClass", required: true },
    classGroup: { type: String, required: true },
    classNo: { type: Number, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, default: "" },
    joinedAt: { type: Date, default: null },
    lastSeenAt: { type: Date, default: null },
    markedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// This unique index is what stops a second attendance row for the same class
attendanceSchema.index({ liveClassId: 1, email: 1 }, { unique: true });
attendanceSchema.index({ email: 1 });

export default mongoose.model("Attendance", attendanceSchema);