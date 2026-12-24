import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => ({
  SMTP_HOST: undefined as string | undefined,
  SMTP_PORT: 587,
  SMTP_USER: undefined as string | undefined,
  SMTP_PASS: undefined as string | undefined,
  SMTP_FROM: undefined as string | undefined,
  RESEND_API_KEY: undefined as string | undefined,
  EMAIL_FROM: undefined as string | undefined,
}));

vi.mock('../src/config', () => ({ env: mockEnv }));

import {
  EmailNotConfiguredError,
  getEmailDeliveryStatus,
  sendEmail,
} from '../src/services/email';

function resetEnv() {
  mockEnv.SMTP_HOST = undefined;
  mockEnv.SMTP_USER = undefined;
  mockEnv.SMTP_PASS = undefined;
  mockEnv.SMTP_FROM = undefined;
  mockEnv.RESEND_API_KEY = undefined;
  mockEnv.EMAIL_FROM = undefined;
}

describe('Email delivery status', () => {
  beforeEach(resetEnv);

  it('reports none honestly when nothing is configured', async () => {
    expect(getEmailDeliveryStatus()).toEqual({ configured: false, provider: 'none', from: null });
    await expect(
      sendEmail({ to: 'owner@example.com', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>' })
    ).rejects.toBeInstanceOf(EmailNotConfiguredError);
  });

  it('detects SMTP when host, user, pass and from are all present', () => {
    mockEnv.SMTP_HOST = 'smtp.example.com';
    mockEnv.SMTP_USER = 'user';
    mockEnv.SMTP_PASS = 'pass';
    mockEnv.SMTP_FROM = 'no-reply@example.com';
    expect(getEmailDeliveryStatus()).toEqual({
      configured: true,
      provider: 'smtp',
      from: 'no-reply@example.com',
    });
  });

  it('falls back to Resend when SMTP is incomplete', () => {
    mockEnv.SMTP_HOST = 'smtp.example.com';
    mockEnv.SMTP_USER = 'user'; // password + from missing → SMTP not ready
    mockEnv.RESEND_API_KEY = 're_test_key';
    mockEnv.EMAIL_FROM = 'Ritesh Enterprises <no-reply@example.com>';
    expect(getEmailDeliveryStatus()).toEqual({
      configured: true,
      provider: 'resend',
      from: 'Ritesh Enterprises <no-reply@example.com>',
    });
  });

  it('does not treat Resend without a sender address as configured', () => {
    mockEnv.RESEND_API_KEY = 're_test_key';
    expect(getEmailDeliveryStatus().configured).toBe(false);
  });
});
