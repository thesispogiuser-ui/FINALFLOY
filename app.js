// ============================================================
// API CONFIG — point this at your HydraTrack backend
// ============================================================
const HYDRATRACK_API = window.HYDRATRACK_API || "http://localhost:3001";

// ============================================================
// LOGIN
// ============================================================
let ADMIN_USER = localStorage.getItem("htrack_user") || "admin";
let ADMIN_PASS = localStorage.getItem("htrack_pass") || "admin123";

async function attemptLogin() {
  const user = document.getElementById("usernameInput").value.trim();
  const pass = document.getElementById("passwordInput").value;
  const errEl = document.getElementById("loginError");
  const btn   = document.querySelector(".login-btn");

  if (!user || !pass) {
    errEl.innerText = "Please enter both username and password.";
    errEl.classList.add("visible");
    return;
  }

  // Disable button while waiting on API
  if (btn) btn.disabled = true;

  // Try secure backend first; fall back to local-only if the server is offline
  let authed = false;
  let serverReachable = true;
  try {
    const r = await fetch(`${HYDRATRACK_API}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: user, password: pass }),
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok && data.ok) {
      authed = true;
      ADMIN_USER = data.user.username;
      localStorage.setItem("htrack_user", ADMIN_USER);
    }
  } catch (e) {
    serverReachable = false;
    // Dev-mode fallback: allow the legacy local admin/admin123 only when the
    // backend isn't reachable. Remove this block in production.
    if (user === ADMIN_USER && pass === ADMIN_PASS) authed = true;
  }

  if (btn) btn.disabled = false;

  if (authed) {
    errEl.classList.remove("visible");
    try {
      const av = document.getElementById("user-avatar");
      if (av) av.innerText = ADMIN_USER.charAt(0).toUpperCase();
      const un = document.getElementById("user-name");
      if (un) un.innerText = ADMIN_USER;
    } catch(_) {}
    const overlay = document.getElementById("loginOverlay");
    overlay.style.transition = "opacity 0.45s ease";
    overlay.style.opacity = "0";
    setTimeout(() => {
      overlay.style.display = "none";
      const app = document.getElementById("appShell");
      app.style.display = "flex";
      app.style.opacity = "0";
      app.style.transition = "opacity 0.35s ease";
      setTimeout(() => { app.style.opacity = "1"; }, 20);
      initCharts();
    }, 430);
  } else {
    errEl.innerText = serverReachable
      ? "Invalid username or password."
      : "Cannot reach server — using local credentials. Check your backend.";
    errEl.classList.add("visible");
    const card = document.querySelector(".login-card");
    card.style.transition = "none";
    card.style.transform = "translateX(-8px)";
    setTimeout(() => {
      card.style.transition = "transform 0.35s cubic-bezier(0.36,0.07,0.19,0.97)";
      card.style.transform = "translateX(0)";
    }, 10);
    document.getElementById("passwordInput").value = "";
    document.getElementById("passwordInput").focus();
  }
}

function togglePassword() {
  const input = document.getElementById("passwordInput");
  input.type = input.type === "password" ? "text" : "password";
}

// ── FORGOT PASSWORD ─────────────────────────────────────────
function openForgotPassword(e) {
  if (e) e.preventDefault();
  document.getElementById("forgotOverlay").style.display = "flex";
  document.getElementById("forgotEmail").value = "";
  const msg = document.getElementById("forgotMessage");
  msg.style.display = "none";
  msg.className = "forgot-feedback";
  setTimeout(() => { try { document.getElementById("forgotEmail").focus(); } catch(_){} }, 50);
}

function closeForgotPassword() {
  document.getElementById("forgotOverlay").style.display = "none";
}

async function submitForgotPassword() {
  const email = document.getElementById("forgotEmail").value.trim();
  const msg   = document.getElementById("forgotMessage");
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!email) {
    msg.className = "forgot-feedback forgot-error";
    msg.innerText = "Please enter your email address.";
    msg.style.display = "block";
    return;
  }
  if (!emailRegex.test(email)) {
    msg.className = "forgot-feedback forgot-error";
    msg.innerText = "Please enter a valid email address.";
    msg.style.display = "block";
    return;
  }

  // Show a "sending" state so the user gets feedback during the floor delay
  msg.className = "forgot-feedback";
  msg.innerText = "Sending reset instructions...";
  msg.style.display = "block";

  try {
    const r = await fetch(`${HYDRATRACK_API}/api/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await r.json().catch(() => ({}));
    // Backend ALWAYS returns the same generic message (anti-enumeration).
    // Trust whatever it sends back.
    msg.className = "forgot-feedback forgot-success";
    msg.innerText = (data && data.message) ||
      "If an account exists for that email, password reset instructions have been sent.";
    msg.style.display = "block";
    setTimeout(() => { closeForgotPassword(); }, 3200);
  } catch (err) {
    msg.className = "forgot-feedback forgot-error";
    msg.innerText = "Cannot reach the server. Please try again later or contact your administrator.";
    msg.style.display = "block";
  }
}

function logout() {
  disconnectSerial();
  document.getElementById("appShell").style.display = "none";
  const overlay = document.getElementById("loginOverlay");
  overlay.style.opacity = "0";
  overlay.style.display = "flex";
  setTimeout(() => {
    overlay.style.transition = "opacity 0.35s ease";
    overlay.style.opacity = "1";
  }, 10);
  document.getElementById("usernameInput").value = "";
  document.getElementById("passwordInput").value = "";
  document.getElementById("loginError").classList.remove("visible");
  chartsInitialized = false;
}

// ============================================================
// ANIMATED WATER BACKGROUND
// ============================================================
(function initWaterCanvas() {
  const canvas = document.getElementById("waterCanvas");
  const ctx = canvas.getContext("2d");
  let W, H, waves;

  function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }

  function makeWaves() {
    waves = [
      { y:0.72, amp:28, freq:0.012, speed:0.018, color:"rgba(0,150,255,0.07)", phase:0 },
      { y:0.78, amp:22, freq:0.016, speed:0.024, color:"rgba(0,100,200,0.06)", phase:1.5 },
      { y:0.83, amp:18, freq:0.020, speed:0.030, color:"rgba(0,60,160,0.07)",  phase:3.0 },
      { y:0.88, amp:14, freq:0.026, speed:0.038, color:"rgba(0,195,255,0.04)", phase:4.5 },
    ];
  }

  const particles = Array.from({ length: 28 }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    r: Math.random() * 2.5 + 0.8,
    vy: 0.3 + Math.random() * 0.5,
    alpha: Math.random() * 0.35 + 0.08
  }));

  function drawFrame() {
    ctx.clearRect(0, 0, W, H);
    const isDark = document.documentElement.getAttribute("data-theme") !== "light";
    waves.forEach(w => {
      w.phase += w.speed;
      const baseY = H * w.y;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 3) {
        const y = baseY + Math.sin(x * w.freq + w.phase) * w.amp
                        + Math.sin(x * w.freq * 0.5 + w.phase * 0.7) * (w.amp * 0.4);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H); ctx.closePath();
      let c = w.color;
      if (!isDark) c = c.replace(/[\d.]+\)$/, "0.10)");
      ctx.fillStyle = c; ctx.fill();
    });
    particles.forEach(p => {
      p.y -= p.vy; p.x += Math.sin(p.y * 0.02) * 0.4; p.alpha -= 0.002;
      if (p.y < H * 0.1 || p.alpha <= 0) {
        p.y = H * (0.7 + Math.random() * 0.25);
        p.x = Math.random() * W;
        p.alpha = 0.25 + Math.random() * 0.28;
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? `rgba(0,195,255,${p.alpha})` : `rgba(0,90,200,${p.alpha * 0.45})`;
      ctx.fill();
    });
    requestAnimationFrame(drawFrame);
  }

  resize(); makeWaves();
  window.addEventListener("resize", () => { resize(); makeWaves(); });
  drawFrame();
})();

