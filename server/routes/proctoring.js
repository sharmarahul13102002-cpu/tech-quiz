import express from "express";

import {
  uploadSnapshot,
  getSessionSnapshots,
  getAdminEvidenceForResult,
} from "../controllers/proctoringController.js";

import upload from "../middleware/proctoringUpload.js";
import requireAdmin from "../middleware/requireAdmin.js";

const router = express.Router();

// Students upload their own photos (any signed-in user)
router.post(
  "/upload-snapshot",
  upload.single("snapshot"),
  uploadSnapshot
);

// Reading photos is ADMIN ONLY
router.get(
  "/session/:sessionId",
  requireAdmin,
  getSessionSnapshots
);

router.get(
  "/admin/evidence/:userId",
  requireAdmin,
  getAdminEvidenceForResult
);

export default router;