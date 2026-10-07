import express from "express";

import {
    CreatemyResult,
    getMyResults,
    getAllResults
} from "../controllers/result.js";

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
// EXPORT ROUTER
// ==========================================
export default router;