import mongoose from "mongoose";

// The "After" score of a module (module quiz %), typed by the admin in the Parent Reports tab.
const moduleScoreSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true }, // the student's e-mail
    module: { type: Number, required: true },
    percent: { type: Number, required: true, min: 0, max: 100 },
  },
  { timestamps: true }
);
moduleScoreSchema.index({ email: 1, module: 1 }, { unique: true });

export default mongoose.model("ModuleScore", moduleScoreSchema);