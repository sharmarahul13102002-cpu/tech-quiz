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
        },

        // A picture shown above the question (the link to the picture, for
        // example a Cloudinary link). Empty = no picture.
        image: {
            type: String,
            default: "",
            trim: true,
            validate: {
                validator: function (v) {
                    return !v || /^https?:\/\/\S+$/i.test(v) || /^\/\S+$/.test(v);
                },
                message: "The picture link must start with https:// (or with / for a file on the quiz site)"
            }
        },

        // FLASH question: this sequence of numbers is shown ALL TOGETHER on the
        // test screen for flashSeconds seconds (only once), then it disappears
        // and the student types it from memory. Short Answer questions only.
        flashItems: {
            type: [String],
            default: [],
            validate: {
                validator: function (v) {
                    if (!Array.isArray(v) || v.length === 0) return true;
                    return (
                        this.type === "short_answer" &&
                        v.length <= 20 &&
                        v.every(x => typeof x === "string" && x.trim() && x.trim().length <= 12)
                    );
                },
                message: "Flash numbers are only for Short Answer questions (at most 20 numbers)"
            }
        },

        flashSeconds: {
            type: Number,
            default: 0,
            min: 0,
            max: 30
        },

        // TIMED CHALLENGE (for example a "solve all 6 within 90 seconds" screen):
        // when this is more than 0 the questions of the screen are shown only
        // after the student presses Start, stay for this many seconds, and then
        // disappear (the answers typed so far are kept).
        timedSeconds: {
            type: Number,
            default: 0,
            min: 0,
            max: 900
        },

        // MARKS of this question (for example 1, 2 or 3). Used to work out the
        // student's marks. Never sent to the student.
        marks: {
            type: Number,
            default: 1,
            min: 0,
            max: 100
        },

        // TIME FOR THIS ONE QUESTION, in seconds. When every question of a test
        // has this, the test runs question by question: each question has its
        // own countdown and moves on by itself when it reaches zero.
        // 0 = this question has no timer of its own.
        questionSeconds: {
            type: Number,
            default: 0,
            min: 0,
            max: 3600
        },

        // Section name (for example "A. Addition") and level (Easy / Medium /
        // Hard). Used only for the section-wise marks in the Excel report.
        section: {
            type: String,
            default: "",
            trim: true
        },

        level: {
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
