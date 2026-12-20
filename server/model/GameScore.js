import mongoose from "mongoose";

// One row = one finished game that earned points (for the weekly leaderboard).
// Nothing here changes the free-play counting (that stays in GamePlay).
const gameScoreSchema = new mongoose.Schema(
  {
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: "GameLead", required: true, index: true },
    gameId: { type: String, required: true, trim: true },
    weekKey: { type: String, required: true }, // like 2026-W46 (Monday to Sunday, India time)
    dayKey: { type: String, required: true }, // like 2026-11-12 (India time) - used for streaks
    board: { type: String, enum: ["enrolled", "visitors"], required: true },
    classGroup: { type: String, default: "" }, // "1-2", "3-4" or "5-7"
    displayName: { type: String, default: "" }, // "Aarav S." - the only name shown to students
    points: { type: Number, required: true },
    maxPoints: { type: Number, default: 0 },
    perfect: { type: Boolean, default: false },
    speedStar: { type: Boolean, default: false },
    seconds: { type: Number, default: 0 },
    detail: { type: String, default: "" }, // like "9 of 10 right"
    hidden: { type: Boolean, default: false }, // the admin removed this entry
  },
  { timestamps: true }
);

gameScoreSchema.index({ weekKey: 1, board: 1, classGroup: 1, hidden: 1 });
gameScoreSchema.index({ leadId: 1, weekKey: 1, gameId: 1 });

export default mongoose.model("GameScore", gameScoreSchema);