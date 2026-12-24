import nodemailer from 'nodemailer';
import { env } from '../config';

export type EmailProvider = 'smtp' | 'resend' | 'none';

export interface EmailDeliveryStatus {
  configured: boolean;
  provider: EmailProvider;
  from: string | null;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super('Email delivery is not configured on the server.');
    this.name = 'EmailNotConfiguredError';
  }
}

/**
 * Email delivery is optional. SMTP (any provider, including Gmail app
 * passwords) wins when fully configured; otherwise the Resend HTTP API is used.
 * No credentials are hardcoded — unconfigured is reported honestly.
 */
export function getEmailDeliveryStatus(): EmailDeliveryStatus {
  const smtpReady = !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM);
  if (smtpReady) {
    return { configured: true, provider: 'smtp', from: env.SMTP_FROM as string };
  }
  const resendFrom = (env.EMAIL_FROM || env.SMTP_FROM || '').trim();
  if (env.RESEND_API_KEY && resendFrom) {
    return { configured: true, provider: 'resend', from: resendFrom };
  }
  return { configured: false, provider: 'none', from: null };
}

export async function sendEmail(
  message: EmailMessage
): Promise<{ provider: Exclude<EmailProvider, 'none'>; messageId: string | null }> {
  const status = getEmailDeliveryStatus();
  if (!status.configured) {
    throw new EmailNotConfiguredError();
  }

  if (status.provider === 'smtp') {
    const port = env.SMTP_PORT || 587;
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: env.SMTP_USER as string, pass: env.SMTP_PASS as string },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    const info = await transport.sendMail({
      from: status.from as string,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { provider: 'smtp', messageId: info.messageId || null };
  }

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: status.from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
    }),
  });
  const data = (await resp.json().catch(() => null)) as
    | { id?: string; message?: string; error?: string }
    | null;
  if (!resp.ok) {
    const reason = data?.message || data?.error || `HTTP ${resp.status}`;
    throw new Error(`Resend email delivery failed: ${reason}`);
  }
  return { provider: 'resend', messageId: data?.id || null };
}
