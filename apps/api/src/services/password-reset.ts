import crypto from 'crypto';

/** 256-bit single-use reset token, sent only inside the reset link. */
export const PASSWORD_RESET_TOKEN_BYTES = 32;

export function generatePasswordResetToken(): string {
  return crypto.randomBytes(PASSWORD_RESET_TOKEN_BYTES).toString('hex');
}

/** Only this hash is stored in the database; raw tokens never touch the DB. */
export function hashPasswordResetToken(token: string): string {
  return crypto.createHash('sha256').update(String(token).trim()).digest('hex');
}

export function passwordResetExpiresAt(
  ttlMinutes: number,
  from: Date = new Date()
): Date {
  const minutes = Number.isFinite(ttlMinutes) && ttlMinutes > 0 ? ttlMinutes : 30;
  return new Date(from.getTime() + minutes * 60 * 1000);
}

/**
 * Recovery codes are human-typed, so normalize case and ignore separators
 * (spaces / dashes). Example: "rtsh-abcd-efgh" === "RTSHABCDEFGH".
 */
export function normalizeRecoveryCode(code: string): string {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isRecoveryCodeConfigured(code: string | undefined | null): boolean {
  return normalizeRecoveryCode(String(code || '')).length >= 8;
}

/** Constant-time comparison of normalized recovery codes. */
export function verifyRecoveryCode(input: string, expected: string): boolean {
  const normalizedInput = normalizeRecoveryCode(input);
  const normalizedExpected = normalizeRecoveryCode(expected);
  if (!normalizedInput || !normalizedExpected) return false;
  const a = crypto.createHash('sha256').update(normalizedInput).digest();
  const b = crypto.createHash('sha256').update(normalizedExpected).digest();
  return crypto.timingSafeEqual(a, b);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPasswordResetEmail(opts: {
  fullName: string;
  resetUrl: string;
  ttlMinutes: number;
}): { subject: string; text: string; html: string } {
  const safeName = (opts.fullName || 'there').trim() || 'there';
  const ttl = Number.isFinite(opts.ttlMinutes) && opts.ttlMinutes > 0 ? opts.ttlMinutes : 30;
  const subject = 'Reset your Ritesh AI Marketing password';
  const text = [
    `Hello ${safeName},`,
    '',
    'We received a request to reset the password for your Ritesh AI Marketing account.',
    `Open this one-time link within ${ttl} minutes to set a new password:`,
    opts.resetUrl,
    '',
    "If you didn't request this, you can ignore this email — your password will not change.",
    '',
    '— Ritesh Enterprises · AI Marketing Platform',
  ].join('\n');

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">
    <h2 style="margin:0 0 12px;font-size:20px">Reset your Ritesh AI Marketing password</h2>
    <p style="margin:0 0 12px">Hello ${escapeHtml(safeName)},</p>
    <p style="margin:0 0 16px">We received a request to reset the password for your Ritesh AI Marketing account. Click the button below to set a new password:</p>
    <p style="margin:0 0 20px">
      <a href="${escapeHtml(opts.resetUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Reset password</a>
    </p>
    <p style="margin:0 0 8px;font-size:13px;color:#475569">This one-time link expires in ${ttl} minutes. If the button does not work, paste this URL into your browser:</p>
    <p style="margin:0 0 16px;font-size:12px;word-break:break-all"><a href="${escapeHtml(opts.resetUrl)}">${escapeHtml(opts.resetUrl)}</a></p>
    <p style="margin:0;font-size:13px;color:#475569">If you didn't request this, you can ignore this email — your password will not change.</p>
    <p style="margin:20px 0 0;font-size:12px;color:#64748b">— Ritesh Enterprises · AI Marketing Platform</p>
  </div>`;

  return { subject, text, html };
}
