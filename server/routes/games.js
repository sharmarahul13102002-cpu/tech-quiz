import express from "express";

import { getAdminLeads, getStatus, recordPlay, registerEnrolled, registerEnrolledForm, registerLead } from "../controllers/gamesController.js";
import {
  adminHidePlayer,
  adminHideScore,
  adminLeaderboard,
  adminListScores,
  adminWeeks,
  getLeaderboard,
  getMyBadges,
  getMyBadgesStudent,
  setGrade,
  submitScore,
} from "../controllers/leaderboardController.js";
import { protect, isAdmin } from "../middleware/auth.js";
import { studentAuth } from "../controllers/studentController.js";

const router = express.Router();

// Public: used by the Speed Math Games website (no Clerk login there)
router.post("/register", registerLead);
router.post("/register-enrolled", studentAuth, registerEnrolled); // signed-in enrolled student: no form
router.post("/register-enrolled-form", registerEnrolledForm); // enrolled child on the games page: enrollment number + parent email
router.get("/status/:leadId", getStatus);
router.post("/play", recordPlay);

// Weekly leaderboard + badges (public: only "Aarav S." style names are shown)
router.post("/score", submitScore);
router.get("/leaderboard", getLeaderboard);
router.get("/me/:leadId", getMyBadges);
router.get("/my-badges", studentAuth, getMyBadgesStudent); // Student Dashboard: signed-in enrolled student
router.post("/grade", setGrade); // a visitor chooses the class

// Admin only: shown in the quiz admin panel > Games
router.get("/admin/leads", protect, isAdmin, getAdminLeads);
router.get("/admin/scores", protect, isAdmin, adminListScores);
router.get("/admin/leaderboard", protect, isAdmin, adminLeaderboard);
router.get("/admin/weeks", protect, isAdmin, adminWeeks);
router.post("/admin/score/:id/hide", protect, isAdmin, adminHideScore);
router.post("/admin/player/hide", protect, isAdmin, adminHidePlayer);

export default router;
