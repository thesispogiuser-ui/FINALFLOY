// ============================================================
// brevo.js — Brevo transactional email wrapper
// Sends password reset emails with link tracking DISABLED
// (so the reset URL is never stored on Brevo's servers)
// ============================================================
const brevo = require("@getbrevo/brevo");

const apiInstance = new brevo.TransactionalEmailsApi();
apiInstance.setApiKey(
  brevo.TransactionalEmailsApiApiKeys.apiKey,
  process.env.BREVO_API_KEY
);

const SENDER = {
  email: process.env.BREVO_SENDER_EMAIL,
  name:  process.env.BREVO_SENDER_NAME || "HydraTrack",
};

// HTML email — keep it minimal & professional, no external assets
function buildResetEmailHtml({ username, resetUrl, ttlMinutes, ip }) {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>HydraTrack Password Reset</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:14px;box-shadow:0 4px 18px rgba(0,40,80,0.08);overflow:hidden;">
        <tr><td style="background:linear-gradient(135deg,#00d4ff,#0066dd);padding:24px 28px;">
          <div style="color:#fff;font-size:22px;font-weight:700;letter-spacing:1.5px;">HYDRATRACK</div>
          <div style="color:rgba(255,255,255,0.85);font-size:11px;letter-spacing:1px;margin-top:2px;">SECURITY · ACCOUNT RECOVERY</div>
        </td></tr>
        <tr><td style="padding:32px 28px 8px 28px;color:#1a2942;">
          <h1 style="margin:0 0 16px 0;font-size:20px;font-weight:600;">Password Reset Requested</h1>
          <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#3d4d6a;">
            Hello <strong>${escapeHtml(username)}</strong>, we received a request to reset the password for your HydraTrack account.
          </p>
          <p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#3d4d6a;">
            Click the button below to choose a new password. This link will expire in <strong>${ttlMinutes} minutes</strong> and can only be used once.
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px 0;">
            <tr><td style="border-radius:10px;background:linear-gradient(135deg,#00d4ff,#0066dd);">
              <a href="${resetUrl}" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;letter-spacing:0.5px;">
                RESET PASSWORD →
              </a>
            </td></tr>
          </table>
          <p style="margin:0 0 8px 0;font-size:12px;color:#6a7a92;">Or copy &amp; paste this link into your browser:</p>
          <p style="margin:0 0 24px 0;font-size:11px;color:#0066dd;word-break:break-all;background:#f1f5f9;padding:10px 12px;border-radius:6px;border:1px solid #dde6f0;">${resetUrl}</p>
          <div style="border-top:1px solid #e6ecf3;padding-top:18px;margin-top:8px;">
            <p style="margin:0 0 6px 0;font-size:12px;color:#6a7a92;line-height:1.5;">
              <strong>Didn't request this?</strong> You can safely ignore this email — your password will remain unchanged.
            </p>
            <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.5;">
              Request came from IP: <code style="background:#f1f5f9;padding:1px 5px;border-radius:3px;">${escapeHtml(ip || "unknown")}</code>
            </p>
          </div>
        </td></tr>
        <tr><td style="padding:18px 28px 22px 28px;background:#f8fafc;border-top:1px solid #e6ecf3;">
          <p style="margin:0;font-size:10.5px;color:#94a3b8;line-height:1.5;text-align:center;">
            This is an automated security notification from HydraTrack.<br/>Do not reply to this email.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function buildResetEmailText({ username, resetUrl, ttlMinutes, ip }) {
  return [
    `HydraTrack — Password Reset`,
    ``,
    `Hello ${username},`,
    ``,
    `A password reset was requested for your HydraTrack account.`,
    `Open the link below to set a new password:`,
    ``,
    resetUrl,
    ``,
    `This link expires in ${ttlMinutes} minutes and can only be used once.`,
    ``,
    `If you did not request this, ignore this email — your password will not change.`,
    `Request came from IP: ${ip || "unknown"}`,
    ``,
    `— HydraTrack Security`,
  ].join("\n");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"
  }[c]));
}

async function sendPasswordResetEmail({ to, username, resetUrl, ttlMinutes, ip }) {
  const msg = new brevo.SendSmtpEmail();
  msg.sender   = SENDER;
  msg.to       = [{ email: to, name: username }];
  msg.subject  = "Reset your HydraTrack password";
  msg.htmlContent = buildResetEmailHtml({ username, resetUrl, ttlMinutes, ip });
  msg.textContent = buildResetEmailText({ username, resetUrl, ttlMinutes, ip });

  // ─── CRITICAL SECURITY: disable link tracking on this email ───
  // Brevo's default behaviour is to rewrite links so it can track clicks.
  // For password reset links that's a problem — the URL (and your token)
  // would be visible in Brevo's logs/UI. Disable it for this email only.
  msg.params = {};
  msg.headers = {
    "X-Mailin-custom": "category:password-reset"
  };
  // Brevo flag to disable tracking on a per-email basis:
  msg.disableUrlTrack = true;

  await apiInstance.sendTransacEmail(msg);
}

module.exports = { sendPasswordResetEmail };
