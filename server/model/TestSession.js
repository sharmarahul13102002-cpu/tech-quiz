import mongoose from "mongoose";

// One document per student who is taking a test right now.
// It remembers WHICH browser tab / device is the active one.
const testSessionSchema = new mongoose.Schema(
    {
        // Clerk user id of the student
        clerkId: {
            type: String,
            required: true,
            unique: true
        },

        // Random id made by the student's browser page
        sessionId: {
            type: String,
            required: true
        },

        grade: {
            type: String,
            default: ""
        },

        // Last time the active page told the server "I am still here"
        lastSeen: {
            type: Date,
            default: Date.now
        },

        // How many times another tab / device took over during this attempt
        takeovers: {
            type: Number,
            default: 0
        }
    },
    { timestamps: true }
);

// Old, forgotten sessions are removed automatically after 1 day
testSessionSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 86400 });

export default mongoose.model("TestSession", testSessionSchema);
