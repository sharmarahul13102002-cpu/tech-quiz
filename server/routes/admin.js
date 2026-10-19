import express from "express";

import { getStats } from "../controllers/userController.js";

import {
    deleteQuiz,
    getAllQuizzes,
    getStudentQuizzes,
    uploadQuiz
} from "../controllers/adminController.js";

import {
    emailReportCard,
    getEmailTemplate,
    saveEmailTemplate
} from "../controllers/reportEmailController.js";

import { protect, isAdmin } from "../middleware/auth.js";

const router = express.Router();

// ===============================
// ADMIN ROUTES
// ===============================

// Create / Update Quiz
router.post("/upload-quiz", protect, isAdmin, uploadQuiz);

// Admin Stats
router.get("/stats", protect, isAdmin, getStats);

// Quizzes WITH answers - admin only
router.get("/quizzes", protect, isAdmin, getAllQuizzes);

// Quizzes WITHOUT answers - for students (any signed-in user)
router.get("/quizzes/student", protect, getStudentQuizzes);

// Delete Quiz
router.delete("/quiz/:id", protect, isAdmin, deleteQuiz);

// E-mail a report card (PDF) to a student - admin only
router.post("/email-report-card", protect, isAdmin, emailReportCard);

// The default wording of that e-mail - admin only
router.get("/email-template", protect, isAdmin, getEmailTemplate);
router.put("/email-template", protect, isAdmin, saveEmailTemplate);

export default router;
