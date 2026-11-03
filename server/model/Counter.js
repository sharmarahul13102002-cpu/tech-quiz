import mongoose from "mongoose";

// A tiny counter used to give every enrolled student the next enrollment number
// (BZ-SM-000001, BZ-SM-000002, ...). The number never repeats.
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

export default mongoose.model("Counter", counterSchema);