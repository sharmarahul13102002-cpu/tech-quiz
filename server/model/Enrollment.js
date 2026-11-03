import mongoose from "mongoose";

// One row per student who enrolled (website form or admin "Add student").
// (Separate from quiz results - nothing here touches the quiz data.)
const enrollmentSchema = new mongoose.Schema(
  {
    // Given when the payment is successful, e.g. BZ-SM-000123. Never repeats.
    enrollmentNo: { type: String, trim: true, unique: true, sparse: true },
    name: { type: String, required: true, trim: true },
    // The same e-mail can enrol only once.
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    parentName: { type: String, default: "", trim: true },
    // Parent's e-mail: progress reports go here and the parent signs in with it.
    // Not "required" in the schema so older students (enrolled before this
    // field existed) still load. New enrollments must have it (see controller).
    parentEmail: { type: String, trim: true, lowercase: true, default: "", index: true },
    parentMobile: { type: String, default: "", trim: true },
    // The grade typed on the enroll form (1 to 7+). classGroup is worked out from it.
    grade: { type: String, default: "", trim: true },
    // Which quiz class group the student belongs to.
    classGroup: { type: String, required: true, enum: ["1-2", "3-4", "5-7"], index: true },
    plan: { type: String, required: true, enum: ["starter", "accelerator"], index: true },
    // "pending" = form filled, payment not done yet. "paid" = enrolled (number given).
    // Rows made before this field existed count as paid.
    paymentStatus: { type: String, enum: ["pending", "paid"], default: "paid", index: true },
    paidAt: { type: Date, default: null },
    // Later: "one-time" or "recurring", and the payment id from the payment tool
    paymentMode: { type: String, default: "", trim: true },
    paymentRef: { type: String, default: "", trim: true },
    // "website" (enroll form) or "admin" (Add student in the admin panel)
    source: { type: String, default: "admin", trim: true },
    welcomeSentAt: { type: Date, default: null },
    enrolledAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

export default mongoose.model("Enrollment", enrollmentSchema);