import Quiz from "../model/Quiz.js";

// Admin creates quizzes by uploading CSV file or via JSON input
const LETTERS = ["A", "B", "C", "D"];

// =====================================================
// CREATE / UPDATE QUIZ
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

    const quiz = await Quiz.findOneAndUpdate(
      {
        grade: cleanGrade.toLowerCase(),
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
      }
    );

    res.status(200).json({
      success: true,
      message: "Quiz created successfully",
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
// GET ALL QUIZZES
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