import mongoose from "mongoose";

const questionSchema = new mongoose.Schema(
    {
        question: {
            type: String,
            required: true,
            trim: true
        },

        type: {
            type: String,
            enum: ["mcq", "short_answer"],
            default: "mcq",
            required: true
        },

        options: {
            type: [String],
            default: [],
            validate: {
                validator: function (v) {

                    // MCQ must have exactly 4 options
                    if (this.type === "mcq") {
                        return (
                            Array.isArray(v) &&
                            v.length === 4 &&
                            v.every(opt => opt && opt.trim())
                        );
                    }

                    // Short answer should not have MCQ options
                    if (this.type === "short_answer") {
                        return Array.isArray(v) && v.length === 0;
                    }

                    return false;
                },

                message:
                    "MCQ must have 4 options and Short Answer must have no options"
            }
        },

        answerKey: {
            type: String,
            enum: ["A", "B", "C", "D", ""],
            default: "",

            required: function () {
                return this.type === "mcq";
            }
        },

        answerText: {
            type: String,
            default: "",
            trim: true,

            required: function () {
                return this.type === "short_answer";
            }
        },

        // Questions that have the same group are shown together on ONE screen
        // (for example the two blanks of one puzzle).
        group: {
            type: String,
            default: "",
            trim: true
        },

        // The common question text of a group, shown once above its parts
        groupText: {
            type: String,
            default: "",
            trim: true
        }
    },

    {
        _id: true
    }
);


const quizSchema = new mongoose.Schema(
    {
        // Grade / Class
        grade: {
            type: String,
            required: true,
            trim: true
        },

        // Quiz time in minutes
        timeLimit: {
            type: Number,
            required: true,
            min: 1
        },

        // Questions
        questions: {
            type: [questionSchema],
            required: true,

            validate: {
                validator: function (v) {
                    return Array.isArray(v) && v.length > 0;
                },

                message: "Quiz must contain at least one question"
            }
        },

        // Total number of questions
        totalQuestions: {
            type: Number
        },

        // Clerk Admin User ID
        createdBy: {
            type: String,
            required: true
        }
    },

    {
        timestamps: true
    }
);


// One quiz for one grade/class
quizSchema.index(
    { grade: 1 },
    { unique: true }
);


export default mongoose.model("Quiz", quizSchema);
