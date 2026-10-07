import multer from "multer";
import fs from "node:fs";
import path from "node:path";


// ==========================================
// PROCTORING UPLOAD DIRECTORY
// ==========================================

const uploadDirectory = path.join(
  process.cwd(),
  "uploads",
  "proctoring"
);


// ==========================================
// CREATE DIRECTORY IF NOT EXISTS
// ==========================================

if (!fs.existsSync(uploadDirectory)) {
  fs.mkdirSync(uploadDirectory, {
    recursive: true,
  });
}


// ==========================================
// STORAGE
// ==========================================

const storage = multer.diskStorage({

  destination: (req, file, cb) => {
    cb(null, uploadDirectory);
  },

  filename: (req, file, cb) => {

    const userId = req.auth?.userId || "user";

    const safeUserId = String(userId)
      .replace(/[^a-zA-Z0-9_-]/g, "_");

    const extension = path.extname(file.originalname) || ".jpg";

    const filename =
      `snapshot_${safeUserId}_${Date.now()}_${Math.random()
        .toString(36)
        .substring(2, 8)}${extension}`;

    cb(null, filename);
  },

});


// ==========================================
// FILE FILTER
// ==========================================

const fileFilter = (req, file, cb) => {

  if (file.mimetype && file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new Error("Only image files are allowed"));
  }

};


// ==========================================
// MULTER CONFIGURATION
// ==========================================

const upload = multer({

  storage,

  fileFilter,

  limits: {
    fileSize: 5 * 1024 * 1024,
  },

});


export default upload;