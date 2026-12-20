import mongoose from "mongoose";

// One class of a batch. Every batch has its OWN classes and its OWN class link.
// (This is separate from LiveClass, so the student dashboard is not touched.)
const classSchema = new mongoose.Schema({
  classNo: { type: Number, required: true, min: 1 },
  topic: { type: String, default: "", trim: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // India date, YYYY-MM-DD
  startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ }, // India time, 24 hour
  endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
  liveUrl: { type: String, default: "", trim: true }, // this batch's own class link
  recordingUrl: { type: String, default: "", trim: true },
});

// A batch, for example "Explorers" or "Tier A+", with the teachers who teach it.
const batchSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    classGroup: { type: String, enum: ["1-2", "3-4", "5-7"], required: true },
    teacherIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Teacher" }],
    classes: [classSchema],
  },
  { timestamps: true }
);
batchSchema.index({ teacherIds: 1 });

export default mongoose.model("TeacherBatch", batchSchema);