// ============================================================
// THEME
// ============================================================
let isDark = true;

function toggleTheme() {
  isDark = !isDark;
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  document.getElementById("iconMoon").style.display = isDark ? "block" : "none";
  document.getElementById("iconSun").style.display  = isDark ? "none"  : "block";
  document.getElementById("themeBtn").title = isDark ? "Switch to Light Mode" : "Switch to Dark Mode";
  if (chartsInitialized) { updateGaugeDisplay(currentTDS); updateTempDisplay(currentTemp); }
}

// ============================================================
// SOUND — Web Audio API (professional, no mp3 dependency)
// ============================================================
let soundEnabled = true;
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch(e) { return null; }
  }
  if (audioCtx.state === "suspended") audioCtx.resume().catch(()=>{});
  return audioCtx;
}

// Professional two-tone alert (think medical/industrial monitor beep)
function playAlertSound(type) {
  if (!soundEnabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;

  const isCritical = type === "critical";
  const masterGain = ctx.createGain();
  masterGain.gain.value = isCritical ? 0.32 : 0.18;
  masterGain.connect(ctx.destination);

  // Two-tone pattern — high beep then low beep
  const tones = isCritical
    ? [{ f: 880, t: 0.00, d: 0.14 }, { f: 660, t: 0.18, d: 0.14 }, { f: 880, t: 0.36, d: 0.14 }]
    : [{ f: 760, t: 0.00, d: 0.12 }, { f: 560, t: 0.16, d: 0.16 }];

  tones.forEach(tone => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = tone.f;
    // ADSR-ish envelope so it sounds polished, not a harsh click
    const start = ctx.currentTime + tone.t;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(1.0, start + 0.015);
    env.gain.setValueAtTime(1.0, start + tone.d - 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, start + tone.d);
    osc.connect(env);
    env.connect(masterGain);
    osc.start(start);
    osc.stop(start + tone.d + 0.02);
  });
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  // Initialize audio ctx on user gesture so browsers allow playback later
  if (soundEnabled) getAudioCtx();
  document.getElementById("soundIconOn").style.display  = soundEnabled ? "block" : "none";
  document.getElementById("soundIconOff").style.display = soundEnabled ? "none"  : "block";
  const btn = document.getElementById("soundBtn");
  btn.classList.toggle("muted", !soundEnabled);
  btn.title = soundEnabled ? "Sound Alerts: ON" : "Sound Alerts: OFF";
}

// ============================================================
// ALERT NOTIF TOGGLE
// ============================================================
let alertNotifEnabled = true;

function toggleAlertNotif() {
  alertNotifEnabled = !alertNotifEnabled;
  const btn    = document.getElementById("alertNotifBtn");
  const iconOn = document.getElementById("alertNotifIconOn");
  const iconOff= document.getElementById("alertNotifIconOff");
  iconOn.style.display  = alertNotifEnabled ? "block" : "none";
  iconOff.style.display = alertNotifEnabled ? "none"  : "block";
  btn.classList.toggle("active",  alertNotifEnabled);
  btn.classList.toggle("muted",  !alertNotifEnabled);
  btn.title = alertNotifEnabled ? "Alert Notifications: ON" : "Alert Notifications: OFF";
  if (!alertNotifEnabled) {
    document.getElementById("alertBanner").style.display = "none";
    lastAlertType = null;
  }
}

// ============================================================
// ANALYSIS CARD TOGGLE
// ============================================================
let analysisExpanded = true;

function toggleAnalysis() {
  analysisExpanded = !analysisExpanded;
  const body  = document.getElementById("analysisBody");
  const btn   = document.getElementById("analysisExpandBtn");
  const label = document.getElementById("expandLabel");
  if (analysisExpanded) {
    body.classList.remove("collapsed");
    btn.classList.add("expanded");
    label.innerText = "Collapse";
  } else {
    body.classList.add("collapsed");
    btn.classList.remove("expanded");
    label.innerText = "Expand";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("analysisExpandBtn");
  if (btn) { btn.classList.add("expanded"); }
  const label = document.getElementById("expandLabel");
  if (label) label.innerText = "Collapse";
});

