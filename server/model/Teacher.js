import mongoose from "mongoose";

// A teacher who can sign in to the Teacher Panel on the Speed Math website.
// The admin adds the teacher (name + e-mail). The teacher then signs in with a code sent to that e-mail.
const teacherSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    active: { type: Boolean, default: true }, // switch off to stop a teacher from signing in
  },
  { timestamps: true }
);

export default mongoose.model("Teacher", teacherSchema);