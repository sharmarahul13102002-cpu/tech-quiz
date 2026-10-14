import express from "express";

import {
    getFeedbackList,
    getOverview,
    getStudentActivity,
    logClassChosen,
    logSignIn,
    submitFeedback
} from "../controllers/analyticsController.js";

import { protect, isAdmin } from "../middleware/auth.js";

const router = express.Router();

// Students (any signed-in user)
router.post("/signin", protect, logSignIn);
router.post("/class-chosen", protect, logClassChosen);
router.post("/feedback", protect, submitFeedback);

// Admin only
router.get("/overview", protect, isAdmin, getOverview);
router.get("/students", protect, isAdmin, getStudentActivity);
router.get("/feedback", protect, isAdmin, getFeedbackList);

export default router;