// ============================================================
// SNAPSHOT (TDS + TEMP only)
// ============================================================
function updateSnapshot(tds) {
  const snapTDS    = document.getElementById("snapTDS");
  const snapTemp   = document.getElementById("snapTemp");
  const snapTDSSt  = document.getElementById("snapTDSStatus");
  const snapTempSt = document.getElementById("snapTempStatus");
  const snapOv     = document.getElementById("snapOverall");
  const snapOvSub  = document.getElementById("snapOverallSub");
  if (!snapTDS) return;

  snapTDS.innerText = tds + " ppm";
  if (snapTemp) snapTemp.innerText = currentTemp.toFixed(1) + " °C";

  let tdsColor, tdsLabel;
  if      (tds >= 500) { tdsColor="#ff2222"; tdsLabel="Unsafe"; }
  else if (tds >= 400) { tdsColor="#ff6600"; tdsLabel="Very High"; }
  else if (tds >= 300) { tdsColor="#ffcc00"; tdsLabel="High"; }
  else if (tds >= 200) { tdsColor="#aa44cc"; tdsLabel="Marginal"; }
  else if (tds >= 100) { tdsColor="#3355cc"; tdsLabel="Hard Water"; }
  else if (tds >= 50)  { tdsColor="#0088cc"; tdsLabel="Good"; }
  else                 { tdsColor="#00ccee"; tdsLabel="Ideal"; }
  snapTDS.style.color   = tdsColor;
  snapTDSSt.innerText   = tdsLabel;
  snapTDSSt.style.color = tdsColor;

  let tempColor, tempLabel;
  if      (currentTemp < 10)  { tempColor="#00aaff"; tempLabel="Cold"; }
  else if (currentTemp < 20)  { tempColor="#00ccee"; tempLabel="Cool"; }
  else if (currentTemp <= 25) { tempColor="#00ffcc"; tempLabel="Ideal"; }
  else if (currentTemp <= 30) { tempColor="#ffcc00"; tempLabel="Warm"; }
  else if (currentTemp <= 35) { tempColor="#ff8800"; tempLabel="Hot"; }
  else                        { tempColor="#ff3333"; tempLabel="Very Hot"; }
  if (snapTemp)   snapTemp.style.color   = tempColor;
  if (snapTempSt) { snapTempSt.innerText = tempLabel; snapTempSt.style.color = tempColor; }

  const isCritical = tds >= 400 || currentTemp > 35;
  const isWarning  = tds >= 200 || currentTemp > 30;
  if (isCritical) { snapOv.innerText="CRITICAL"; snapOv.style.color="#ff4444"; snapOvSub.innerText="Immediate action required"; }
  else if (isWarning) { snapOv.innerText="WARNING"; snapOv.style.color="#ffaa00"; snapOvSub.innerText="Monitor closely"; }
  else { snapOv.innerText="NORMAL"; snapOv.style.color="#33cc99"; snapOvSub.innerText="All parameters safe"; }
}

// ============================================================
// MOBILE SIDEBAR
// ============================================================
function toggleMobileSidebar() {
  const sidebar  = document.querySelector(".sidebar");
  const backdrop = document.getElementById("sidebarBackdrop");
  sidebar.classList.toggle("open");
  backdrop.classList.toggle("visible");
}

function closeMobileSidebar() {
  document.querySelector(".sidebar").classList.remove("open");
  document.getElementById("sidebarBackdrop").classList.remove("visible");
}

// ============================================================
// NAVIGATION + RIPPLE ANIMATION
// ============================================================
function showView(name) {
  const current = document.querySelector(".view.active");
  const next    = document.getElementById("view-" + name);
  if (current === next) return;

  if (current) {
    current.classList.add("view-exit");
    setTimeout(() => current.classList.remove("active", "view-exit"), 170);
  }

  setTimeout(() => {
    document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
    next.classList.add("active", "view-enter");
    setTimeout(() => next.classList.remove("view-enter"), 240);
    const navEl = document.getElementById("nav-" + name);
    if (navEl) navEl.classList.add("active");
    const titles = { charts:"Dashboard", recommendations:"Recommendations", settings:"Settings" };
    document.getElementById("pageTitle").innerText = titles[name] || name;
    closeMobileSidebar();
    if (name === "charts") {
      // Redraw all gauges (canvases need explicit re-size when becoming visible)
      setTimeout(() => {
        if (chartsInitialized) {
          updateGaugeDisplay(currentTDS);
          updateTempDisplay(currentTemp);
          if (typeof registeredSensors !== "undefined") {
            registeredSensors.forEach(s => updateCustomGauge(s.id));
          }
        }
      }, 50);
    }
    if (name === "settings") {
      document.getElementById("set-current-user").innerText = ADMIN_USER;
      ["set-new-username","set-new-password","set-confirm-password","set-current-password"]
        .forEach(id => document.getElementById(id).value = "");
      clearSettingsMessages();
      if (typeof renderSensors === "function") renderSensors();
    }
  }, current ? 150 : 0);
}

