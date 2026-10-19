import mongoose from "mongoose";

// ==========================================
// APP SETTING
// A small key/value store for settings the admin can change from the panel.
// Right now it holds the default report card e-mail wording
// (key: "reportEmailTemplate", value: { subject, body }).
// ==========================================
const appSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

const AppSetting = mongoose.model("AppSetting", appSettingSchema);

export default AppSetting;
