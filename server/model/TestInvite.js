import mongoose from "mongoose";

// One row per test link e-mailed to a candidate from the admin panel (Send test).
// Every candidate gets a PERSONAL link: the main quiz address + ?t=<token>.
// The link works until expiresAt (24 hours after it was sent, by default).
// hours = 0 means OPEN ACCESS: no expiry (expiresAt stays empty) until the admin presses Disable.
const testInviteSchema = new mongoose.Schema(
  {
    // Random, hard to guess. This is the "?t=" part of the personal link.
    token: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    classGroup: { type: String, default: "", trim: true },

    hours: { type: Number, default: 24 },
    sentAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null },

    // The e-mail text used for this person (with {name}, {link} ... placeholders). Empty = the standard text.
    mailSubject: { type: String, default: "" },
    mailBody: { type: String, default: "" },

    // "sent" = mail accepted, "local" = printed in the server window (no mail service set), "failed" = mail not sent
    mailStatus: { type: String, default: "sent" },
    mailError: { type: String, default: "" },

    // First time the link was opened in time / first time it was opened too late
    openedAt: { type: Date, default: null },
    lastOpenedAt: { type: Date, default: null },
    lateOpenedAt: { type: Date, default: null },
    lateOpenCount: { type: Number, default: 0 },

    // Admin pressed "Send again": this row is replaced by a newer link
    supersededAt: { type: Date, default: null },

    // Admin pressed "Disable": the link stops working (can be switched on again)
    disabledAt: { type: Date, default: null },

    sentBy: { type: String, default: "" }, // Clerk id of the admin
    sentByName: { type: String, default: "" }, // name of the admin who pressed the button
    sentByEmail: { type: String, default: "" }, // e-mail of that admin

    // Set when the link was sent from "Pilot Responses" (the id of the registration row)
    pilotId: { type: mongoose.Schema.Types.ObjectId, ref: "PilotResponse", default: null },
  },
  { timestamps: true }
);

export default mongoose.model("TestInvite", testInviteSchema);