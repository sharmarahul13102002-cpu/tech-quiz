import mongoose from "mongoose";

// One live class for one class group (batch), created by the admin.
// The class number matches the number in the curriculum (utils/curriculum.js).
const liveClassSchema = new mongoose.Schema(
  {
    classGroup: { type: String, enum: ["1-2", "3-4", "5-7"], required: true },
    classNo: { type: Number, required: true, min: 1 },
    topic: { type: String, default: "", trim: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // India date, YYYY-MM-DD
    startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ }, // India time, 24 hour, HH:MM
    endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    liveUrl: { type: String, default: "", trim: true },
    recordingUrl: { type: String, default: "", trim: true }, // the admin adds this after the class
  },
  { timestamps: true }
);

// A class number can be scheduled only once for a class group
liveClassSchema.index({ classGroup: 1, classNo: 1 }, { unique: true });

export default mongoose.model("LiveClass", liveClassSchema);