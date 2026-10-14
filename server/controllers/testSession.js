import TestSession from "../model/TestSession.js";
import { getAuth } from "@clerk/express";
import { logTestStarted } from "./analyticsController.js";

// If the active page has not checked in for this long, it is treated as closed
export const SESSION_ALIVE_MS = 45 * 1000;

const cleanId = (value) => String(value || "").trim().slice(0, 100);


// ==========================================
// CLAIM THE TEST SESSION
// Called when a test starts or is resumed.
// The FIRST tab / device keeps the test. If the student opens the test in a
// second tab or device while the first one is still alive, the second one
// is refused (active: false, blocked: true) and nothing changes for the first.
// If the first one has been silent for 45 seconds it is treated as closed,
// and the new page can take the test.
// ==========================================
export const claimTestSession = async (req, res) => {
    try {
        const { userId } = getAuth(req);

        if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
        }

        const sessionId = cleanId(req.body.sessionId);

        if (!sessionId) {
            return res.status(400).json({ message: "sessionId is required" });
        }

        const fresh = req.body.fresh === true;
        const grade = cleanId(req.body.grade);
        const now = new Date();

        const existing = await TestSession.findOne({ clerkId: userId });

        // Another page was still active a moment ago = a take-over
        const takeover =
            !!existing &&
            existing.sessionId !== sessionId &&
            now.getTime() - new Date(existing.lastSeen).getTime() < SESSION_ALIVE_MS;

        let takeovers = existing ? existing.takeovers : 0;

        // The first page is still alive: refuse the second one.
        // The counter "Opened in Another Tab / Device" goes up by one.
        if (takeover) {
            await TestSession.updateOne(
                { clerkId: userId, sessionId: existing.sessionId },
                { $inc: { takeovers: 1 } }
            );
            return res.status(200).json({ active: false, blocked: true });
        }

        // A brand new attempt starts the count from zero
        if (fresh) takeovers = 0;

        await TestSession.findOneAndUpdate(
            { clerkId: userId },
            {
                clerkId: userId,
                sessionId: sessionId,
                grade: grade,
                lastSeen: now,
                takeovers: takeovers
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        // A brand new attempt = "test started" for the admin overview
        if (fresh) logTestStarted(userId, grade);

        return res.status(200).json({ active: true, blocked: false });
    } catch (err) {
        console.log("CLAIM TEST SESSION ERROR:", err);
        return res.status(500).json({ message: "Could not start test session" });
    }
};


// ==========================================
// HEARTBEAT
// The test page calls this every 15 seconds.
// active: false = another tab / device has taken over.
// ==========================================
export const heartbeatTestSession = async (req, res) => {
    try {
        const { userId } = getAuth(req);

        if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
        }

        const sessionId = cleanId(req.body.sessionId);

        if (!sessionId) {
            return res.status(400).json({ message: "sessionId is required" });
        }

        const now = new Date();

        // This page is the active one: just say "still here"
        const mine = await TestSession.findOneAndUpdate(
            { clerkId: userId, sessionId: sessionId },
            { lastSeen: now },
            { new: true }
        );

        if (mine) {
            return res.status(200).json({ active: true });
        }

        const other = await TestSession.findOne({ clerkId: userId });

        // Nothing saved at all (for example the record expired): take it
        if (!other) {
            try {
                await TestSession.create({
                    clerkId: userId,
                    sessionId: sessionId,
                    grade: cleanId(req.body.grade),
                    lastSeen: now,
                    takeovers: 0
                });
                return res.status(200).json({ active: true });
            } catch (e) {
                // another page created it first
                return res.status(200).json({ active: false });
            }
        }

        return res.status(200).json({ active: false });
    } catch (err) {
        console.log("TEST SESSION HEARTBEAT ERROR:", err);
        return res.status(500).json({ message: "Heartbeat failed" });
    }
};
