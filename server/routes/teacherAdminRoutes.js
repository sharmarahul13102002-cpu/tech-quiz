import express from "express";
import {
  addClass,
  batchNotes,
  createBatch,
  createTeacher,
  deleteBatch,
  deleteClass,
  deleteTeacher,
  listBatches,
  listTeachers,
  updateBatch,
  updateClass,
  updateTeacher,
} from "../controllers/teacherAdminController.js";
import { protect, isAdmin } from "../middleware/auth.js";

const router = express.Router();

// ===============================
// ADMIN: teachers, batches and batch class links (admin only)
// "/batches..." routes are written before "/:id" so they are not mistaken for a teacher id
// ===============================

// Batches
router.get("/batches", protect, isAdmin, listBatches);
router.post("/batches", protect, isAdmin, createBatch);
router.put("/batches/:id", protect, isAdmin, updateBatch);
router.delete("/batches/:id", protect, isAdmin, deleteBatch);
router.get("/batches/:id/notes", protect, isAdmin, batchNotes);

// Classes (with the batch's own class link)
router.post("/batches/:id/classes", protect, isAdmin, addClass);
router.put("/batches/:id/classes/:classId", protect, isAdmin, updateClass);
router.delete("/batches/:id/classes/:classId", protect, isAdmin, deleteClass);

// Teachers
router.get("/", protect, isAdmin, listTeachers);
router.post("/", protect, isAdmin, createTeacher);
router.put("/:id", protect, isAdmin, updateTeacher);
router.delete("/:id", protect, isAdmin, deleteTeacher);

export default router;