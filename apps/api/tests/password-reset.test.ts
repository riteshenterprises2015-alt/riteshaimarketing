import { describe, it, expect } from 'vitest';
import {
  buildPasswordResetEmail,
  generatePasswordResetToken,
  hashPasswordResetToken,
  isRecoveryCodeConfigured,
  normalizeRecoveryCode,
  passwordResetExpiresAt,
  PASSWORD_RESET_TOKEN_BYTES,
  verifyRecoveryCode,
} from '../src/services/password-reset';
import {
  ForgotPasswordSchema,
  LoginSchema,
  RecoverPasswordSchema,
  ResetPasswordSchema,
} from '../src/shared';

describe('Password reset helpers', () => {
  it('generates a 256-bit hex token and hashes it deterministically', () => {
    const token = generatePasswordResetToken();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(token.length).toBe(PASSWORD_RESET_TOKEN_BYTES * 2);

    const hash = hashPasswordResetToken(token);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).toBe(hashPasswordResetToken(`  ${token}  `));
    expect(hash).not.toBe(hashPasswordResetToken(generatePasswordResetToken()));
    expect(hash).not.toBe(token);
  });

  it('computes expiry from TTL minutes with a safe fallback', () => {
    const from = new Date('2026-12-24T10:00:00.000Z');
    expect(passwordResetExpiresAt(30, from).toISOString()).toBe('2026-12-24T10:30:00.000Z');
    expect(passwordResetExpiresAt(15, from).toISOString()).toBe('2026-12-24T10:15:00.000Z');
    // Invalid TTL falls back to 30 minutes instead of creating an already-expired token.
    expect(passwordResetExpiresAt(0, from).toISOString()).toBe('2026-12-24T10:30:00.000Z');
  });

  it('normalizes recovery codes (case and separators ignored)', () => {
    expect(normalizeRecoveryCode(' rtsh-abcd efgh ')).toBe('RTSHABCDEFGH');
    expect(verifyRecoveryCode('rtsh-abcd-efgh', 'RTSH ABCD EFGH')).toBe(true);
    expect(verifyRecoveryCode('RTSH-ABCD-EFGI', 'RTSH-ABCD-EFGH')).toBe(false);
    expect(verifyRecoveryCode('', 'RTSH-ABCD-EFGH')).toBe(false);
    expect(verifyRecoveryCode('anything', '')).toBe(false);
    expect(isRecoveryCodeConfigured('short')).toBe(false);
    expect(isRecoveryCodeConfigured('RTSH-ABCD-EFGH')).toBe(true);
    expect(isRecoveryCodeConfigured(undefined)).toBe(false);
  });

  it('builds a reset email with the reset URL, TTL and escaped name', () => {
    const mail = buildPasswordResetEmail({
      fullName: 'Ritesh <Admin>',
      resetUrl: 'https://riteshe-web.vercel.app/reset-password?token=abc123',
      ttlMinutes: 30,
    });
    expect(mail.subject).toContain('Reset');
    expect(mail.text).toContain('https://riteshe-web.vercel.app/reset-password?token=abc123');
    expect(mail.text).toContain('30 minutes');
    expect(mail.html).toContain('reset-password?token=abc123');
    expect(mail.html).not.toContain('<Admin>');
    expect(mail.html).toContain('&lt;Admin&gt;');
  });
});

describe('Password reset request schemas', () => {
  it('trims email fields', () => {
    expect(LoginSchema.parse({ email: '  ragrawal183@gmail.com  ', password: 'password123' }).email).toBe(
      'ragrawal183@gmail.com'
    );
    expect(ForgotPasswordSchema.parse({ email: '  ragrawal183@gmail.com ' }).email).toBe(
      'ragrawal183@gmail.com'
    );
  });

  it('validates reset token and password requirements', () => {
    expect(
      ResetPasswordSchema.safeParse({ token: 'a'.repeat(32), password: 'newpassword123' }).success
    ).toBe(true);
    expect(ResetPasswordSchema.safeParse({ token: 'short', password: 'newpassword123' }).success).toBe(
      false
    );
    expect(ResetPasswordSchema.safeParse({ token: 'a'.repeat(32), password: 'short' }).success).toBe(
      false
    );
    expect(
      RecoverPasswordSchema.safeParse({
        email: 'ragrawal183@gmail.com',
        recovery_code: 'RTSH-ABCD-EFGH',
        new_password: 'newpassword123',
      }).success
    ).toBe(true);
    expect(
      RecoverPasswordSchema.safeParse({
        email: 'not-an-email',
        recovery_code: 'RTSH-ABCD-EFGH',
        new_password: 'newpassword123',
      }).success
    ).toBe(false);
  });
});
