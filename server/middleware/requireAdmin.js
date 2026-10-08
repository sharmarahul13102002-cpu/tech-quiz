import { getAuth } from "@clerk/express";
import User from "../model/User.js";

// ==========================================
// ADMIN-ONLY LOCK
// ==========================================
// Put this in front of any route that only admins may use.
// 1. Checks the person is signed in with Clerk.
// 2. Finds them in MongoDB and checks that role is "admin".
// Anyone else gets an error and the route code never runs.

const requireAdmin = async (req, res, next) => {
  try {
    const { userId } = getAuth(req);

    if (!userId) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Please sign in",
      });
    }

    const user = await User.findOne({ clerkId: userId });

    if (!user || user.role !== "admin") {
      return res.status(403).json({
        error: "Admin access required",
        message: "Only admin can view this",
      });
    }

    next();
  } catch (err) {
    console.error("REQUIRE ADMIN ERROR:", err);
    return res.status(500).json({
      error: "Failed to check admin access",
      message: err.message,
    });
  }
};

export default requireAdmin;
