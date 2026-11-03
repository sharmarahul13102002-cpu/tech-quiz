import express from "express";

import { checkInvite, disableInvite, enableInvite, getMailTemplate, listInvites, resendInvite, sendInvites } from "../controllers/testInviteController.js";
import { protect, isAdmin } from "../middleware/auth.js";

const router = express.Router();

// Public: the quiz website asks if a personal link is still valid
router.get("/check/:token", checkInvite);

// Admin only: the "Send test" tab in the quiz admin panel
router.post("/admin/send", protect, isAdmin, sendInvites);
router.get("/admin/list", protect, isAdmin, listInvites);
router.get("/admin/mail-template", protect, isAdmin, getMailTemplate);
router.post("/admin/:id/resend", protect, isAdmin, resendInvite);
router.post("/admin/:id/disable", protect, isAdmin, disableInvite);
router.post("/admin/:id/enable", protect, isAdmin, enableInvite);

export default router;
