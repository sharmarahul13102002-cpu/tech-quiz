import express from "express";

import {
  uploadSnapshot,
  getSessionSnapshots,
  getAdminEvidenceForResult,
} from "../controllers/proctoringController.js";

import upload from "../middleware/proctoringUpload.js";

const router = express.Router();

router.post(
  "/upload-snapshot",
  upload.single("snapshot"),
  uploadSnapshot
);

router.get(
  "/session/:sessionId",
  getSessionSnapshots
);

router.get(
  "/admin/evidence/:userId",
  getAdminEvidenceForResult
);

export default router;
