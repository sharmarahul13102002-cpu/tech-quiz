import User from '../model/User.js';
import { getAuth } from "@clerk/express";

export const getStats = async (req, res) => {
    try {
        const { userId } = getAuth(req);
        if (!userId) {
            return res.status(401).json({ message: "Unauthorized" });
        }

        // Admin accounts are not students, so they are left out of both counts.
        // This matches the Registered number in the Overview section.
        const studentsOnly = { role: { $ne: "admin" } };
        const totalUsers = await User.countDocuments(studentsOnly);
        const loggedInUsers = await User.countDocuments({
            ...studentsOnly,
            isLoggedIn: true
        });
        res.json({
            totalUsers,
            loggedInUsers: loggedInUsers,
            loggedInPercentage: totalUsers > 0 ? ((loggedInUsers / totalUsers) * 100).toFixed(2) : "0.00"});

    } catch (err) {
        console.log("ADMIN STATS ERROR:", err);
        res.status(500).json({ message: "Server error" });
    }
}