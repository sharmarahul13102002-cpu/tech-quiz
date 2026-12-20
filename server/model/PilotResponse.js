import mongoose from "mongoose";

// One row per child registered through the pilot registration form (the page /pilot on the Speed Math website).
// The test links e-mailed to this child are kept in the TestInvite collection (field pilotId = this row's id),
// together with who sent them and when, so the admin panel can always show it.
const pilotResponseSchema = new mongoose.Schema(
  {
    childName: { type: String, required: true, trim: true },
    parentMobile: { type: String, required: true, trim: true }, // 10 digits, without +91
    parentEmail: { type: String, required: true, trim: true, lowercase: true, index: true },
    grade: { type: Number, required: true, min: 1, max: 10 },
  },
  { timestamps: true } // createdAt = when the form was filled
);

export default mongoose.model("PilotResponse", pilotResponseSchema);