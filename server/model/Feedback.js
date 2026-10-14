import mongoose from "mongoose";

// Feedback a student gives after finishing a test.
// One feedback per student per class (sending it again replaces the old one).
const feedbackSchema = new mongoose.Schema(
  {
    clerkId: { type: String, required: true },
    studentName: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true },
    grade: { type: String, default: "", trim: true },

    // 1 to 5 stars
    rating: { type: Number, required: true, min: 1, max: 5 },

    difficulty: {
      type: String,
      enum: ["", "too_easy", "just_right", "too_hard"],
      default: "",
    },

    // How was the camera / proctoring?
    proctoring: {
      type: String,
      enum: ["", "fine", "annoying", "issues"],
      default: "",
    },

    comment: { type: String, default: "", trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

feedbackSchema.index({ clerkId: 1, grade: 1 }, { unique: true });

export default mongoose.model("Feedback", feedbackSchema);
