import mongoose from "mongoose";

// A teacher's remark about a batch (or one class of it): free text and/or ready-made options.
const remarkSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "TeacherBatch", required: true, index: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    classId: { type: String, default: "" }, // the class inside the batch (empty = whole batch)
    classNo: { type: Number, default: null },
    text: { type: String, default: "", trim: true },
    options: [{ type: String }],
  },
  { timestamps: true }
);

// A lesson file (Word, PDF, CSV ...) uploaded by a teacher. Kept inside MongoDB,
// because the Render server's own disk is wiped on every new deploy.
const fileSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "TeacherBatch", required: true, index: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    name: { type: String, required: true, trim: true },
    mimeType: { type: String, default: "application/octet-stream" },
    size: { type: Number, default: 0 },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

export const TeacherRemark = mongoose.model("TeacherRemark", remarkSchema);
export const TeacherFile = mongoose.model("TeacherFile", fileSchema);