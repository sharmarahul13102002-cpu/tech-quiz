import mongoose from "mongoose";

// One row per student per day (IST) on which the student did something:
// joined a class, marked present, (later) submitted a worksheet or played a game.
// The streak is worked out from these rows.
const activityDaySchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    day: { type: String, required: true }, // "YYYY-MM-DD" in IST
    sources: { type: [String], default: [] }, // "class", "worksheet", "game"
  },
  { timestamps: true }
);

activityDaySchema.index({ email: 1, day: 1 }, { unique: true });

export default mongoose.model("ActivityDay", activityDaySchema);