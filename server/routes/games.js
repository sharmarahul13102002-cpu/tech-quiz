import express from "express";

import { getAdminLeads, getStatus, recordPlay, registerEnrolled, registerLead } from "../controllers/gamesController.js";
import { protect, isAdmin } from "../middleware/auth.js";
import { studentAuth } from "../controllers/studentController.js";

const router = express.Router();

// Public: used by the Speed Math Games website (no Clerk login there)
router.post("/register", registerLead);
router.post("/register-enrolled", studentAuth, registerEnrolled); // signed-in enrolled student: no form
router.get("/status/:leadId", getStatus);
router.post("/play", recordPlay);

// Admin only: shown in the quiz admin panel > Games
router.get("/admin/leads", protect, isAdmin, getAdminLeads);

export default router;