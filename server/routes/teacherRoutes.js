import express from "express";
import {
  addRemark,
  deleteFile,
  deleteRemark,
  downloadFile,
  getBatches,
  listFiles,
  listRemarks,
  logout,
  sendOtp,
  teacherAuth,
  uploadFile,
  verifyOtp,
} from "../controllers/teacherController.js";

const router = express.Router();

// Public: the Teacher Panel / Admin Panel sign-in (a code is e-mailed)
router.post("/otp/send", sendOtp);
router.post("/otp/verify", verifyOtp);

// Needs the token the browser got after a correct code (header X-Teacher-Token)
router.post("/logout", teacherAuth, logout);
router.get("/batches", teacherAuth, getBatches);

// Remarks
router.get("/batches/:id/remarks", teacherAuth, listRemarks);
router.post("/batches/:id/remarks", teacherAuth, addRemark);
router.delete("/batches/:id/remarks/:remarkId", teacherAuth, deleteRemark);

// Lesson files
router.get("/batches/:id/files", teacherAuth, listFiles);
router.post("/batches/:id/files", teacherAuth, uploadFile);
router.get("/batches/:id/files/:fileId/download", teacherAuth, downloadFile);
router.delete("/batches/:id/files/:fileId", teacherAuth, deleteFile);

export default router;