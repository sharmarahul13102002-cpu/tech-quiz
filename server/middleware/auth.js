import User from "../model/User.js";

// ==========================================
// AUTHENTICATED USER
// ==========================================
export const protect = async (req, res, next) => {
    try {
        if (!req.auth || !req.auth.userId) {
            return res.status(401).json({
                message: "Authentication required"
            });
        }

        next();
    } catch (error) {
        console.error("AUTH ERROR:", error);

        res.status(500).json({
            message: "Server Error"
        });
    }
};


// ==========================================
// ADMIN ONLY
// ==========================================
export const isAdmin = async (req, res, next) => {
    try {
        const clerkId = req.auth?.userId;

        if (!clerkId) {
            return res.status(401).json({
                message: "Authentication required"
            });
        }

        const user = await User.findOne({ clerkId });

        if (!user || user.role !== "admin") {
            return res.status(403).json({
                message: "Access denied. Admins only."
            });
        }

        next();

    } catch (error) {
        console.error("ADMIN AUTH ERROR:", error);

        res.status(500).json({
            message: "Server Error"
        });
    }
};