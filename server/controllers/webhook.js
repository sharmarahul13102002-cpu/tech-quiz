import { Webhook } from "svix";
import User from "../model/User.js";
import "dotenv/config";

export const clerkWebhook = async (req, res) => {
    try {
        console.log("WEBHOOK HIT 🔥");

        const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET;

        const payload = req.body.toString();

        const headers = req.headers;

        const wh = new Webhook(WEBHOOK_SECRET);

        const evt = wh.verify(payload, {
            "svix-id": headers["svix-id"],
            "svix-timestamp": headers["svix-timestamp"],
            "svix-signature": headers["svix-signature"],
        });

        const { type, data } = evt;

        console.log("EVENT TYPE:", type);


        // ==========================================
        // USER CREATED
        // ==========================================
        if (type === "user.created") {

            const primaryEmail =
                data.email_addresses?.find(
                    (e) => e.id === data.primary_email_address_id
                )?.email_address || "";


            // ==========================================
            // ADMIN EMAILS COME FROM THE ADMIN_EMAILS SETTING
            // ==========================================
            const adminEmails = (process.env.ADMIN_EMAILS || "")
                .split(",")
                .map((e) => e.trim().toLowerCase())
                .filter(Boolean);

            const role = adminEmails.includes(primaryEmail.toLowerCase())
                ? "admin"
                : "user";


            await User.findOneAndUpdate(
                {
                    clerkId: data.id
                },
                {
                    clerkId: data.id,
                    email: primaryEmail,
                    fullName:
                        `${data.first_name || ""} ${data.last_name || ""}`.trim(),
                    role: role
                },
                {
                    upsert: true,
                    new: true
                }
            );
        }


        // ==========================================
        // SESSION CREATED / LOGIN
        // ==========================================
        if (type === "session.created") {

            console.log("LOGIN DETECTED");

            await User.findOneAndUpdate(
                {
                    clerkId: data.user_id
                },
                {
                    clerkId: data.user_id,
                    isLoggedIn: true
                },
                {
                    upsert: true,
                    new: true
                }
            );
        }


        // ==========================================
        // SESSION ENDED / LOGOUT
        // ==========================================
        if (type === "session.ended") {

            console.log("LOGOUT DETECTED");

            await User.findOneAndUpdate(
                {
                    clerkId: data.user_id
                },
                {
                    isLoggedIn: false
                }
            );
        }


        // ==========================================
        // SESSION REMOVED / LOGOUT
        // ==========================================
        if (type === "session.removed") {

            console.log("LOGOUT DETECTED");

            await User.findOneAndUpdate(
                {
                    clerkId: data.user_id
                },
                {
                    isLoggedIn: false
                }
            );
        }


        res.status(200).json({
            success: true
        });

    } catch (err) {

        console.log("WEBHOOK ERROR:", err);

        res.status(400).json({
            error: "Webhook error"
        });
    }
};//server/controllers/webhook.js