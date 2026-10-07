import Result from "../model/Result.js";
import User from "../model/User.js";
import { getAuth } from "@clerk/express";


// ==========================================
// SAVE RESULT
// ==========================================
export const CreatemyResult = async (req, res) => {
    try {

        // ==========================================
        // GET AUTHENTICATED CLERK USER
        // ==========================================

        const { userId } = getAuth(req);

        console.log("=================================");
        console.log("SAVE RESULT");
        console.log("CLERK USER ID:", userId);
        console.log("=================================");


        // ==========================================
        // CHECK LOGIN
        // ==========================================

        if (!userId) {
            return res.status(401).json({
                error: "Unauthorized",
                message: "Clerk user is not authenticated"
            });
        }


        // ==========================================
        // GET STUDENT DETAILS
        // ==========================================

        const studentName = req.body.studentName;
        const email = req.body.email;
        const phone = req.body.phone;


        console.log("STUDENT DETAILS RECEIVED");
        console.log("STUDENT NAME:", studentName);
        console.log("STUDENT EMAIL:", email);
        console.log("STUDENT PHONE:", phone);


        // ==========================================
        // VALIDATE STUDENT DETAILS
        // ==========================================

        if (!studentName || !email || !phone) {

            console.log("STUDENT DETAILS MISSING");

            return res.status(400).json({
                error: "Student details missing",
                message: "Student name, email and phone number are required",
                studentName: studentName || "",
                email: email || "",
                phone: phone || ""
            });
        }


        // ==========================================
        // VALIDATE GRADE
        // ==========================================

        if (!req.body.grade) {

            console.log("GRADE MISSING");

            return res.status(400).json({
                error: "Quiz details missing",
                message: "Grade / Class is required"
            });
        }


        // ==========================================
        // SCREEN VIOLATION DATA
        // ==========================================

        const screenViolations =
            Number(req.body.screenViolations || 0);

        const submissionReason =
            req.body.submissionReason || "manual";


        console.log("GRADE:", req.body.grade);
        console.log("SCREEN VIOLATIONS:", screenViolations);
        console.log("SUBMISSION REASON:", submissionReason);


        // ==========================================
        // CREATE RESULT
        // ==========================================

        const result = await Result.create({

            // ------------------------------------------
            // STUDENT DETAILS
            // ------------------------------------------

            studentName: studentName.trim(),

            email: email.trim(),

            phone: phone.trim(),


            // ------------------------------------------
            // CLERK USER ID
            // IMPORTANT:
            // Never trust userId from frontend
            // ------------------------------------------

            userId: userId,


            // ------------------------------------------
            // QUIZ DETAILS
            // ------------------------------------------

            grade: req.body.grade,

            totalQuestions: Number(req.body.totalQuestions || 0),

            correct: Number(req.body.correct || 0),

            wrong: Number(req.body.wrong || 0),

            accuracy: Number(req.body.accuracy || 0),

            timeTaken: Number(req.body.timeTaken || 0),

            questionTimes: Array.isArray(req.body.questionTimes)
                ? req.body.questionTimes
                : [],


            // ------------------------------------------
            // SCREEN VIOLATION DETAILS
            // ------------------------------------------

            screenViolations: screenViolations,

            submissionReason: submissionReason,


            // ------------------------------------------
            // DATE
            // ------------------------------------------

            startDate: req.body.startDate || new Date()
        });


        // ==========================================
        // SUCCESS LOGS
        // ==========================================

        console.log("=================================");
        console.log("RESULT SAVED SUCCESSFULLY");
        console.log("RESULT ID:", result._id);
        console.log("GRADE:", result.grade);
        console.log("SCREEN VIOLATIONS:", result.screenViolations);
        console.log("SUBMISSION REASON:", result.submissionReason);
        console.log("=================================");


        // ==========================================
        // SEND RESULT
        // ==========================================

        return res.status(201).json(result);

    } catch (err) {

        console.log("=================================");
        console.log("CREATE RESULT ERROR");
        console.log(err);
        console.log("=================================");

        return res.status(500).json({
            error: "Failed to save result",
            message: err.message
        });
    }
};



