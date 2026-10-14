import mongoose from "mongoose";

// One row each time something happens that we want to count:
//   signed_in    = a student signed in and opened the site
//   class_chosen = a signed-in student chose a class (for example "3-4") on the
//                  entry form. This is the first moment the class is known, so
//                  it is what "signed in for this class" is counted from.
//   test_started = a student started a brand new test attempt
// (Finished tests are counted from the Result collection.)
const activityEventSchema = new mongoose.Schema(
  {
    clerkId: {
      type: String,
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["signed_in", "class_chosen", "test_started"],
      required: true,
    },
    grade: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true }
);

activityEventSchema.index({ type: 1, createdAt: -1 });

export default mongoose.model("ActivityEvent", activityEventSchema);