document.querySelectorAll(".nav-item").forEach(item => {
  item.addEventListener("click", function(e) {
    const r    = document.createElement("span");
    r.className = "nav-ripple";
    const rect = this.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    r.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX-rect.left-size/2}px;top:${e.clientY-rect.top-size/2}px;`;
    this.appendChild(r);
    setTimeout(() => r.remove(), 450);
  });
});

// ============================================================
// CLOCK — Live Philippines Time (Asia/Manila, UTC+8)
// ============================================================
function updateClock() {
  const dateEl = document.getElementById("phDate");
  const timeEl = document.getElementById("phTimeText");
  if (!dateEl || !timeEl) return;
  const now = new Date();
  const dateOpts = { timeZone: "Asia/Manila", weekday: "short", month: "short", day: "2-digit", year: "numeric" };
  const timeOpts = { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true };
  try {
    dateEl.innerText = new Intl.DateTimeFormat("en-PH", dateOpts).format(now);
    timeEl.innerText = new Intl.DateTimeFormat("en-PH", timeOpts).format(now);
  } catch(e) {
    // Fallback if Intl/timezone unsupported
    dateEl.innerText = now.toDateString();
    timeEl.innerText = now.toLocaleTimeString();
  }
}
updateClock();
setInterval(updateClock, 1000);

// ============================================================
// GAUGE DRAWING
// ============================================================
let currentTDS  = 0;
let currentTemp = 0;
let chartsInitialized = false;

const TDS_MAX  = 500;
const TEMP_MAX = 50;

function drawGauge(canvasId, value, maxVal, color, trackColor) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const wrap = canvas.parentElement;
  const W = (wrap.clientWidth > 0 ? wrap.clientWidth : canvas.offsetWidth > 0 ? canvas.offsetWidth : 280);
  const H = Math.min(wrap.clientHeight > 0 ? wrap.clientHeight : 200, 260);
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, W, H);

  const cx = W / 2;
  const cy = H - 24;
  const r  = Math.min(W * 0.44, H * 0.85);
  const startAngle = Math.PI;
  const endAngle   = 0;
  const valueAngle = startAngle + (value / maxVal) * Math.PI;
  const lw = Math.max(10, r * 0.13);

  ctx.beginPath();
  ctx.arc(cx, cy, r, startAngle, endAngle, false);
  ctx.strokeStyle = trackColor;
  ctx.lineWidth   = lw;
  ctx.lineCap     = "round";
  ctx.stroke();

  if (value > 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, valueAngle, false);
    ctx.strokeStyle = color;
    ctx.lineWidth   = lw;
    ctx.lineCap     = "round";
    ctx.stroke();
  }
}

function updateTempDisplay(temp) {
  const el    = document.getElementById("tempValue");
  const stEl  = document.getElementById("tempStatus");
  const dotEl = document.getElementById("tempDot");
  const p3    = document.getElementById("tempProgress");
  if (!el) return;

  el.innerText = temp.toFixed(1);

  let color, label;
  if      (temp < 10)  { color = "#00aaff"; label = "Cold"; }
  else if (temp < 20)  { color = "#00ccee"; label = "Cool"; }
  else if (temp <= 25) { color = "#00ffcc"; label = "Ideal"; }
  else if (temp <= 30) { color = "#ffcc00"; label = "Warm"; }
  else if (temp <= 35) { color = "#ff8800"; label = "Hot"; }
  else                 { color = "#ff3333"; label = "Very Hot"; }

  el.style.color = color;
  if (stEl)  { stEl.innerText = label; stEl.style.color = color; }
  if (dotEl)  dotEl.style.background = color;
  if (p3)     p3.style.width = "100%";

  const dark     = document.documentElement.getAttribute("data-theme") !== "light";
  const trackClr = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
  drawGauge("tempGauge", Math.min(temp, TEMP_MAX), TEMP_MAX, color, trackClr);
  updateSnapshot(currentTDS);
}

function updateGaugeDisplay(tds) {
  const dark     = document.documentElement.getAttribute("data-theme") !== "light";
  const trackClr = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";

  let tdsClr;
  if      (tds >= 500) tdsClr = "#ff2222";
  else if (tds >= 400) tdsClr = "#ff6600";
  else if (tds >= 300) tdsClr = "#ffcc00";
  else if (tds >= 200) tdsClr = "#aa44cc";
  else if (tds >= 100) tdsClr = "#3355cc";
  else if (tds >= 50)  tdsClr = "#0088cc";
  else                 tdsClr = "#00ccee";

  drawGauge("tdsGauge", tds, TDS_MAX, tdsClr, trackClr);

  document.getElementById("tdsValue").innerText = tds;

  const tdsEl  = document.getElementById("tdsStatus");
  const tdsDot = document.getElementById("tdsDot");

  if      (tds >= 500) { tdsEl.innerText = "US EPA Max Contamination Level";    tdsEl.style.color = "#ff2222"; tdsDot.style.background = "#ff2222"; }
  else if (tds >= 400) { tdsEl.innerText = "High Contamination — Tap/Springs";  tdsEl.style.color = "#ff6600"; tdsDot.style.background = "#ff6600"; }
  else if (tds >= 300) { tdsEl.innerText = "High TDS — Tap or Mineral Springs"; tdsEl.style.color = "#ffcc00"; tdsDot.style.background = "#ffcc00"; }
  else if (tds >= 200) { tdsEl.innerText = "Marginally Acceptable";              tdsEl.style.color = "#aa44cc"; tdsDot.style.background = "#aa44cc"; }
  else if (tds >= 100) { tdsEl.innerText = "Hard Water";                         tdsEl.style.color = "#3355cc"; tdsDot.style.background = "#3355cc"; }
  else if (tds >= 50)  { tdsEl.innerText = "Carbon Filtration / Hard Water";     tdsEl.style.color = "#0088cc"; tdsDot.style.background = "#0088cc"; }
  else                 { tdsEl.innerText = "Ideal Drinking Water";                tdsEl.style.color = "#00ccee"; tdsDot.style.background = "#00ccee"; }

  updateSnapshot(tds);
}

function initCharts() {
  if (chartsInitialized) return;
  chartsInitialized = true;
  currentTDS  = 0;
  currentTemp = 0;
  updateGaugeDisplay(currentTDS);
  updateTempDisplay(currentTemp);
  if (typeof renderCustomGauges === "function") renderCustomGauges();
}

window.addEventListener("resize", () => {
  if (!chartsInitialized) return;
  updateGaugeDisplay(currentTDS);
  updateTempDisplay(currentTemp);
  // Redraw custom gauges (canvas needs re-sizing)
  if (typeof registeredSensors !== "undefined") {
    registeredSensors.forEach(s => updateCustomGauge(s.id));
  }
});

// ============================================================
// SIMULATION — disabled (real sensor only)
// ============================================================
let lastAlertType    = null;
let simulationActive = false;

function updateSimulation() { /* disabled */ }

// ============================================================
// PROGRESS BAR
// ============================================================
(function initProgressBars() {
  const p1 = document.getElementById("tdsProgress");
  if (p1) p1.style.width = "100%";
  const el = document.getElementById("updateCountdown");
  if (el) el.innerText = "LIVE";
})();

// ============================================================
// ALERT BANNER (TDS + TEMP only)
// ============================================================
function checkAndAlert(tds, temp) {
  if (!alertNotifEnabled) return;
  let alertType = null, bannerMsg = "";

  if      (tds >= 500) { alertType = "critical"; bannerMsg = `CRITICAL: TDS at ${tds} ppm — US EPA max contamination level!`; }
  else if (tds >= 400) { alertType = "critical"; bannerMsg = `DANGER: TDS at ${tds} ppm — High contamination detected!`; }
  else if (tds >= 300) { alertType = "warning";  bannerMsg = `WARNING: TDS at ${tds} ppm — High TDS from tap or mineral springs.`; }
  else if (tds >= 200) { alertType = "warning";  bannerMsg = `NOTICE: TDS at ${tds} ppm — Marginally acceptable water quality.`; }
  else if (temp > 35)  { alertType = "critical"; bannerMsg = `CRITICAL: Water temperature ${temp}°C — dangerously hot! Inspect system immediately.`; }
  else if (temp > 30)  { alertType = "warning";  bannerMsg = `NOTICE: Water temperature ${temp}°C — elevated, monitor for bacterial growth.`; }

  const banner = document.getElementById("alertBanner");
  if (alertType) {
    if (alertType !== lastAlertType) playAlertSound(alertType);
    document.getElementById("alertBannerText").innerText = bannerMsg;
    banner.className = "alert-banner " + alertType;
    banner.style.display = "flex";
  } else {
    banner.style.display = "none";
  }
  lastAlertType = alertType;
}

// ============================================================
// AI RECOMMENDATION (TDS + TEMP only)
// ============================================================
function updateAIRecommendation(tds, temp) {
  let msg = "";
  if      (tds >= 500) msg = "CRITICAL: TDS at US EPA max contamination level (500 ppm). Do not drink — immediate action required.";
  else if (tds >= 400) msg = "DANGER: High TDS detected (400–500 ppm). Water from tap or mineral springs — treatment needed.";
  else if (tds >= 300) msg = "WARNING: High TDS (300–400 ppm). Tap or mineral spring source — not ideal for drinking.";
  else if (tds >= 200) msg = "NOTICE: TDS marginally acceptable (200–300 ppm). Consider filtration.";
  else if (temp > 35)  msg = "CRITICAL: Water temperature " + temp + "°C — dangerously hot. Risk of scalding and bacterial growth.";
  else if (temp > 30)  msg = "WARNING: Water temperature " + temp + "°C — elevated. Monitor for algae and bacterial bloom.";
  else if (temp < 10)  msg = "NOTICE: Water temperature " + temp + "°C — very cold. Verify sensor and supply line.";
  else if (tds >= 100) msg = "INFO: Hard water detected (100–200 ppm). Safe but may affect taste and appliances. Temperature: " + temp + "°C.";
  else if (tds >= 50)  msg = "INFO: Carbon filtration or mountain spring water (50–100 ppm). Good quality. Temperature: " + temp + "°C.";
  else                 msg = "IDEAL: Low TDS (" + tds + " ppm), temperature " + temp + "°C — excellent drinking quality.";
  document.getElementById("aiMessage").innerText = msg;
}

// ============================================================
// MODAL
// ============================================================
document.querySelectorAll(".clickable-card").forEach(card => {
  card.addEventListener("click", () => {
    const msgs = {
      bacteria:    "TDS (Total Dissolved Solids) in ppm: 0–50 = Ideal, 50–100 = Carbon/Hard Water, 100–200 = Hard Water, 200–300 = Marginally Acceptable, 300–400 = High TDS, 400–500 = High Contamination, 500+ = US EPA Max Level.",
      temperature: "Water Temperature (°C): <10 = Cold (verify supply), 10–20 = Cool (normal), 20–25 = Ideal drinking temp, 26–30 = Warm (monitor), 31–35 = Hot (algae risk), 35+ = Very Hot (bacterial bloom / safety risk). Sensor: DS18B20 OneWire."
    };
    document.getElementById("aiDetails").innerText = msgs[card.getAttribute("data-type")] || "Live monitoring active.";
    document.getElementById("aiModal").style.display = "flex";
  });
});

document.getElementById("recommendationBox").addEventListener("click", () => {
  document.getElementById("aiDetails").innerText = "The AI engine analyzes real-time sensor data. When connected via USB Serial, live readings from TDS and Temperature sensors are used. Alerts fire when TDS ≥ 200 ppm or Temperature > 30°C.";
  document.getElementById("aiModal").style.display = "flex";
});

function closeModal() {
  document.getElementById("aiModal").style.display = "none";
}

// ============================================================
// SETTINGS
// ============================================================
function clearSettingsMessages() {
  document.getElementById("settings-success").style.display = "none";
  document.getElementById("settings-error").style.display   = "none";
}

function saveCredentials() {
  const currentPw   = document.getElementById("set-current-password").value;
  const newUsername = document.getElementById("set-new-username").value.trim();
  const newPw       = document.getElementById("set-new-password").value;
  const confirmPw   = document.getElementById("set-confirm-password").value;
  clearSettingsMessages();
  if (!currentPw)               { showSettingsError("Please enter your current password to confirm changes."); return; }
  if (currentPw !== ADMIN_PASS) { showSettingsError("Current password is incorrect."); return; }
  if (!newUsername && !newPw)   { showSettingsError("Please fill in at least one field to update."); return; }
  if (newPw && newPw !== confirmPw)   { showSettingsError("New passwords do not match."); return; }
  if (newPw && newPw.length < 6)     { showSettingsError("New password must be at least 6 characters."); return; }
  if (newUsername) {
    ADMIN_USER = newUsername;
    localStorage.setItem("htrack_user", ADMIN_USER);
    document.getElementById("user-name").innerText = ADMIN_USER;
    const av = document.getElementById("user-avatar");
    av.innerText = ADMIN_USER.charAt(0).toUpperCase();
    document.getElementById("set-current-user").innerText = ADMIN_USER;
  }
  if (newPw) {
    ADMIN_PASS = newPw;
    localStorage.setItem("htrack_pass", ADMIN_PASS);
  }
  ["set-new-username","set-new-password","set-confirm-password","set-current-password"]
    .forEach(id => document.getElementById(id).value = "");
  showSettingsSuccess("Credentials updated successfully.");
}

function showSettingsError(msg) {
  const el = document.getElementById("settings-error");
  el.innerText = msg; el.style.display = "block";
}
function showSettingsSuccess(msg) {
  const el = document.getElementById("settings-success");
  el.innerText = msg; el.style.display = "block";
}

// ============================================================
// SENSOR MANAGEMENT — with dynamic dashboard gauges
// ============================================================
let registeredSensors = JSON.parse(localStorage.getItem("htrack_sensors") || "[]");

// Migrate older saved sensors (pre-gauge) to ensure they have id + value fields
(function migrateSensors() {
  let changed = false;
  registeredSensors.forEach(s => {
    if (!s.id)    { s.id = "custom_" + (s.name || "sensor").toLowerCase().replace(/[^a-z0-9]+/g,"_") + "_" + Math.random().toString(36).slice(2,7); changed = true; }
    if (s.value === undefined) {
      const cfg = (typeof SENSOR_TYPE_CONFIG !== "undefined") ? (SENSOR_TYPE_CONFIG[s.type] || SENSOR_TYPE_CONFIG["Other"]) : { start: 0 };
      s.value = cfg.start;
      changed = true;
    }
  });
  if (changed) localStorage.setItem("htrack_sensors", JSON.stringify(registeredSensors));
})();

// Per-type config: gauge max, unit, color logic, demo starting value
const SENSOR_TYPE_CONFIG = {
  "TDS":          { unit: "ppm",   max: 500, decimals: 0, start: 0,
                    ranges: [
                      { upTo: 50,  color: "#00ccee", label: "Ideal" },
                      { upTo: 100, color: "#0088cc", label: "Good" },
                      { upTo: 200, color: "#3355cc", label: "Hard Water" },
                      { upTo: 300, color: "#aa44cc", label: "Marginal" },
                      { upTo: 400, color: "#ffcc00", label: "High" },
                      { upTo: 500, color: "#ff6600", label: "Very High" },
                      { upTo: Infinity, color: "#ff2222", label: "Unsafe" }
                    ] },
  "Temperature":  { unit: "°C",    max: 50,  decimals: 1, start: 0,
                    ranges: [
                      { upTo: 10, color: "#00aaff", label: "Cold" },
                      { upTo: 20, color: "#00ccee", label: "Cool" },
                      { upTo: 25, color: "#00ffcc", label: "Ideal" },
                      { upTo: 30, color: "#ffcc00", label: "Warm" },
                      { upTo: 35, color: "#ff8800", label: "Hot" },
                      { upTo: Infinity, color: "#ff3333", label: "Very Hot" }
                    ] },
  "pH":           { unit: "pH",    max: 14,  decimals: 1, start: 7,
                    ranges: [
                      { upTo: 4,  color: "#ff3333", label: "Strongly Acidic" },
                      { upTo: 6,  color: "#ff8800", label: "Acidic" },
                      { upTo: 8,  color: "#00ffcc", label: "Neutral" },
                      { upTo: 10, color: "#ffcc00", label: "Alkaline" },
                      { upTo: Infinity, color: "#ff3333", label: "Strongly Alkaline" }
                    ] },
  "Turbidity":    { unit: "NTU",   max: 100, decimals: 1, start: 0,
                    ranges: [
                      { upTo: 1,  color: "#00ccee", label: "Crystal Clear" },
                      { upTo: 5,  color: "#0088cc", label: "Clear" },
                      { upTo: 25, color: "#ffcc00", label: "Cloudy" },
                      { upTo: 50, color: "#ff8800", label: "Turbid" },
                      { upTo: Infinity, color: "#ff3333", label: "Very Turbid" }
                    ] },
  "Conductivity": { unit: "μS/cm", max: 2000, decimals: 0, start: 0,
                    ranges: [
                      { upTo: 200,  color: "#00ccee", label: "Pure Water" },
                      { upTo: 800,  color: "#0088cc", label: "Drinking Range" },
                      { upTo: 1500, color: "#ffcc00", label: "High" },
                      { upTo: Infinity, color: "#ff3333", label: "Very High" }
                    ] },
  "DO":           { unit: "mg/L",  max: 15,  decimals: 1, start: 8,
                    ranges: [
                      { upTo: 2,  color: "#ff3333", label: "Critical Low" },
                      { upTo: 4,  color: "#ff8800", label: "Low" },
                      { upTo: 6,  color: "#ffcc00", label: "Moderate" },
                      { upTo: 12, color: "#00ffcc", label: "Healthy" },
                      { upTo: Infinity, color: "#0088cc", label: "Saturated" }
                    ] },
  "Other":        { unit: "",      max: 100, decimals: 1, start: 0,
                    ranges: [
                      { upTo: 25,  color: "#00ccee", label: "Low" },
                      { upTo: 50,  color: "#0088cc", label: "Normal" },
                      { upTo: 75,  color: "#ffcc00", label: "Elevated" },
                      { upTo: Infinity, color: "#ff8800", label: "High" }
                    ] }
};

function getSensorConfig(type) {
  return SENSOR_TYPE_CONFIG[type] || SENSOR_TYPE_CONFIG["Other"];
}

function getSensorColorAndLabel(type, value) {
  const cfg = getSensorConfig(type);
  for (const r of cfg.ranges) {
    if (value <= r.upTo) return { color: r.color, label: r.label };
  }
  return { color: "#888", label: "—" };
}

function saveSensors() {
  localStorage.setItem("htrack_sensors", JSON.stringify(registeredSensors));
}

function renderSensors() {
  const list = document.getElementById("sensorList");
  const empty = document.getElementById("sensorEmpty");
  if (!list) return;
  list.querySelectorAll(".sensor-row").forEach(n => n.remove());
  if (!registeredSensors.length) {
    if (empty) empty.style.display = "block";
    return;
  }
  if (empty) empty.style.display = "none";
  registeredSensors.forEach((s, idx) => {
    const row = document.createElement("div");
    row.className = "sensor-row";
    row.innerHTML = `
      <div class="sensor-row-icon">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="7" y="2" width="10" height="6" rx="1"/><path d="M12 18v4M8 18v4M16 18v4"/><rect x="5" y="14" width="14" height="4" rx="1"/></svg>
      </div>
      <div class="sensor-row-info">
        <div class="sensor-row-name">${escapeHtml(s.name)}</div>
        <div class="sensor-row-meta">
          <span class="sensor-tag">${escapeHtml(s.type)}</span>
          ${s.location ? `<span class="sensor-loc">• ${escapeHtml(s.location)}</span>` : ""}
        </div>
      </div>
      <button class="sensor-row-del" title="Remove sensor" onclick="removeSensor(${idx})">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
      </button>
    `;
    list.appendChild(row);
  });
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
}

function clearSensorMessages() {
  const e = document.getElementById("sensor-error");
  const s = document.getElementById("sensor-success");
  if (e) e.style.display = "none";
  if (s) s.style.display = "none";
}

function showSensorError(msg) {
  const el = document.getElementById("sensor-error");
  el.innerText = msg; el.style.display = "block";
}
function showSensorSuccess(msg) {
  const el = document.getElementById("sensor-success");
  el.innerText = msg; el.style.display = "block";
}

function makeSensorId(name) {
  return "custom_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") + "_" + Date.now().toString(36);
}

function addSensor() {
  clearSensorMessages();
  const name = document.getElementById("new-sensor-name").value.trim();
  const type = document.getElementById("new-sensor-type").value;
  const location = document.getElementById("new-sensor-location").value.trim();
  if (!name) { showSensorError("Please enter a sensor name."); return; }
  if (name.length > 40) { showSensorError("Sensor name must be 40 characters or fewer."); return; }
  if (registeredSensors.some(s => s.name.toLowerCase() === name.toLowerCase())) {
    showSensorError("A sensor with this name already exists."); return;
  }
  const cfg = getSensorConfig(type);
  const id = makeSensorId(name);
  registeredSensors.push({
    id, name, type, location,
    value: cfg.start,
    added: new Date().toISOString()
  });
  saveSensors();
  renderSensors();
  renderCustomGauges();    // ← rebuilds dashboard gauges
  document.getElementById("new-sensor-name").value = "";
  document.getElementById("new-sensor-location").value = "";
  document.getElementById("new-sensor-type").value = "TDS";
  showSensorSuccess(`Sensor "${name}" added. New gauge available on the Dashboard.`);
  setTimeout(clearSensorMessages, 3500);
}

function removeSensor(idx) {
  if (idx < 0 || idx >= registeredSensors.length) return;
  const name = registeredSensors[idx].name;
  if (!confirm(`Remove sensor "${name}"? This will also remove its dashboard gauge.`)) return;
  registeredSensors.splice(idx, 1);
  saveSensors();
  renderSensors();
  renderCustomGauges();
  showSensorSuccess(`Sensor "${name}" removed.`);
  setTimeout(clearSensorMessages, 2500);
}

// ── DYNAMIC GAUGE RENDERING ─────────────────────────────────
function renderCustomGauges() {
  const grid = document.getElementById("gaugeGrid");
  if (!grid) return;

  // Remove old custom gauge cards (keep built-in TDS + Temp)
  grid.querySelectorAll(".gauge-card.custom-gauge").forEach(n => n.remove());

  registeredSensors.forEach(s => {
    const cfg = getSensorConfig(s.type);
    const card = document.createElement("div");
    card.className = "gauge-card custom-gauge";
    card.dataset.sensorId = s.id;
    card.innerHTML = `
      <button class="gauge-remove-btn" title="Remove sensor" onclick="removeSensorById('${s.id}')">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
      <div class="gauge-card-header">
        <div class="gauge-title-group">
          <span class="gauge-dot" id="dot_${s.id}"></span>
          <span class="gauge-title">${escapeHtml(s.name)}</span>
        </div>
        <span class="gauge-badge">${escapeHtml(s.type)}</span>
      </div>
      <div class="gauge-wrap">
        <canvas id="gauge_${s.id}"></canvas>
        <div class="gauge-value-wrap">
          <span class="gauge-value" id="val_${s.id}">${(s.value || 0).toFixed(cfg.decimals)}</span>
          <span class="gauge-unit">${escapeHtml(cfg.unit)}</span>
        </div>
        <div class="gauge-labels"><span>0</span><span>${cfg.max}</span></div>
      </div>
      <div class="gauge-status" id="status_${s.id}">—</div>
      <div class="gauge-progress-wrap">
        <div class="gauge-progress-bar" id="prog_${s.id}"></div>
      </div>
      ${s.location ? `<div class="gauge-location">📍 ${escapeHtml(s.location)}</div>` : ""}
    `;
    grid.appendChild(card);
    updateCustomGauge(s.id);
  });
}

function updateCustomGauge(sensorId) {
  const s = registeredSensors.find(x => x.id === sensorId);
  if (!s) return;
  const cfg = getSensorConfig(s.type);
  const value = s.value || 0;
  const { color, label } = getSensorColorAndLabel(s.type, value);

  const valEl = document.getElementById("val_" + sensorId);
  const dotEl = document.getElementById("dot_" + sensorId);
  const stEl  = document.getElementById("status_" + sensorId);
  const pgEl  = document.getElementById("prog_" + sensorId);

  if (valEl) { valEl.innerText = value.toFixed(cfg.decimals); valEl.style.color = color; }
  if (dotEl) dotEl.style.background = color;
  if (stEl)  { stEl.innerText = label; stEl.style.color = color; }
  if (pgEl)  pgEl.style.width = "100%";

  const dark = document.documentElement.getAttribute("data-theme") !== "light";
  const trackClr = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
  drawGauge("gauge_" + sensorId, Math.min(value, cfg.max), cfg.max, color, trackClr);
}

function removeSensorById(id) {
  const idx = registeredSensors.findIndex(s => s.id === id);
  if (idx >= 0) removeSensor(idx);
}

// ============================================================
// WEB SERIAL
// ============================================================
let serialPort   = null;
let serialReader = null;
let serialActive = false;
let serialBuffer = "";

async function connectSerial() {
  if (!("serial" in navigator)) {
    alert("Web Serial API not supported.\nUse Google Chrome or Edge.");
    return;
  }

  serialActive = false;
  try { if (serialReader) await serialReader.cancel().catch(()=>{}); } catch(e){}
  try { if (serialPort)   await serialPort.close().catch(()=>{}); }   catch(e){}
  serialReader = null;
  serialPort   = null;
  serialBuffer = "";

  try {
    serialPort = await navigator.serial.requestPort();
    await serialPort.open({ baudRate: 9600 });

    serialActive     = true;
    simulationActive = false;

    updateSerialBtn(true);
    document.getElementById("alertBanner").style.display = "none";
    lastAlertType = null;
    const el = document.getElementById("updateCountdown");
    if (el) el.innerText = "LIVE";

    const decoder = new TextDecoderStream();
    serialPort.readable.pipeTo(decoder.writable);
    serialReader = decoder.readable.getReader();
    serialReadLoop();

  } catch (e) {
    serialActive     = false;
    simulationActive = true;
    serialPort       = null;
    serialReader     = null;
    updateSerialBtn(false);
    if (e.name !== "NotFoundError") {
      alert("Connection failed: " + e.message +
            "\n\nTry:\n1. Close Arduino IDE completely\n2. Unplug & replug Arduino\n3. Refresh page (F5)");
    }
  }
}

async function disconnectSerial() {
  serialActive     = false;
  simulationActive = true;
  try { if (serialReader) { await serialReader.cancel(); serialReader = null; } } catch(e){}
  try { if (serialPort)   { await serialPort.close();   serialPort   = null; } } catch(e){}
  updateSerialBtn(false);
  const el = document.getElementById("updateCountdown");
  if (el) el.innerText = "---";
}

function updateSerialBtn(connected) {
  const btn = document.getElementById("serialConnectBtn");
  const dot = document.getElementById("serialDot");
  const lbl = document.getElementById("serialLabel");
  if (!btn) return;
  if (connected) {
    btn.classList.add("connected");
    dot.style.background = "#00ffcc";
    lbl.innerText        = "DISCONNECT";
    btn.title            = "Disconnect sensor";
    btn.onclick          = disconnectSerial;
  } else {
    btn.classList.remove("connected");
    dot.style.background = "rgba(255,255,255,0.25)";
    lbl.innerText        = "CONNECT SENSOR";
    btn.title            = "Connect Arduino via USB";
    btn.onclick          = connectSerial;
  }
}

async function serialReadLoop() {
  try {
    while (serialActive) {
      const { value, done } = await serialReader.read();
      if (done) break;
      if (!value) continue;
      serialBuffer += value;
      const lines = serialBuffer.split("\n");
      serialBuffer = lines.pop();
      for (const line of lines) parseSerialLine(line.replace(/[\r\n]+/g, "").trim());
    }
  } catch (e) {
    if (serialActive) { console.warn("Serial error:", e); disconnectSerial(); }
  }
}

// ============================================================
// PARSE SERIAL — expects "TDS:123,TURB:-1,TEMP:28.5"
// ============================================================
function parseSerialLine(line) {
  if (!line) return;

  const tdsMatch  = line.match(/TDS:(\d+(?:\.\d+)?)/i);
  const tempMatch = line.match(/TEMP:(-?\d+(?:\.\d+)?)/i);

  // ── TEMPERATURE ──────────────────────────────────────────
  if (tempMatch) {
    const temp = parseFloat(tempMatch[1]);
    if (temp > -50) {
      currentTemp = Math.round(temp * 10) / 10;
      updateTempDisplay(currentTemp);
    }
  }

  // ── TDS ──────────────────────────────────────────────────
  if (tdsMatch) {
    const tds = Math.min(500, Math.max(0, Math.round(parseFloat(tdsMatch[1]))));
    currentTDS = tds;
    updateGaugeDisplay(tds);
    updateAIRecommendation(tds, currentTemp);
    checkAndAlert(tds, currentTemp);
  }
}

// ============================================================
// STARTUP LOADER
// ============================================================
function hideHtLoader() {
  const loader = document.getElementById("ht-loader");
  if (!loader || loader.classList.contains("is-hidden")) return;
  loader.classList.add("is-hidden");
  setTimeout(() => {
    if (loader && loader.parentNode) loader.parentNode.removeChild(loader);
  }, 900);
}

(function bootHtLoader() {
  const loader = document.getElementById("ht-loader");
  if (!loader) return;
  setTimeout(hideHtLoader, 3000);
})();
