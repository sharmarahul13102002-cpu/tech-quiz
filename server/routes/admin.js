import express from "express";

import { getStats } from "../controllers/userController.js";

import {
    deleteQuiz,
    getAllQuizzes,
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

// Get quizzes
// Student ko bhi quizzes dekhne hain
router.get("/quizzes", protect, getAllQuizzes);

// Delete Quiz
router.delete("/quiz/:id", protect, isAdmin, deleteQuiz);

export default router;