// ============================================================
// index.js — HydraTrack Auth + Password Reset API
//
// Security model (aligned with OWASP Forgot Password Cheat Sheet):
//   • Tokens: 256 bits of entropy from crypto.randomBytes
//   • Tokens NEVER stored raw — only SHA-256 hash in DB
//   • 15-minute TTL, single-use, auto-invalidated on use
//   • Email enumeration protection: identical response + min-time floor
//   • Rate limiting: per-IP and per-email
//   • bcrypt for password hashing
//   • Helmet for HTTP security headers, CORS locked to frontend
//   • All sessions invalidated on password change (session_ver bump)
//   • Strong password policy enforced server-side
//   • Brevo link tracking disabled on reset emails
// ============================================================
require("dotenv").config();
const express     = require("express");
const cors        = require("cors");
const helmet      = require("helmet");
const rateLimit   = require("express-rate-limit");
const bcrypt      = require("bcryptjs");
const crypto      = require("crypto");
const path        = require("path");
const fs          = require("fs");
const Database    = require("better-sqlite3");
const validator   = require("validator");

const { sendPasswordResetEmail } = require("./brevo");

// ── Config ──────────────────────────────────────────────────
const PORT             = parseInt(process.env.PORT || "3001", 10);
const FRONTEND_URL     = process.env.FRONTEND_URL || "http://localhost:5500";
const TTL_MIN          = parseInt(process.env.RESET_TOKEN_TTL_MINUTES || "15", 10);
const BCRYPT_COST      = parseInt(process.env.BCRYPT_COST || "12", 10);
const CONST_TIME_FLOOR = parseInt(process.env.CONSTANT_TIME_FLOOR_MS || "900", 10);

if (!process.env.BREVO_API_KEY || process.env.BREVO_API_KEY === "xkeysib-REPLACE_ME") {
  console.warn("⚠  BREVO_API_KEY not set in .env — reset emails will fail to send.");
}
if (!process.env.BREVO_SENDER_EMAIL) {
  console.warn("⚠  BREVO_SENDER_EMAIL not set in .env.");
}

// ── DB ──────────────────────────────────────────────────────
const DATA_DIR = path.join(__dirname, "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, "hydratrack.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// Verify schema exists (init-db.js must have been run)
const schemaCheck = db.prepare(
  "SELECT name FROM sqlite_master WHERE type='table' AND name='users'"
).get();
if (!schemaCheck) {
  console.error("✗ Database not initialised. Run: npm run init-db");
  process.exit(1);
}

// ── App ─────────────────────────────────────────────────────
const app = express();

// Trust first proxy so req.ip is real client IP behind nginx/cloudflare
app.set("trust proxy", 1);

app.use(helmet({
  contentSecurityPolicy: false,  // CSP belongs on the frontend host
  crossOriginResourcePolicy: { policy: "cross-origin" },
}));

app.use(cors({
  origin: FRONTEND_URL,
  credentials: true,
  methods: ["GET", "POST"],
}));

app.use(express.json({ limit: "8kb" }));

// ── Rate limiters ───────────────────────────────────────────
// Per-IP: max 5 forgot-password requests / 15 minutes
const forgotLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: true, message: "If an account exists for that email, instructions have been sent." },
});

// Per-IP: max 10 login attempts / 15 min
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "Too many login attempts. Try again later." },
});

// Per-IP: max 5 password-reset confirmations / 15 min
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "Too many reset attempts. Try again later." },
});

// Per-email throttle: at most 1 active reset request per 60s, max 3 per hour
// Stored in-memory; fine for single-instance. Use Redis for multi-instance.
const emailThrottle = new Map();   // email → [timestamps]
function checkEmailThrottle(email) {
  const now = Date.now();
  const list = (emailThrottle.get(email) || []).filter(t => now - t < 60 * 60 * 1000);
  // Burst: < 60s since last
  if (list.length && now - list[list.length - 1] < 60 * 1000) return false;
  // Hourly cap
  if (list.length >= 3) return false;
  list.push(now);
  emailThrottle.set(email, list);
  return true;
}

