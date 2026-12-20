import mongoose from "mongoose";

// One row per person who signed in on the Speed Math Games website.
// (Separate from the quiz users - nothing here touches TeCH data.)
const gameLeadSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    // Old sign-ins have a 10-digit mobile number. New sign-ins do not ask for one.
    mobile: { type: String, trim: true, default: "" },
    // Only for enrolled students (signed in to the Student Dashboard). Visitors have none.
    enrollmentNo: { type: String, trim: true, index: { unique: true, sparse: true } },
    // Class of a visitor (1 to 7), chosen on the sign-in form. Used for the class-wise leaderboard.
    // Enrolled students do not use this: their class comes from the Enrollment.
    grade: { type: String, trim: true, default: "" },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export default mongoose.model("GameLead", gameLeadSchema);