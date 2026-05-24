# HydraTrack — Secure Auth & Password Reset Setup

This server adds a hardened, OWASP-aligned login + forgot-password flow to
HydraTrack, using **Brevo** for transactional email delivery.

## What you get

| Feature | Status |
|---|---|
| Real database-backed user accounts (SQLite) | ✓ |
| Bcrypt password hashing (cost 12) | ✓ |
| 256-bit cryptographically random reset tokens | ✓ |
| Tokens **hashed** with SHA-256 before storage | ✓ |
| 15-minute single-use tokens | ✓ |
| All previous reset tokens invalidated on use | ✓ |
| All sessions invalidated on password change | ✓ |
| Anti-enumeration: identical responses + uniform timing | ✓ |
| Rate limiting (per IP and per email) | ✓ |
| Email link tracking disabled on reset emails (Brevo) | ✓ |
| Strong password policy (12+ chars, complexity) | ✓ |
| HTTPS-ready (Helmet, CORS locked to frontend origin) | ✓ |

---

## SETUP — Step-by-Step

### 1. Create a free Brevo account

1. Go to **https://www.brevo.com** and sign up (300 free emails/day).
2. After signup, verify your email and complete onboarding.

### 2. Verify a sender email/domain in Brevo

Brevo will refuse to send from an unverified sender.

1. In Brevo, go to **Senders, Domains & Dedicated IPs → Senders**.
2. Click **Add a sender**.
3. Use an email you own, e.g. `no-reply@yourdomain.com` or your personal Gmail
   for testing. Brevo will email you a verification link — click it.
4. **For production**: also authenticate your full domain (SPF, DKIM, DMARC)
   under **Domains** for best deliverability.

### 3. Generate a Brevo API key

1. In Brevo, go to **SMTP & API → API Keys** (or visit
   `https://app.brevo.com/settings/keys/api`).
2. Click **Generate a new API key**.
3. Name it `hydratrack-prod`.
4. **Copy the key now** — it starts with `xkeysib-...`. You won't see it again.

### 4. Install Node.js

You need **Node.js 18 or newer**. Check with:
```bash
node --version
```
If not installed, download from **https://nodejs.org**.

### 5. Install the server dependencies

```bash
cd server
npm install
```

This pulls in: express, helmet, cors, express-rate-limit, bcryptjs,
better-sqlite3, dotenv, validator, and @getbrevo/brevo.

### 6. Configure your environment

```bash
cp .env.example .env
```

Open `.env` in a text editor and fill in:

```env
PORT=3001
NODE_ENV=development
FRONTEND_URL=http://localhost:5500          # ← wherever you host index.html
BREVO_API_KEY=xkeysib-...                   # ← from step 3
BREVO_SENDER_EMAIL=no-reply@yourdomain.com  # ← verified sender from step 2
BREVO_SENDER_NAME=HydraTrack Security
RESET_TOKEN_TTL_MINUTES=15
BCRYPT_COST=12
CONSTANT_TIME_FLOOR_MS=900
```

> ⚠ **Never commit `.env` to git.** A `.gitignore` is included.

### 7. Initialise the database & create your first user

```bash
npm run init-db
```

You'll be prompted interactively:
```
Username:  myadmin
Email:     me@example.com
Password (min 12 chars, will be hashed): MyStrongPass!2026
```

This creates `data/hydratrack.db` (a SQLite file) and hashes your password
with bcrypt before storing. Repeat to add more users (each run inserts only
if no users exist — see "Adding more users" below).

### 8. Start the API server

```bash
npm start
```

You should see:
```
──────────────────────────────────────────────────────
 HydraTrack API listening on http://localhost:3001
 Frontend origin (CORS): http://localhost:5500
 Reset token TTL: 15 min   bcrypt cost: 12
──────────────────────────────────────────────────────
```

### 9. Serve the frontend

In a **separate terminal**, from the project root (the folder with
`index.html`):

```bash
# Option A — VS Code Live Server extension (right-click index.html → Open with Live Server)

# Option B — Python (if installed)
python -m http.server 5500

# Option C — npx (Node)
npx serve -p 5500
```

