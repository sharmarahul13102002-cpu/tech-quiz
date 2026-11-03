import express from "express";
import { classAttendance, createClass, deleteClass, exportCsv, listClasses, overview, updateClass } from "../controllers/liveClassController.js";

import { adminWorksheets } from "../controllers/worksheetController.js";
import { listParentReports, previewReport, saveModuleScore, sendAllReports, sendReport } from "../controllers/parentController.js";
import { listCertificates } from "../controllers/certificateController.js";
import { updateParentEmail } from "../controllers/enrollmentController.js";
import { protect, isAdmin } from "../middleware/auth.js";

// Live classes and attendance for the admin panel.
// Same login check as routes/admin.js: signed in (Clerk) and admin.
const router = express.Router();
router.use(protect, isAdmin);

router.get("/classes", listClasses);
router.post("/classes", createClass);
router.put("/classes/:id", updateClass);
router.delete("/classes/:id", deleteClass);
router.get("/classes/:id/attendance", classAttendance);
router.get("/overview", overview);
router.get("/certificates", listCertificates);
router.get("/worksheets", adminWorksheets);
router.get("/parent-reports", listParentReports);
router.put("/parent-reports/score", saveModuleScore);
router.get("/parent-reports/preview", previewReport);
router.post("/parent-reports/send", sendReport);
router.post("/parent-reports/send-all", sendAllReports);
router.put("/enrollments/:id/parent-email", updateParentEmail);
router.get("/export.csv", exportCsv);

export default router;