// ── Helpers ─────────────────────────────────────────────────
function sha256Hex(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

function generateResetToken() {
  // 32 bytes = 256 bits of entropy, URL-safe base64 → ~43 chars
  return crypto.randomBytes(32).toString("base64url");
}

// Enforce a minimum response time to defeat timing-based enumeration.
// Resolves once both the actual work AND the floor delay have completed.
async function withConstantTime(promise, floorMs) {
  const floor = new Promise(r => setTimeout(r, floorMs));
  const [result] = await Promise.all([promise, floor]);
  return result;
}

// Server-side password policy. Mirrors what the frontend should hint to users.
function validatePassword(pw) {
  if (typeof pw !== "string")                return "Password is required.";
  if (pw.length < 12)                        return "Password must be at least 12 characters.";
  if (pw.length > 200)                       return "Password is too long.";
  if (!/[A-Z]/.test(pw))                     return "Password must contain an uppercase letter.";
  if (!/[a-z]/.test(pw))                     return "Password must contain a lowercase letter.";
  if (!/[0-9]/.test(pw))                     return "Password must contain a number.";
  if (!/[^A-Za-z0-9]/.test(pw))              return "Password must contain a symbol.";
  // Cheap common-password screen — extend with a real list (e.g. haveibeenpwned)
  const banned = ["password","admin","welcome","letmein","qwerty","12345678","hydratrack"];
  const low = pw.toLowerCase();
  if (banned.some(b => low.includes(b)))     return "Password is too common or predictable.";
  return null;
}

// ── Prepared statements ─────────────────────────────────────
const stmts = {
  findUserByEmail:    db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)"),
  findUserByUsername: db.prepare("SELECT * FROM users WHERE lower(username) = lower(?)"),
  insertToken:        db.prepare(`INSERT INTO password_reset_tokens
                                  (user_id, token_hash, expires_at, created_at, created_ip)
                                  VALUES (?, ?, ?, ?, ?)`),
  findTokenByHash:    db.prepare(`SELECT t.*, u.email AS user_email, u.username AS user_username
                                  FROM password_reset_tokens t
                                  JOIN users u ON u.id = t.user_id
                                  WHERE t.token_hash = ?`),
  markTokenUsed:      db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?"),
  deleteUserTokens:   db.prepare("DELETE FROM password_reset_tokens WHERE user_id = ?"),
  updatePassword:     db.prepare(`UPDATE users SET password_hash = ?, session_ver = session_ver + 1,
                                  updated_at = ? WHERE id = ?`),
  purgeExpiredTokens: db.prepare("DELETE FROM password_reset_tokens WHERE expires_at < ?"),
};

// Periodic cleanup of expired tokens
setInterval(() => {
  const removed = stmts.purgeExpiredTokens.run(Date.now()).changes;
  if (removed > 0) console.log(`Purged ${removed} expired token(s).`);
}, 10 * 60 * 1000);

// ──────────────────────────────────────────────────────────────
// ROUTES
// ──────────────────────────────────────────────────────────────

app.get("/api/health", (req, res) => {
  res.json({ ok: true, version: "1.0.0" });
});

// ── LOGIN ───────────────────────────────────────────────────
app.post("/api/login", loginLimiter, async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ ok: false, error: "Username and password required." });
  }
  try {
    const user = stmts.findUserByUsername.get(String(username).trim());
    // Always run bcrypt.compare to keep response time uniform whether
    // user exists or not — defeats username enumeration.
    const dummy = "$2a$12$0000000000000000000000000000000000000000000000000000W";
    const ok = await bcrypt.compare(String(password), user ? user.password_hash : dummy);
    if (!user || !ok) {
      return res.status(401).json({ ok: false, error: "Invalid credentials." });
    }
    res.json({
      ok: true,
      user: { id: user.id, username: user.username, email: user.email }
    });
  } catch (err) {
    console.error("login error:", err);
    res.status(500).json({ ok: false, error: "Server error." });
  }
});

