import Quiz from "../model/Quiz.js";

// Admin creates quizzes by uploading CSV file or via JSON input
const LETTERS = ["A", "B", "C", "D"];

// Match class names without caring about capital / small letters,
// so "Grade 1-2", "grade 1-2" and "GRADE 1-2" are the same class.
const CASE_INSENSITIVE = { locale: "en", strength: 2 };

// =====================================================
// CREATE / UPDATE QUIZ
// A quiz with the same class name is REPLACED (other classes are untouched).
// =====================================================
export const uploadQuiz = async (req, res) => {
  try {
    const { grade, timeLimit, questions } = req.body;
    const createdBy = req.auth?.userId;

    // Validation
    if (!grade || !grade.trim()) {
      return res.status(400).json({
        success: false,
        message: "Grade is required",
      });
    }

    if (!timeLimit || Number(timeLimit) < 1) {
      return res.status(400).json({
        success: false,
        message: "Time limit must be at least 1 minute",
      });
    }

    if (!questions || !Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Questions are required",
      });
    }

    const cleanGrade = grade.trim();

    // Does a quiz for this class already exist? (used only to tell the admin
    // whether the quiz was created or replaced)
    const existing = await Quiz.findOne({ grade: cleanGrade })
      .collation(CASE_INSENSITIVE)
      .select("_id");

    const quiz = await Quiz.findOneAndUpdate(
      {
        grade: cleanGrade,
      },
      {
        grade: cleanGrade,
        timeLimit: Number(timeLimit),
        questions,
        totalQuestions: questions.length,
        createdBy,
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        collation: CASE_INSENSITIVE,
      }
    );

    res.status(200).json({
      success: true,
      replaced: !!existing,
      message: existing
        ? "Quiz replaced successfully"
        : "Quiz created successfully",
      quiz,
    });
  } catch (error) {
    console.error("UPLOAD QUIZ ERROR:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Server error while uploading quiz",
    });
  }
};

// =====================================================
// GET ALL QUIZZES  (ADMIN ONLY - includes the answers)
// =====================================================
export const getAllQuizzes = async (req, res) => {
  try {
    const quizzes = await Quiz.find().sort({
      updatedAt: -1,
    });

    res.status(200).json(quizzes);
  } catch (error) {
    console.error("GET QUIZZES ERROR:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Server error while fetching quizzes",
    });
  }
};

// =====================================================
// GET QUIZZES FOR STUDENTS
// Same as above, but WITHOUT the answers (answerKey / answerText),
// so students cannot find the answers in the browser.
// =====================================================
export const getStudentQuizzes = async (req, res) => {
  try {
    const quizzes = await Quiz.find()
      .sort({ updatedAt: -1 })
      .select("-createdBy")
      .lean();

    const safeQuizzes = quizzes.map((quiz) => ({
      _id: quiz._id,
      grade: quiz.grade,
      timeLimit: quiz.timeLimit,
      totalQuestions: quiz.totalQuestions,
      updatedAt: quiz.updatedAt,
      questions: (quiz.questions || []).map((q) => ({
        _id: q._id,
        question: q.question,
        type: q.type,
        options: q.options,
        group: q.group || "",
        groupText: q.groupText || "",
        image: q.image || "",
        flashItems: q.flashItems || [],
        flashSeconds: q.flashSeconds || 0,
        timedSeconds: q.timedSeconds || 0,
        // time for this one question (marks, section and level stay on the server)
        questionSeconds: q.questionSeconds || 0,
      })),
    }));

    res.status(200).json(safeQuizzes);
  } catch (error) {
    console.error("GET STUDENT QUIZZES ERROR:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Server error while fetching quizzes",
    });
  }
};

// =====================================================
// DELETE QUIZ BY ID
// =====================================================
export const deleteQuiz = async (req, res) => {
  try {
    const { id } = req.params;

    const quiz = await Quiz.findByIdAndDelete(id);

    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: "Quiz not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Quiz deleted successfully",
    });
  } catch (error) {
    console.error("DELETE QUIZ ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Server error while deleting quiz",
    });
  }
};
