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

const app = express();
const PORT = process.env.PORT || 8080;

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(cors());

// Webhook must get the raw message, so this line MUST stay above express.json()
app.use("/api/users/webhook/clerk", express.raw({ type: "application/json" }));

app.use(express.json());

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

app.use("/api/admin", adminRoutes);

app.use("/api/result", resultRoutes);

app.use("/api/proctoring", proctoringRoutes);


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