// ── FORGOT PASSWORD (request reset) ─────────────────────────
//
// SECURITY: This endpoint ALWAYS returns the same generic success message
// after CONST_TIME_FLOOR ms, regardless of whether the email exists.
// Never reveal whether an email is registered.
app.post("/api/forgot-password", forgotLimiter, async (req, res) => {
  const genericResponse = {
    ok: true,
    message: "If an account exists for that email, password reset instructions have been sent."
  };

  const work = (async () => {
    const email = String((req.body && req.body.email) || "").trim().toLowerCase();
    if (!email || !validator.isEmail(email)) return;  // silently no-op

    if (!checkEmailThrottle(email)) return;            // silently no-op on throttle

    const user = stmts.findUserByEmail.get(email);
    if (!user) return;                                  // silently no-op on unknown email

    // Generate the raw token (returned to the user via email),
    // then hash it for storage. Raw token never touches the DB.
    const rawToken  = generateResetToken();
    const tokenHash = sha256Hex(rawToken);
    const now       = Date.now();
    const expires   = now + TTL_MIN * 60 * 1000;

    // Invalidate any older outstanding tokens for this user
    stmts.deleteUserTokens.run(user.id);
    stmts.insertToken.run(user.id, tokenHash, expires, now, req.ip || "");

    const resetUrl = `${FRONTEND_URL}/reset.html?token=${encodeURIComponent(rawToken)}`;

    try {
      await sendPasswordResetEmail({
        to: user.email,
        username: user.username,
        resetUrl,
        ttlMinutes: TTL_MIN,
        ip: req.ip,
      });
    } catch (err) {
      // Log internally — but DO NOT leak the failure to the client
      console.error("Brevo send failed:", err && err.message ? err.message : err);
    }
  })();

  // Always wait for the floor regardless of branch taken above
  await withConstantTime(work, CONST_TIME_FLOOR);
  res.json(genericResponse);
});

// ── VALIDATE RESET TOKEN (so the UI can show a friendly state) ─
app.get("/api/reset-password/validate", (req, res) => {
  const raw = String(req.query.token || "");
  if (!raw) return res.json({ ok: false });
  const row = stmts.findTokenByHash.get(sha256Hex(raw));
  if (!row || row.used_at || row.expires_at < Date.now()) {
    return res.json({ ok: false });
  }
  // Don't echo back the username — minimise info leakage on a public endpoint.
  res.json({ ok: true });
});

// ── CONFIRM RESET (set new password) ────────────────────────
app.post("/api/reset-password", resetLimiter, async (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword) {
    return res.status(400).json({ ok: false, error: "Missing token or password." });
  }

  const policyErr = validatePassword(newPassword);
  if (policyErr) {
    return res.status(400).json({ ok: false, error: policyErr });
  }

  try {
    const tokenHash = sha256Hex(String(token));
    const row = stmts.findTokenByHash.get(tokenHash);

    if (!row)                            return res.status(400).json({ ok: false, error: "Invalid or expired reset link." });
    if (row.used_at)                     return res.status(400).json({ ok: false, error: "This reset link has already been used." });
    if (row.expires_at < Date.now())     return res.status(400).json({ ok: false, error: "This reset link has expired." });

    const hash = await bcrypt.hash(String(newPassword), BCRYPT_COST);
    const now  = Date.now();

    // Atomic: update password (bumps session_ver to invalidate sessions),
    // mark this token used, and remove ALL other outstanding tokens.
    const txn = db.transaction(() => {
      stmts.updatePassword.run(hash, now, row.user_id);
      stmts.markTokenUsed.run(now, row.id);
      stmts.deleteUserTokens.run(row.user_id);
    });
    txn();

    res.json({ ok: true, message: "Password updated. You can now sign in with your new password." });
  } catch (err) {
    console.error("reset error:", err);
    res.status(500).json({ ok: false, error: "Server error." });
  }
});

// ── 404 ─────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ ok: false, error: "Not found." }));

// ── Start ───────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log("──────────────────────────────────────────────────────");
  console.log(` HydraTrack API listening on http://localhost:${PORT}`);
  console.log(` Frontend origin (CORS): ${FRONTEND_URL}`);
  console.log(` Reset token TTL: ${TTL_MIN} min   bcrypt cost: ${BCRYPT_COST}`);
  console.log("──────────────────────────────────────────────────────");
});
