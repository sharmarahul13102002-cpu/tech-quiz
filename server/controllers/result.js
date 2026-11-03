import Result from "../model/Result.js";
import User from "../model/User.js";
import Quiz from "../model/Quiz.js";
import TestSession from "../model/TestSession.js";
import { getAuth } from "@clerk/express";


// ==========================================
// SERVER-SIDE MARKING
// The browser only sends the student's answers.
// The marks are worked out here, from the quiz in the database,
// so nobody can change their score from the browser.
// ==========================================

const OPTION_LETTERS = ["A", "B", "C", "D"];

const isShortAnswerQuestion = (q) =>
    q.type === "short_answer" ||
    ((!q.options || q.options.length === 0) && !!q.answerText);

// Index (0-3) of the correct option, or -1 if it cannot be found
const getCorrectIndex = (q) => {
    const options = Array.isArray(q.options) ? q.options : [];
    const rawKey = String(q.answerKey ?? "").trim();
    const rawText = String(q.answerText ?? "").trim();

    const letter = rawKey.toUpperCase();
    if (OPTION_LETTERS.includes(letter)) return OPTION_LETTERS.indexOf(letter);

    if (/^\d+$/.test(rawKey)) {
        const n = Number(rawKey);
        if (n >= 0 && n < options.length) return n;
        if (n >= 1 && n <= options.length) return n - 1;
    }

    if (rawText) {
        const wanted = rawText.toLowerCase();
        let i = options.findIndex(
            (o) => String(o).trim().toLowerCase() === wanted
        );
        if (i === -1) {
            i = options.findIndex((o) => {
                const t = String(o).trim().toLowerCase();
                return t && (t.includes(wanted) || wanted.includes(t));
            });
        }
        return i;
    }

    return -1;
};

// ==========================================
// SHORT ANSWER CHECKING
// The correct answer in the quiz can list several accepted answers,
// separated by |   (for example:  7 1/2 | 7.5 | 15/2 ).
// Capital letters, spaces, commas in big numbers (1,750), the minus sign
// and numbers written as a fraction / mixed number / decimal are all treated
// as the same answer. (The test screen uses the same rules.)
// ==========================================
const splitAcceptedAnswers = (text) =>
  String(text ?? "")
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);

const cleanAnswerText = (value, keepCommas = false) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/₹/g, "")
    .replace(/\brs\.?/g, "")
    .replace(/×/g, "x")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/(\d),(?=\d{3}(?!\d))/g, (m, d) => (keepCommas ? m : d))
    .replace(/\s+/g, " ")
    .trim();

