import mongoose from "mongoose";

// One row per person who signed in on the Speed Math Games website.
// (Separate from the quiz users - nothing here touches TeCH data.)
const gameLeadSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    mobile: { type: String, required: true, trim: true, index: true }, // 10 digits only
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export default mongoose.model("GameLead", gameLeadSchema);
