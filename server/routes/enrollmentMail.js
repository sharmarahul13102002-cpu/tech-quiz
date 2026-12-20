import express from "express";
import { getEnrollTemplate, sendEnrollMails } from "../controllers/enrollmentMailController.js";
import { protect, isAdmin } from "../middleware/auth.js";

const router = express.Router();

// Admin only: e-mail the enrollment number to the parents (Enrollments tab)
router.get("/admin/template", protect, isAdmin, getEnrollTemplate);
router.post("/admin/send", protect, isAdmin, sendEnrollMails);

export default router;