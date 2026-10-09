import express from "express";

import { getStats } from "../controllers/userController.js";

import {
    deleteQuiz,
    getAllQuizzes,
    getStudentQuizzes,
    uploadQuiz
} from "../controllers/adminController.js";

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

export default router;
