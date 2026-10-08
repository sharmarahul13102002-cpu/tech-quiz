import ProctoringSnapshot from "../model/ProctoringSnapshot.js";
import { getAuth } from "@clerk/express";
import { v2 as cloudinary } from "cloudinary";

// Sends one in-memory image to Cloudinary and returns the upload result.
// Settings are read here (not at import time) so the .env / Render
// variables are always loaded before they are used.
const uploadToCloudinary = (buffer) =>
  new Promise((resolve, reject) => {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });

    const stream = cloudinary.uploader.upload_stream(
      { folder: "tech-quiz/proctoring", resource_type: "image" },
      (error, result) => (error ? reject(error) : resolve(result))
    );

    stream.end(buffer);
  });

export const uploadSnapshot = async (req, res) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    if (!req.file) return res.status(400).json({ message: "Snapshot image is required" });

    const {
      sessionId,
      eventType,
      capturedAt,
      elapsedTime,
      screenViolations,
      studentName,
      grade,
      questionNumber,
      consentAt,
    } = req.body;

    if (!sessionId) return res.status(400).json({ message: "Session ID is required" });
    if (!studentName) return res.status(400).json({ message: "Student name is required" });
    if (!grade) return res.status(400).json({ message: "Grade is required" });

    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      console.error("CLOUDINARY SETTINGS MISSING on the server.");
      return res.status(500).json({ message: "Image storage is not configured" });
    }

    // Upload to Cloudinary; the permanent https link is what we store.
    const uploaded = await uploadToCloudinary(req.file.buffer);
    const imageUrl = uploaded.secure_url;

    const snapshot = await ProctoringSnapshot.create({
      userId,
      sessionId,
      studentName,
      grade,
      questionNumber: Number(questionNumber) || 0,
      capturedAt: capturedAt ? new Date(capturedAt) : new Date(),
      elapsedTime: Number(elapsedTime) || 0,
      imageUrl,
      storageKey: uploaded.public_id,
      eventType: eventType || "periodic",
      screenViolations: Number(screenViolations) || 0,
      consentAt: consentAt ? new Date(consentAt) : null,
    });

    return res.status(201).json({
      message: "Proctoring snapshot uploaded successfully",
      snapshot: {
        id: snapshot._id,
        sessionId: snapshot.sessionId,
        eventType: snapshot.eventType,
        imageUrl: snapshot.imageUrl,
        capturedAt: snapshot.capturedAt,
      },
    });
  } catch (error) {
    console.error("PROCTORING SNAPSHOT ERROR:", error);
    return res.status(500).json({
      message: "Failed to upload proctoring snapshot",
      error: error.message,
    });
  }
};

export const getSessionSnapshots = async (req, res) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const { sessionId } = req.params;
    if (!sessionId) return res.status(400).json({ message: "Session ID is required" });

    const snapshots = await ProctoringSnapshot.find({ sessionId })
      .sort({ capturedAt: 1 })
      .lean();

    return res.status(200).json({ count: snapshots.length, snapshots });
  } catch (error) {
    console.error("GET PROCTORING SNAPSHOTS ERROR:", error);
    return res.status(500).json({
      message: "Failed to get proctoring snapshots",
      error: error.message,
    });
  }
};

// Admin evidence endpoint: role/metadata check intentionally removed.
// A signed-in Clerk user can load the evidence for the requested student.
export const getAdminEvidenceForResult = async (req, res) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const studentUserId = req.params.userId;
    if (!studentUserId) {
      return res.status(400).json({ message: "Student user ID is required" });
    }

    let before = new Date();
    if (req.query.before) {
      const requestedDate = new Date(req.query.before);
      if (!Number.isNaN(requestedDate.getTime())) before = requestedDate;
    }

    const latestSnapshot = await ProctoringSnapshot.findOne({
      userId: studentUserId,
      capturedAt: { $lte: before },
    })
      .sort({ capturedAt: -1 })
      .lean();

    if (!latestSnapshot) {
      return res.status(200).json({
        sessionId: "",
        count: 0,
        snapshots: [],
        message: "No proctoring snapshots found for this test",
      });
    }

    const snapshots = await ProctoringSnapshot.find({
      sessionId: latestSnapshot.sessionId,
    })
      .sort({ capturedAt: 1 })
      .lean();

    return res.status(200).json({
      sessionId: latestSnapshot.sessionId,
      count: snapshots.length,
      snapshots,
    });
  } catch (error) {
    console.error("GET ADMIN PROCTORING EVIDENCE ERROR:", error);
    return res.status(500).json({
      message: "Failed to load proctoring evidence",
      error: error.message,
    });
  }
};

export default {
  uploadSnapshot,
  getSessionSnapshots,
  getAdminEvidenceForResult,
};
