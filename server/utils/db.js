import multer from "multer";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

// Supabase client instance.
// NOTE: this uses the service-role key, which bypasses row-level security.
// Every query in server/routes must scope itself to req.user.id.
const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// No session is ever stored on this client: every user token is verified per request.
export const supabase = createClient(supabaseUrl || "", supabaseKey || "", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

// Allowed upload types → file extension used for the storage path
export const ALLOWED_UPLOAD_MIME_TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

// Multer upload instance (in-memory; files are forwarded to Supabase Storage)
const storage = multer.memoryStorage();
export const upload = multer({
  storage,
  // Also cap the non-file form fields (only reportType is expected)
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, fieldSize: 1024, parts: 10 },
  fileFilter: (req, file, cb) => {
    if (Object.prototype.hasOwnProperty.call(ALLOWED_UPLOAD_MIME_TYPES, file.mimetype)) {
      return cb(null, true);
    }
    // Turned into a 400 by the error handler in index.js
    const err = new Error("Unsupported file type. Upload a PDF, JPEG, PNG or WebP file.");
    err.code = "UNSUPPORTED_FILE_TYPE";
    cb(err);
  },
});
