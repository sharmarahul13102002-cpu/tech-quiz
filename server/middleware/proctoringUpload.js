import multer from "multer";
 
 
// ==========================================
// STORAGE (IN MEMORY)
// ==========================================
// Photos are no longer saved on the server's disk (Render deletes the disk
// on every restart). The file stays in memory as req.file.buffer and the
// controller sends it straight to Cloudinary.
 
const storage = multer.memoryStorage();
 
 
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
 
