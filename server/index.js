import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { requireAuth } from "./middleware/auth.js";

dotenv.config();

const app = express();
const port = process.env.PORT || 3001;

app.disable("x-powered-by");

// Behind a reverse proxy (Render) the client IP is in X-Forwarded-For. Only trust it when told to,
// otherwise anyone could spoof the header to dodge the IP-based limiter below.
// TRUST_PROXY = number of proxy hops (Render: 1). Defaults to 1 on Render, off elsewhere.
const trustProxy = process.env.TRUST_PROXY ?? (process.env.RENDER ? "1" : "");
if (trustProxy) app.set("trust proxy", /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

// Built-in origins plus any extra ones from CLIENT_ORIGINS (comma-separated)
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  "https://pcos1.onrender.com",
  ...(process.env.CLIENT_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean),
];

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    const err = new Error("Not allowed by CORS");
    err.code = "CORS_NOT_ALLOWED";
    cb(err);
  },
  credentials: true,
}));

// Failed logins are limited per IP before auth runs, so bad tokens can't be used to hammer
// Supabase Auth through this server. Only 401 responses count; requests without a token
// are rejected locally and are not counted.
const authFailureLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.headers.authorization,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  skipSuccessfulRequests: true,
  message: { error: "Too many failed sign-in attempts, please try again later." },
});

// Authenticated limits are per user (not per IP), so users behind one IP/proxy don't share a quota
// and one user can't lock everyone else out.
const userKey = (req) => `user:${req.user.id}`;

// General limiter — all authenticated routes
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  message: { error: "Too many requests, please try again later." },
});

// Stricter limiter for AI / heavy routes
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  message: { error: "AI rate limit reached, please wait before trying again." },
});

// Body parsers run after auth, so unauthenticated requests never get their bodies parsed.
// JSON bodies are capped at 1 MB, except the meal photo route which carries a base64 image.
const jsonBody = express.json({ limit: "1mb" });
const imageJsonBody = express.json({ limit: "8mb" });

// Write requests must carry a JSON object (or multipart for uploads). A missing or non-JSON body
// becomes {}, so routes validate fields instead of crashing on `undefined`.
function requireObjectBody(req, res, next) {
  if (!["POST", "PUT", "PATCH"].includes(req.method) || req.is("multipart/form-data")) return next();
  if (req.body === undefined || req.body === null) {
    req.body = {};
    return next();
  }
  if (typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ error: "Request body must be a JSON object." });
  }
  next();
}

// Routes
import uploadRoutes from "./routes/upload.js";
import analyzeRoutes from "./routes/analyze.js";
import assessmentRoutes from "./routes/assessments.js";
import profileRoutes from "./routes/profile.js";
import chatRoutes from "./routes/chat.js";
import wellnessRoutes from "./routes/wellness.js";
import cycleRoutes from "./routes/cycle.js";
import symptomRoutes from "./routes/symptoms.js";
import waterRoutes from "./routes/water.js";
import moodRoutes from "./routes/mood.js";
import communityRoutes from "./routes/community.js";
import reviewRoutes from "./routes/reviews.js";
import notificationRoutes from "./routes/notifications.js";
import aiTipsRoutes from "./routes/ai-tips.js";
import searchRoutes from "./routes/search.js";
import settingsRoutes from "./routes/settings.js";
import exerciseVideoRoutes from "./routes/exercise-video.js";
import supplementsRoutes from "./routes/supplements.js";
import foodScoreRoutes from "./routes/food-score.js";

// Health check (public)
app.get("/health", (req, res) => res.status(200).json({ status: "ok" }));

// All API routes require auth + general rate limit
app.use("/api", authFailureLimiter, requireAuth, generalLimiter);
app.use("/api/food-score", imageJsonBody);
app.use("/api", jsonBody, requireObjectBody);

// AI-heavy routes get stricter limit on top
app.use("/api/upload",        aiLimiter, uploadRoutes);
app.use("/api/analyze",       aiLimiter, analyzeRoutes);
app.use("/api/wellness",      aiLimiter, wellnessRoutes);
app.use("/api/chat",          aiLimiter, chatRoutes);
app.use("/api/ai",            aiLimiter, aiTipsRoutes);
app.use("/api/food-score",    aiLimiter, foodScoreRoutes);

// Standard routes
app.use("/api/assessments",   assessmentRoutes);
app.use("/api/profile",       profileRoutes);
app.use("/api/cycle",         cycleRoutes);
app.use("/api/symptoms",      symptomRoutes);
app.use("/api/water",         waterRoutes);
app.use("/api/mood",          moodRoutes);
app.use("/api/community",     communityRoutes);
app.use("/api/reviews",       reviewRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/search",        searchRoutes);
app.use("/api/settings",      settingsRoutes);
app.use("/api/exercise-video",exerciseVideoRoutes);
app.use("/api/supplements",   supplementsRoutes);

// Unknown API routes → JSON 404
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// Final error handler: always JSON, never leaks internal error messages
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "File too large. The maximum size is 10 MB." });
    }
    if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({ error: "Upload exactly one file in the 'file' field." });
    }
    return res.status(400).json({ error: "Invalid upload." });
  }
  if (err.code === "UNSUPPORTED_FILE_TYPE") {
    return res.status(400).json({ error: "Unsupported file type. Upload a PDF, JPEG, PNG or WebP file." });
  }
  if (err.code === "CORS_NOT_ALLOWED") {
    return res.status(403).json({ error: "Origin not allowed." });
  }
  // body-parser errors (malformed JSON, body too large)
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Malformed JSON body." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body too large." });
  }

  console.error("[Unhandled error]", err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

// Express 5 passes listen errors (e.g. EADDRINUSE) to this callback instead of throwing
const server = app.listen(port, (err) => {
  if (err) {
    console.error(`[Server] Could not listen on port ${port}: ${err.code || err.message}`);
    process.exit(1);
  }
  console.log(`Server running on port ${port}`);
});
server.requestTimeout = 5 * 60 * 1000; // uploads + AI analysis can take a while, but not forever
