import mongoose from "mongoose";

// One row each time a parent report e-mail is sent (so the admin can see "Sent").
const reportLogSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true }, // student
    parentEmail: { type: String, required: true, lowercase: true, trim: true },
    module: { type: Number, required: true },
    ok: { type: Boolean, default: true },
    error: { type: String, default: "" },
  },
  { timestamps: true }
);
reportLogSchema.index({ email: 1, module: 1, createdAt: -1 });

export default mongoose.model("ReportLog", reportLogSchema);