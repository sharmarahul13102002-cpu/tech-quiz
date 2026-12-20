import express from "express";

import { registerPilot, listPilot, sendPilotLinks, getInviteTemplate, listInvites, sendRegistrationInvites } from "../controllers/pilotController.js";
import { protect, isAdmin } from "../middleware/auth.js";

const router = express.Router();

// Public: the registration form on the Speed Math website (no sign-in needed)
router.post("/register", registerPilot);

// Admin only: the "Registrations" tab in the admin panel
router.get("/admin/list", protect, isAdmin, listPilot);
router.post("/admin/send", protect, isAdmin, sendPilotLinks);

// Admin only: e-mail the announcement with the registration link
router.get("/admin/invite-template", protect, isAdmin, getInviteTemplate);
router.get("/admin/invites", protect, isAdmin, listInvites);
router.post("/admin/invite-send", protect, isAdmin, sendRegistrationInvites);

export default router;