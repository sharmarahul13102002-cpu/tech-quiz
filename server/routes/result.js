import express from "express";

import {
    CreatemyResult,
    getMyResults,
    getAllResults
} from "../controllers/result.js";

import {
    claimTestSession,
    heartbeatTestSession
} from "../controllers/testSession.js";

const router = express.Router();


// ==========================================
// SAVE RESULT
// ==========================================
router.post("/save-result", CreatemyResult);


// ==========================================
// GET MY RESULTS
// ==========================================
router.get("/my-results", getMyResults);


// ==========================================
// GET ALL RESULTS - ADMIN
// ==========================================
router.get("/all-results", getAllResults);


// ==========================================
// ONE TEST SESSION PER STUDENT
// ==========================================
router.post("/session/claim", claimTestSession);
router.post("/session/heartbeat", heartbeatTestSession);


// ==========================================
// EXPORT ROUTER
// ==========================================
export default router;
