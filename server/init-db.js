// ============================================================
// init-db.js — Create the SQLite schema + seed first admin user
// Run once with: npm run init-db
// ============================================================
require("dotenv").config();
const Database = require("better-sqlite3");
const bcrypt   = require("bcryptjs");
const path     = require("path");
const fs       = require("fs");
const readline = require("readline");

const DATA_DIR = path.join(__dirname, "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, "hydratrack.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT    NOT NULL UNIQUE,
    email         TEXT    NOT NULL UNIQUE,
    password_hash TEXT    NOT NULL,
    session_ver   INTEGER NOT NULL DEFAULT 1,   -- bumped on reset → invalidates old sessions
    created_at    INTEGER NOT NULL,
    updated_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    token_hash  TEXT    NOT NULL UNIQUE,  -- SHA-256 of the raw token; raw token NEVER stored
    expires_at  INTEGER NOT NULL,
    used_at     INTEGER,                  -- single-use: set when consumed
    created_at  INTEGER NOT NULL,
    created_ip  TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_tokens_hash   ON password_reset_tokens(token_hash);
  CREATE INDEX IF NOT EXISTS idx_tokens_user   ON password_reset_tokens(user_id);
  CREATE INDEX IF NOT EXISTS idx_users_email   ON users(email);
`);

console.log("✓ Schema created.");

// Seed an admin user interactively if none exists
const existing = db.prepare("SELECT COUNT(*) AS c FROM users").get();
if (existing.c > 0) {
  console.log(`✓ Already have ${existing.c} user(s). Done.`);
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = q => new Promise(r => rl.question(q, r));

(async () => {
  console.log("\n── No users yet. Let's create the first admin. ──\n");
  const username = (await ask("Username: ")).trim();
  const email    = (await ask("Email:    ")).trim().toLowerCase();
  const password = (await ask("Password (min 12 chars, will be hashed): ")).trim();

  if (!username || !email || password.length < 12) {
    console.error("\nUsername, email required; password ≥ 12 chars.");
    process.exit(1);
  }

  const cost = parseInt(process.env.BCRYPT_COST || "12", 10);
  const hash = await bcrypt.hash(password, cost);
  const now  = Date.now();

  db.prepare(`INSERT INTO users (username, email, password_hash, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?)`)
    .run(username, email, hash, now, now);

  console.log(`\n✓ Admin '${username}' created. You can now start the server: npm start`);
  rl.close();
})();
