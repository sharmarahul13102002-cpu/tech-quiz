import Enrollment from "../model/Enrollment.js";
import { GRADES, classGroupFromGrade, internalEmail, isDemoPaid, markPaid, nextEnrollmentNo } from "../utils/enrollmentTools.js";
import { normName } from "../utils/levelResult.js";

// Plans shown on the website "Choose a plan" screen.
// To change a price, change it here.
export const PLANS = {
  starter: { label: "Starter", pricePerMonth: 0 },
  accelerator: { label: "Accelerator", pricePerMonth: 0 },
};

export const CLASS_GROUPS = ["1-2", "3-4", "5-7"];

const clean = (v, max = 100) => String(v ?? "").trim().slice(0, max);
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// ==========================================
// GET /api/admin/enrollments   (admin only)
// Everyone who enrolled, newest first, plus the numbers for the cards.
// ==========================================
export const listEnrollments = async (req, res) => {
  try {
    const rows = await Enrollment.find().sort({ enrolledAt: -1 }).lean();

    const byPlan = Object.fromEntries(Object.keys(PLANS).map((k) => [k, 0]));
    const byClass = Object.fromEntries(CLASS_GROUPS.map((k) => [k, 0]));

    rows.forEach((r) => {
      if (r.plan in byPlan) byPlan[r.plan] += 1;
      if (r.classGroup in byClass) byClass[r.classGroup] += 1;
    });

    res.json({
      plans: PLANS,
      totals: {
        enrolled: rows.length,
        byPlan,
        byClass,
        missingParentEmail: rows.filter((r) => !r.parentEmail).length,
      },
      enrollments: rows.map((r) => ({
        id: r._id,
        name: r.name,
        email: r.email,
        parentEmail: r.parentEmail || "",
        parentName: r.parentName || "",
        parentMobile: r.parentMobile || "",
        enrollmentNo: r.enrollmentNo || "",
        grade: r.grade || "",
        paymentStatus: r.paymentStatus || "paid",
        paymentMode: r.paymentMode || "",
        welcomeSentAt: r.welcomeSentAt || null,
        source: r.source || "",
        classGroup: r.classGroup,
        plan: r.plan,
        enrolledAt: r.enrolledAt,
      })),
    });
  } catch (err) {
    console.error("list enrollments error:", err);
    res.status(500).json({ message: "Could not load the enrollments" });
  }
};

// ==========================================
// POST /api/admin/enrollments   (admin only)
// body: { name, parentEmail, parentName?, parentMobile?, classGroup, plan, enrolledAt? }  (students have no e-mail of their own)
// This is the one place an enrollment is written. When the website
// starts taking enrolments, it calls this (or the same code).
// ==========================================
export const createEnrollment = async (req, res) => {
  try {
    const name = clean(req.body?.name);
    const parentEmail = clean(req.body?.parentEmail, 150).toLowerCase();
    const classGroup = clean(req.body?.classGroup, 10);
    const plan = clean(req.body?.plan, 20).toLowerCase();

    if (name.length < 2) return res.status(400).json({ message: "Please enter the student's name" });
    if (!EMAIL_RE.test(parentEmail)) return res.status(400).json({ message: "Please enter the parent's email" });
    if (!CLASS_GROUPS.includes(classGroup)) return res.status(400).json({ message: "Class must be 1-2, 3-4 or 5-7" });
    if (!PLANS[plan]) return res.status(400).json({ message: "Plan must be starter or accelerator" });

    // the same child (same parent e-mail + same name) cannot be enrolled twice
    const sameParent = await Enrollment.find({ parentEmail }).select("name").lean();
    if (sameParent.some((r) => normName(r.name) === normName(name))) {
      return res.status(409).json({ message: "This child is already enrolled with this parent email" });
    }

    const enrolledAt = req.body?.enrolledAt ? new Date(req.body.enrolledAt) : new Date();
    const enrollmentNo = await nextEnrollmentNo();
    const row = await Enrollment.create({
      enrollmentNo,
      email: internalEmail(enrollmentNo),
      name,
      parentEmail,
      parentName: clean(req.body?.parentName, 100),
      parentMobile: clean(req.body?.parentMobile, 20),
      classGroup,
      plan,
      source: "admin",
      paymentStatus: "paid",
      paymentMode: "admin",
      paidAt: new Date(),
      enrolledAt: Number.isNaN(enrolledAt.getTime()) ? new Date() : enrolledAt,
    });

    // A student added by the admin is enrolled: send the e-mail to the parent
    try {
      await markPaid(row, { mode: "admin" });
    } catch (e) {
      console.error("welcome e-mail error:", e);
    }

    res.status(201).json({ id: row._id, enrollmentNo });
  } catch (err) {
    console.error("create enrollment error:", err);
    res.status(500).json({ message: "Could not save the enrollment" });
  }
};