Visit **http://localhost:5500**. Make sure this URL matches `FRONTEND_URL`
in your `.env`. If you serve on a different port, update `.env` and restart
the server.

### 10. Test the full flow

1. On the login page, click **"Forgot password?"**.
2. Enter the email you registered with.
3. Check your inbox (and spam folder) for the reset email.
4. Click the reset button → land on `reset.html`.
5. Set a new password meeting all 5 requirements.
6. Sign in with the new password.

---

## Production deployment notes

- **HTTPS is mandatory.** Reset links over HTTP can be intercepted. Use
  Let's Encrypt + nginx/caddy, or deploy behind Cloudflare.
- **Update `FRONTEND_URL`** in `.env` to your real domain (e.g.
  `https://hydratrack.yourdomain.com`).
- **Domain authentication in Brevo** (SPF/DKIM/DMARC) gives much better
  deliverability than a personal sender email.
- **Move the email throttle map to Redis** if you run multiple server
  instances (see the comment in `index.js` near `emailThrottle`).
- **Backups**: the entire user database is in `server/data/hydratrack.db`.
  Back it up regularly.
- **Set `NODE_ENV=production`** in `.env`.

---

## Security FAQ

**Q: Why doesn't the API tell me whether my email exists?**
A: To prevent attackers from harvesting which addresses are registered
("user enumeration"). The endpoint always returns the same message after
the same delay, regardless of whether the email is in the database.

**Q: What happens if someone steals my reset email?**
A: They'd have 15 minutes to use a single-use token. After consumption
or expiry, the token is dead. You can shorten the window further by
lowering `RESET_TOKEN_TTL_MINUTES`.

**Q: What if my database leaks?**
A: Passwords are bcrypt-hashed (cost 12). Reset tokens are stored as
SHA-256 hashes — even a full DB dump doesn't reveal active reset URLs.

**Q: Can someone spam reset emails to a victim?**
A: No — per-email throttling: max 1 per minute, max 3 per hour. Plus
per-IP rate limiting (5 requests / 15 min).

**Q: Why is link tracking disabled on the reset emails?**
A: With tracking enabled, Brevo rewrites the URL through its own server
so it can record clicks. That means your reset URL (and embedded token)
sit in Brevo's logs. We disable it for password-reset emails specifically.

---

## Adding more users (later)

The interactive `init-db` only seeds the first user. To add more, either:

1. Run a SQL insert directly:
   ```bash
   cd server
   node -e "
     const bcrypt = require('bcryptjs');
     const Database = require('better-sqlite3');
     const db = new Database('data/hydratrack.db');
     const hash = bcrypt.hashSync('NewUserPass!2026', 12);
     const now = Date.now();
     db.prepare('INSERT INTO users (username,email,password_hash,created_at,updated_at) VALUES (?,?,?,?,?)')
       .run('newuser','new@example.com', hash, now, now);
     console.log('done');
   "
   ```
2. Or build a small admin UI (out of scope here).

---

## Troubleshooting

**Reset email never arrives**
- Check the server console — Brevo errors get logged there.
- Verify `BREVO_API_KEY` is correct and the key hasn't been revoked.
- Verify `BREVO_SENDER_EMAIL` matches a **verified** sender in Brevo.
- Check your spam folder.
- Brevo dashboard → **Logs** shows every transactional send attempt.

**"Cannot reach the server" on the frontend**
- Is the API running? (`npm start` in `server/`)
- Does `FRONTEND_URL` in `.env` match where you're serving the frontend?
- Browser console (F12) will show the exact CORS or fetch error.

**Reset link says "Invalid or Expired"**
- Tokens last 15 min by default. Request a new one.
- Each token is single-use — clicking it once invalidates it.
- A new reset request also invalidates any older token for that user.

**Login still works with `admin`/`admin123`**
- That's the dev-only fallback when the backend is unreachable. Once your
  server is running, this fallback is bypassed. To remove it entirely,
  delete the `catch (e) { ... }` block in `attemptLogin()` (app.js).
