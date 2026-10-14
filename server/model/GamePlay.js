import mongoose from "mongoose";

// One row per (person, game).
//   count   = free plays used in this game (never goes above the free limit)
//   blocked = how many times the person tried to play after the limit
//             (shows who is really interested - good for follow-up calls)
const gamePlaySchema = new mongoose.Schema(
  {
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: "GameLead", required: true },
    gameId: { type: String, required: true, trim: true },
    count: { type: Number, default: 0 },
    blocked: { type: Number, default: 0 },
    firstPlayedAt: { type: Date },
    lastPlayedAt: { type: Date },
  },
  { timestamps: true }
);

gamePlaySchema.index({ leadId: 1, gameId: 1 }, { unique: true });

export default mongoose.model("GamePlay", gamePlaySchema);