// ==========================================
// GET MY RESULTS
// ==========================================
export const getMyResults = async (req, res) => {

    try {

        const { userId } = getAuth(req);

        console.log("=================================");
        console.log("GET MY RESULTS");
        console.log("CLERK USER ID:", userId);
        console.log("=================================");


        // ==========================================
        // CHECK LOGIN
        // ==========================================

        if (!userId) {

            return res.status(401).json({
                error: "Unauthorized",
                message: "Clerk user is not authenticated"
            });
        }


        // ==========================================
        // GET ONLY THIS USER'S RESULTS
        // ==========================================

        const results = await Result.find({
            userId: userId
        }).sort({
            createdAt: -1
        });


        console.log(
            "MY RESULTS COUNT:",
            results.length
        );


        return res.status(200).json(results);

    } catch (err) {

        console.log("=================================");
        console.log("GET MY RESULTS ERROR");
        console.log(err);
        console.log("=================================");

        return res.status(500).json({
            error: "Failed to fetch results",
            message: err.message
        });
    }
};



// ==========================================
// GET ALL RESULTS - ADMIN ONLY
// ==========================================
export const getAllResults = async (req, res) => {

    try {

        console.log("");
        console.log("========================================");
        console.log("GET ALL RESULTS REQUEST");
        console.log("========================================");


        // ==========================================
        // GET CLERK USER
        // ==========================================

        const auth = getAuth(req);

        console.log("AUTH OBJECT:", auth);

        const userId = auth.userId;

        console.log("CLERK USER ID:", userId);


        // ==========================================
        // CHECK LOGIN
        // ==========================================

        if (!userId) {

            console.log(
                "ERROR: CLERK USER ID NOT FOUND"
            );

            return res.status(401).json({
                error: "Unauthorized",
                message: "Clerk user ID was not found"
            });
        }


        // ==========================================
        // FIND USER IN MONGODB
        // ==========================================

        console.log(
            "SEARCHING MONGODB FOR:",
            userId
        );

        const user = await User.findOne({
            clerkId: userId
        });


        console.log(
            "MONGODB USER:",
            user
                ? {
                    id: user._id,
                    clerkId: user.clerkId,
                    email: user.email,
                    role: user.role,
                    isLoggedIn: user.isLoggedIn
                }
                : null
        );


        // ==========================================
        // USER NOT FOUND
        // ==========================================

        if (!user) {

            console.log(
                "ERROR: USER NOT FOUND IN MONGODB"
            );

            return res.status(403).json({
                error: "User not found",
                message: "Admin user was not found in MongoDB",
                clerkUserId: userId
            });
        }


        // ==========================================
        // CHECK ADMIN
        // ==========================================

        console.log(
            "USER ROLE:",
            user.role
        );

        if (user.role !== "admin") {

            console.log(
                "ERROR: USER IS NOT ADMIN"
            );

            return res.status(403).json({
                error: "Admin access required",
                message: "Only admin can view all student results",
                currentRole: user.role
            });
        }


        // ==========================================
        // GET ALL STUDENT RESULTS
        // ==========================================

        const results = await Result.find({})
            .sort({
                createdAt: -1
            });


        console.log(
            "TOTAL STUDENT RESULTS:",
            results.length
        );


        // ==========================================
        // SUCCESS
        // ==========================================

        console.log(
            "RESULTS FETCH SUCCESS"
        );

        console.log(
            "========================================"
        );

        console.log("");


        return res.status(200).json(results);

    } catch (err) {

        console.log("");
        console.log("========================================");
        console.log("GET ALL RESULTS ERROR");
        console.log(err);
        console.log("========================================");
        console.log("");

        return res.status(500).json({
            error: "Failed to fetch all results",
            message: err.message
        });
    }
};