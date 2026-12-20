import mongoose from "mongoose";

// One row per announcement e-mail ("register your interest" + the form link) sent from the admin panel
// (Registrations tab > Send registration invite). It keeps who sent it and when.
const registrationInviteSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    subject: { type: String, default: "" },
    sentAt: { type: Date, default: Date.now },
    mailStatus: { type: String, default: "sent" }, // sent | local | failed
    mailError: { type: String, default: "" },
    sentBy: { type: String, default: "" }, // Clerk id of the admin
    sentByName: { type: String, default: "" },
    sentByEmail: { type: String, default: "" },
  },
  { timestamps: true }
);

export default mongoose.model("RegistrationInvite", registrationInviteSchema);