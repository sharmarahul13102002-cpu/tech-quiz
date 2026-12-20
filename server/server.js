import dns from "node:dns";

dns.setServers(["8.8.8.8", "8.8.4.4"]);
dns.setDefaultResultOrder("ipv4first");

import express from "express";
import cors from "cors";
import "dotenv/config";
import { connectDB } from "./config/db.js";
import { clerkMiddleware } from "@clerk/express";

import adminRoutes from "./routes/admin.js";
import resultRoutes from "./routes/result.js";
import userRoutes from "./routes/user.js";
import proctoringRoutes from "./routes/proctoring.js";
import analyticsRoutes from "./routes/analytics.js";
import gamesRoutes from "./routes/games.js";
import studentRoutes from "./routes/student.js";
import liveAdminRoutes from "./routes/liveAdmin.js";
import testInviteRoutes from "./routes/testInvites.js";
import pilotRoutes from "./routes/pilot.js";
import enrollmentMailRoutes from "./routes/enrollmentMail.js";
import teacherRoutes from "./routes/teacherRoutes.js";
import teacherAdminRoutes from "./routes/teacherAdminRoutes.js";

const app = express();
const PORT = process.env.PORT || 8080;

// ==========================================
// MIDDLEWARE
// ==========================================

// Allowed websites. On your computer there is no CORS_ORIGINS setting, so all are allowed.
// On Render we will set CORS_ORIGINS to your two Netlify addresses.
const corsOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(",").map((o) => o.trim())
  : true;

app.use(cors({ origin: corsOrigins }));

// Webhook must get the raw message, so this line MUST stay above express.json()
app.use("/api/users/webhook/clerk", express.raw({ type: "application/json" }));

// 16mb, because an e-mailed report card PDF and a teacher's lesson file (up to 10 MB) travel inside the request
app.use(express.json({ limit: "16mb" }));

app.use(clerkMiddleware());


// ==========================================
// STATIC UPLOADS
// ==========================================
//
// Proctoring images will be stored inside:
// server/uploads/proctoring
//
// These images can then be accessed through:
// http://localhost:8080/uploads/proctoring/filename.jpg
//

app.use("/uploads", express.static("uploads"));


// ==========================================
// CONNECT DATABASE
// ==========================================

connectDB();


// ==========================================
// ROUTES
// ==========================================

app.use("/api/users", userRoutes);

app.use("/api/admin/live", liveAdminRoutes);
app.use("/api/admin/teachers", teacherAdminRoutes);
app.use("/api/admin", adminRoutes);

app.use("/api/result", resultRoutes);

app.use("/api/proctoring", proctoringRoutes);

app.use("/api/analytics", analyticsRoutes);

app.use("/api/games", gamesRoutes);

app.use("/api/student", studentRoutes);

app.use("/api/teacher", teacherRoutes);

app.use("/api/test-invites", testInviteRoutes);

app.use("/api/pilot", pilotRoutes);
app.use("/api/enrollment-mail", enrollmentMailRoutes);


// ==========================================
// TEST API
// ==========================================

app.get("/", (req, res) => {
  res.send("API WORKING");
});


// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {
  console.log(`Server Started on http://localhost:${PORT}`);
}); //server.js