const answerAsNumber = (value) => {
  const s = cleanAnswerText(value)
    .replace(/%$/, "")
    .replace(
      /\s*(km\/h|kmph|km|cm|g|min|mins|minutes|minute|hours|hour|hrs|hr|years|year|cookies|times)\s*$/,
      "",
    )
    .trim();
  let m = s.match(/^(-?)(\d+)\s+(\d+)\/(\d+)$/);
  if (m) {
    const d = Number(m[4]);
    if (!d) return null;
    return (m[1] ? -1 : 1) * (Number(m[2]) + Number(m[3]) / d);
  }
  m = s.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (m) {
    const d = Number(m[2]);
    if (!d) return null;
    return Number(m[1]) / d;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
  return null;
};

// "12, 18, 3"  /  "12 18 3"  /  "12 and 18 and 3"  ->  [12, 18, 3]
const answerAsNumberList = (value) => {
  // commas are kept here: "162,486" is the list 162 and 486
  const s = cleanAnswerText(value, true);
  if (!/\d/.test(s)) return null;
  if (s.replace(/-?\d+(?:\.\d+)?|\band\b|[\s,;]/g, "") !== "") return null;
  const nums = s.match(/-?\d+(?:\.\d+)?/g);
  return nums && nums.length > 1 ? nums.map(Number) : null;
};

const sameNumber = (a, b) =>
  Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

const answersMatch = (userValue, correctText) => {
  const user = cleanAnswerText(userValue);
  if (!user) return false;
  const userCompact = user.replace(/\s+/g, "");
  const userNumber = answerAsNumber(userValue);
  const userList = answerAsNumberList(userValue);

  return splitAcceptedAnswers(correctText).some((alt) => {
    if (cleanAnswerText(alt).replace(/\s+/g, "") === userCompact) return true;

    const altNumber = answerAsNumber(alt);
    if (altNumber !== null && userNumber !== null && sameNumber(altNumber, userNumber)) {
      return true;
    }

    const altList = answerAsNumberList(alt);
    return (
      !!altList &&
      !!userList &&
      altList.length === userList.length &&
      altList.every((n, i) => sameNumber(n, userList[i]))
    );
  });
};

const isUnanswered = (a) =>
    a === undefined ||
    a === null ||
    a === -1 ||
    a === "-1" ||
    (typeof a === "string" && a.trim() === "");

// Marks the answers. Returns the score, the cleaned answers to store,
// and the correct answers to show the student AFTER they have submitted.
const markAnswers = (quiz, rawAnswers) => {
    const questions = quiz.questions || [];
    let correct = 0;
    let wrong = 0;
    let marksGot = 0;
    let marksTotal = 0;
    const sectionMap = new Map();
    const storedAnswers = [];
    const answerReveal = [];

    // Marks of one question (default 1) and the section total
    const marksOf = (q) => {
        const m = Number(q && q.marks);
        return Number.isFinite(m) && m >= 0 ? m : 1;
    };
    const addToSection = (q, got, total) => {
        const name = String((q && q.section) || "").trim();
        if (!name) return;
        const row = sectionMap.get(name) || { section: name, got: 0, total: 0 };
        row.got += got;
        row.total += total;
        sectionMap.set(name, row);
    };

    questions.forEach((q, index) => {
        const ua = rawAnswers[index];
        const qMarks = marksOf(q);
        marksTotal += qMarks;
        addToSection(q, 0, qMarks);
        const correctIndex = getCorrectIndex(q);
        const shortQ = isShortAnswerQuestion(q);

        answerReveal.push({
            correctIndex: correctIndex,
            answerText: String(q.answerText || "")
        });

        if (isUnanswered(ua)) {
            storedAnswers.push("");
            return;
        }

        if (shortQ) {
            const correctText = String(q.answerText || "").trim();
            storedAnswers.push(String(ua).trim().slice(0, 300));
            if (correctText && answersMatch(ua, correctText)) {
                correct++;
                marksGot += qMarks;
                addToSection(q, qMarks, 0);
            } else wrong++;
            return;
        }

        const picked = Number(ua);
        storedAnswers.push(
            Number.isInteger(picked) && picked >= 0 && picked < OPTION_LETTERS.length
                ? OPTION_LETTERS[picked]
                : ""
        );
        if (Number.isInteger(picked) && correctIndex >= 0 && picked === correctIndex) {
            correct++;
            marksGot += qMarks;
            addToSection(q, qMarks, 0);
        } else {
            wrong++;
        }
    });

    const total = questions.length;

    return {
        correct,
        wrong,
        total,
        accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
        marksGot,
        marksTotal,
        sectionScores: Array.from(sectionMap.values()),
        storedAnswers,
        answerReveal
    };
};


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
        // ONE TEST SESSION PER STUDENT
        // If another tab / device took over and is still active,
        // this page is not allowed to submit.
        // ==========================================

        const activeSession = await TestSession.findOne({ clerkId: userId });
        const sentSessionId = String(req.body.testSessionId || "");

        if (
            activeSession &&
            sentSessionId &&
            activeSession.sessionId !== sentSessionId &&
            Date.now() - new Date(activeSession.lastSeen).getTime() < 45 * 1000
        ) {
            return res.status(409).json({
                error: "Test open elsewhere",
                message:
                    "This test is open in another tab or device. Please submit it from there."
            });
        }

        const sessionTakeovers = activeSession ? activeSession.takeovers : 0;


        // ==========================================
        // MARK THE TEST ON THE SERVER
        // Marks sent by the browser are ignored.
        // ==========================================

        if (!Array.isArray(req.body.answers)) {
            return res.status(400).json({
                error: "Answers missing",
                message: "Please refresh the page and submit again"
            });
        }

        const quiz = await Quiz.findOne({
            grade: String(req.body.grade).trim()
        })
            .collation({ locale: "en", strength: 2 })
            .lean();

        if (!quiz) {
            return res.status(404).json({
                error: "Quiz not found",
                message: "No quiz was found for this class"
            });
        }

        const marks = markAnswers(quiz, req.body.answers);

        console.log(
            "MARKED ON SERVER:",
            marks.correct, "correct,", marks.wrong, "wrong of", marks.total
        );


        // ==========================================
        // SCREEN VIOLATION DATA
        // ==========================================

        const screenViolations =
            Number(req.body.screenViolations || 0);

        const submissionReason =
            req.body.submissionReason || "manual";


        // ==========================================
        // TAB SWITCH / WINDOW BLUR LOG
        // Clean the data from the browser before saving it
        // (max 200 entries, valid dates only, known reasons only)
        // ==========================================

        const rawFocusEvents = Array.isArray(req.body.focusLossEvents)
            ? req.body.focusLossEvents.slice(0, 200)
            : [];

        const focusLossEvents = rawFocusEvents
            .map((e) => {
                const leftAt = new Date(e && e.leftAt);
                const returnedAt =
                    e && e.returnedAt ? new Date(e.returnedAt) : null;

                return {
                    leftAt: leftAt,
                    returnedAt:
                        returnedAt && !isNaN(returnedAt.getTime())
                            ? returnedAt
                            : null,
                    secondsAway: Math.max(0, Number(e && e.secondsAway) || 0),
                    reason:
                        e && e.reason === "window_blur"
                            ? "window_blur"
                            : "tab_switch"
                };
            })
            .filter((e) => !isNaN(e.leftAt.getTime()));

        const focusLossCount = Math.max(
            Number(req.body.focusLossCount) || 0,
            focusLossEvents.length
        );

        const focusLossSeconds = focusLossEvents.reduce(
            (total, e) => total + e.secondsAway,
            0
        );


        // ==========================================
        // EXTRA SCREEN + CAMERA / MICROPHONE LOG
        // Clean the data from the browser before saving it
        // ==========================================

        const allowedDeviceEvents = [
            "extra_screen_at_start",
            "extra_screen_connected",
            "extra_screen_removed",
            "camera_added",
            "camera_removed",
            "mic_added",
            "mic_removed",
            "speaker_added",
            "speaker_removed",
            "gamepad_connected",
            "gamepad_removed",
            "voice_detected",
            "earphone_connected",
            "earphone_at_start",
            "different_person",
            "phone_detected",
            "book_detected",
            "proctor_camera_stopped",
            "proctor_camera_restored",
            "camera_covered",
            "camera_uncovered",
            "copy_attempt",
            "cut_attempt",
            "paste_attempt",
            "right_click",
            "key_blocked",
            "print_screen",
            "screenshot_attempt",
            "no_face"
        ];

        const rawDeviceEvents = Array.isArray(req.body.deviceEvents)
            ? req.body.deviceEvents.slice(0, 200)
            : [];

        const deviceEvents = rawDeviceEvents
            .map((e) => ({
                at: new Date(e && e.at),
                type: allowedDeviceEvents.includes(e && e.type)
                    ? e.type
                    : "other",
                detail: String((e && e.detail) || "").slice(0, 120)
            }))
            .filter((e) => !isNaN(e.at.getTime()));

        const extraScreenAtStart = ["yes", "no", "unknown"].includes(
            req.body.extraScreenAtStart
        )
            ? req.body.extraScreenAtStart
            : "unknown";

        const blockedActionCount = Math.min(
            Math.max(Number(req.body.blockedActionCount) || 0, 0),
            100000
        );

        const deviceEventCount = Math.max(
            Number(req.body.deviceEventCount) || 0,
            deviceEvents.length
        );


        console.log("GRADE:", req.body.grade);
        console.log("SCREEN VIOLATIONS:", screenViolations);
        console.log("FOCUS LOSS COUNT:", focusLossCount);
        console.log("EXTRA SCREEN AT START:", extraScreenAtStart);
        console.log("DEVICE EVENTS:", deviceEventCount);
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

            totalQuestions: marks.total,

            correct: marks.correct,

            wrong: marks.wrong,

            accuracy: marks.accuracy,

            marksGot: marks.marksGot,

            marksTotal: marks.marksTotal,

            sectionScores: marks.sectionScores,

            answers: marks.storedAnswers,

            timeTaken: Number(req.body.timeTaken || 0),

            questionTimes: Array.isArray(req.body.questionTimes)
                ? req.body.questionTimes
                : [],


            // ------------------------------------------
            // SCREEN VIOLATION DETAILS
            // ------------------------------------------

            screenViolations: screenViolations,

            focusLossCount: focusLossCount,

            focusLossSeconds: focusLossSeconds,

            focusLossEvents: focusLossEvents,

            extraScreenAtStart: extraScreenAtStart,

            deviceEventCount: deviceEventCount,

            deviceEvents: deviceEvents,

            blockedActionCount: blockedActionCount,

            sessionTakeovers: sessionTakeovers,

            submissionReason: submissionReason,


            // ------------------------------------------
            // DATE
            // ------------------------------------------

            startDate: req.body.startDate || new Date()
        });


        // The test is finished: forget the active session
        try {
            await TestSession.deleteOne({ clerkId: userId });
        } catch (e) {
            console.log("Could not clear test session:", e.message);
        }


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

        // The correct answers are sent back ONLY now, after the test is saved,
        // so the student can see the review screen.
        return res.status(201).json({
            ...result.toObject(),
            answerReveal: marks.answerReveal
        });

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