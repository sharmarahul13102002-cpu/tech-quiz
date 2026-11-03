import express from "express";
import { getWorksheet, listWorksheets, submitWorksheet } from "../controllers/worksheetController.js";

import { publicEnroll } from "../controllers/enrollmentController.js";
import { getActivity, joinClass, logout, markPresent, pingClass, sendOtp, studentAuth, verifyOtp } from "../controllers/studentController.js";

const router = express.Router();

// Public: used by the Speed Math website "My activity" page (no Clerk login there)
// Public: the website Enroll form saves here
router.post("/enroll", publicEnroll);
router.post("/otp/send", sendOtp);
router.post("/otp/verify", verifyOtp);

// Needs the token the browser got after a correct code (header X-Student-Token)
router.get("/activity", studentAuth, getActivity);
router.post("/logout", studentAuth, logout);

// Live class: join, "still here" signal every minute, mark present
router.post("/class/:id/join", studentAuth, joinClass);
router.post("/class/:id/ping", studentAuth, pingClass);
router.post("/class/:id/present", studentAuth, markPresent);

// Worksheets (answers never leave the server)
router.get("/worksheets", studentAuth, listWorksheets);
router.get("/worksheets/:id", studentAuth, getWorksheet);
router.post("/worksheets/:id/submit", studentAuth, submitWorksheet);

export default router;