// ==========================================
// PUT /api/admin/live/enrollments/:id/parent-email   (admin only)
// body: { parentEmail }
// For students enrolled before parent email existed, and for fixing typos.
// ==========================================
export const updateParentEmail = async (req, res) => {
  try {
    const parentEmail = clean(req.body?.parentEmail, 150).toLowerCase();
    if (!EMAIL_RE.test(parentEmail)) return res.status(400).json({ message: "Please enter a valid parent email" });

    const row = await Enrollment.findById(req.params.id);
    if (!row) return res.status(404).json({ message: "Student not found" });
    if (parentEmail === row.email) {
      return res.status(400).json({ message: "Parent email must be different from the student email" });
    }

    row.parentEmail = parentEmail;
    await row.save();
    res.json({ id: row._id, parentEmail });
  } catch (err) {
    console.error("update parent email error:", err);
    res.status(500).json({ message: "Could not save the parent email" });
  }
};

// ==========================================
// POST /api/student/enroll   (public: the website Enroll form)
// body: { studentName, parentName, parentEmail, parentMobile, grade, plan }  (no student e-mail)
// Saves everything the form asks, but ONLY after a successful payment (an enrolled student always
// has paid). "Payment successful" is TEMPORARY (see utils/enrollmentTools.js): only the demo e-mails
// count as paid. They get the enrollment number and the "successfully enrolled" e-mail.
// Everyone else is not saved at all until the real payment is connected.
// ==========================================
const enrollHits = new Map();
const tooManyEnrolls = (req) => {
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const list = (enrollHits.get(ip) || []).filter((t) => now - t < 3600_000);
  list.push(now);
  enrollHits.set(ip, list);
  if (enrollHits.size > 5000) enrollHits.clear();
  return list.length > 20;
};

export const publicEnroll = async (req, res) => {
  try {
    if (tooManyEnrolls(req)) return res.status(429).json({ message: "Too many tries. Please wait a little and try again." });

    const name = clean(req.body?.studentName);
    const parentName = clean(req.body?.parentName);
    const parentEmail = clean(req.body?.parentEmail, 150).toLowerCase();
    const parentMobile = clean(req.body?.parentMobile, 20);
    const grade = clean(req.body?.grade, 5);
    const plan = clean(req.body?.plan, 20).toLowerCase();
    const classGroup = classGroupFromGrade(grade);

    if (name.length < 2) return res.status(400).json({ message: "Please enter the student's name." });
    if (parentName.length < 2) return res.status(400).json({ message: "Please enter the parent's name." });
    if (!EMAIL_RE.test(parentEmail)) return res.status(400).json({ message: "Please enter a valid parent email." });
    if (parentMobile.replace(/\D/g, "").length < 7) return res.status(400).json({ message: "Please enter the parent's mobile number." });
    if (!GRADES.includes(grade) || !classGroup) return res.status(400).json({ message: "Please choose a grade." });
    if (!PLANS[plan]) return res.status(400).json({ message: "Please choose a plan." });

    // the same child (same parent e-mail + same name) cannot be enrolled twice; brothers and sisters can
    const sameParent = await Enrollment.find({ parentEmail }).select("name").lean();
    if (sameParent.some((r) => normName(r.name) === normName(name))) {
      return res.status(409).json({ message: "This child is already enrolled with this parent email." });
    }

    // Only a successful payment makes someone "enrolled". Nothing is saved before that.
    // TEMPORARY: until the real payment is connected, only the demo e-mails count as paid.
    // A plan that costs ₹0 needs no payment: the student is enrolled straight away (recorded as "pilot").
    const noPayment = Number(PLANS[plan].pricePerMonth) === 0;
    if (!noPayment && !isDemoPaid(parentEmail)) {
      return res.status(402).json({ message: "Payment is not connected yet, so enrollment cannot be completed right now. Please try again soon." });
    }

    const enrollmentNo = await nextEnrollmentNo();
    const row = await Enrollment.create({
      enrollmentNo,
      email: internalEmail(enrollmentNo),
      name, parentName, parentEmail, parentMobile, grade, classGroup, plan,
      source: "website",
      paymentStatus: "paid",
      paymentMode: noPayment ? "pilot" : "demo",
      paidAt: new Date(),
      enrolledAt: new Date(),
    });
    // The enrollment number is e-mailed by the team from the admin panel (Enrollments tab), so no mail is sent here.
    await markPaid(row, { mode: noPayment ? "pilot" : "demo", sendMails: false });
    return res.status(201).json({ ok: true, paid: true, enrollmentNo });
  } catch (err) {
    console.error("public enroll error:", err);
    res.status(500).json({ message: "Your enrollment could not be saved. Please try again." });
  }
};