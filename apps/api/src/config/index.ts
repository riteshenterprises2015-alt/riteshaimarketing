import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

// Load environment variables from the nearest .env file (never committed;
// .env.example is the template). Walking up from both cwd and __dirname supports
// tsx (src/config), compiled (dist/.../src/config) and root-level launches.
function loadEnvFile(): void {
  const startDirs = [process.cwd(), __dirname];
  for (const start of startDirs) {
    let dir = start;
    for (let depth = 0; depth < 8; depth++) {
      const candidate = path.join(dir, '.env');
      if (fs.existsSync(candidate)) {
        dotenv.config({ path: candidate });
        return;
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
}
loadEnvFile();



// Helper: parse a string env var as boolean with a default
function boolEnv(defaultVal: boolean) {
  return z.preprocess(
    (val) => {
      if (val === undefined) return defaultVal;
      return val === 'true';
    },
    z.boolean().default(defaultVal)
  );
}

// Helper: parse a string env var as number with a default
function numEnv(defaultVal: number) {
  return z.preprocess(
    (val) => {
      if (val === undefined) return defaultVal;
      return Number(val);
    },
    z.number().default(defaultVal)
  );
}

// ============================================================================
// Environment Validation Schema
// No secrets are hardcoded. All values come from process.env.
// ============================================================================

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: numEnv(4000),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  API_URL: z.string().url().default('http://localhost:4000'),
  LOG_LEVEL: z.string().default('info'),

  DATABASE_URL: z.string().url(),

  REDIS_URL: z.string().optional(),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  REFRESH_TOKEN_SECRET: z.string().min(32, 'REFRESH_TOKEN_SECRET must be at least 32 characters'),

  ENCRYPTION_KEY: z.string().min(32, 'ENCRYPTION_KEY must be at least 32 characters'),

  NEMOTRON_API_KEY: z.string().optional(),
  NEMOTRON_BASE_URL: z.string().url().optional(),
  NEMOTRON_MODEL: z.string().default('nemotron-3.5-lightning'),
  MOCK_AI: boolEnv(true),

  // Google Gemini API (text generation + native image generation). The owner
  // can also save the key encrypted from Social → Setup & Keys (overrides this env).
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_BASE_URL: z.string().url().optional(),
  GEMINI_TEXT_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_IMAGE_MODEL: z.string().default('gemini-3.1-flash-image'),

  IMAGE_PROVIDER: z.string().optional(),
  IMAGE_API_KEY: z.string().optional(),
  IMAGE_BASE_URL: z.string().url().optional(),
  MOCK_IMAGE: boolEnv(true),

  // fal.ai multi-model image/video generation (Wan 2.2, LTX, Nano Banana).
  // Can also be saved encrypted from Settings → AI Image & Video.
  FAL_KEY: z.string().optional(),

  VIDEO_PROVIDER: z.string().optional(),
  VIDEO_API_KEY: z.string().optional(),
  VIDEO_BASE_URL: z.string().url().optional(),
  MOCK_VIDEO: boolEnv(true),

  VOICEOVER_PROVIDER: z.string().optional(),
  VOICEOVER_API_KEY: z.string().optional(),
  VOICEOVER_BASE_URL: z.string().url().optional(),
  MOCK_VOICEOVER: boolEnv(true),

  WHATSAPP_PROVIDER: z.string().default('twilio'),
  MOCK_WHATSAPP: boolEnv(false),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  META_WHATSAPP_TOKEN: z.string().optional(),
  META_WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  OWNER_WHATSAPP_NUMBER: z.string().optional(),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional(),
  // Shared secret for non-Twilio/Meta webhook callers (e.g. manual testing).
  // Real Twilio/Meta webhooks are verified using TWILIO_AUTH_TOKEN / app secret.
  WHATSAPP_WEBHOOK_SECRET: z.string().optional(),

  // Daily scheduled-publish cron (/api/cron/scheduled-posts). Vercel Cron sends
  // it as "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set here.
  CRON_SECRET: z.string().optional(),
  // How early a scheduled post's WhatsApp approval request is sent (when not sent at creation).
  SCHEDULED_APPROVAL_LEAD_HOURS: numEnv(24),
  // Upload limit per media file in MB (Vercel Functions cap request bodies around 4.5 MB).
  UPLOAD_MAX_MB: numEnv(4),

  YOUTUBE_CLIENT_ID: z.string().optional(),
  YOUTUBE_CLIENT_SECRET: z.string().optional(),
  YOUTUBE_REDIRECT_URI: z.string().url().optional(),
  FACEBOOK_APP_ID: z.string().optional(),
  FACEBOOK_APP_SECRET: z.string().optional(),
  FACEBOOK_REDIRECT_URI: z.string().url().optional(),
  INSTAGRAM_APP_ID: z.string().optional(),
  INSTAGRAM_APP_SECRET: z.string().optional(),
  INSTAGRAM_REDIRECT_URI: z.string().url().optional(),
  // Graph API version used for Facebook Page / Instagram / WhatsApp / Meta Ads calls.
  META_GRAPH_API_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/, 'META_GRAPH_API_VERSION must look like v26.0')
    .default('v26.0'),
  LINKEDIN_CLIENT_ID: z.string().optional(),
  LINKEDIN_CLIENT_SECRET: z.string().optional(),
  LINKEDIN_REDIRECT_URI: z.string().url().optional(),

  GOOGLE_ADS_DEVELOPER_TOKEN: z.string().optional(),
  GOOGLE_ADS_CLIENT_ID: z.string().optional(),
  GOOGLE_ADS_CLIENT_SECRET: z.string().optional(),
  GOOGLE_ADS_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_ADS_LOGIN_CUSTOMER_ID: z.string().optional(),
  // OAuth callback for the owner "Connect Google Ads" flow. Defaults to
  // `${API_URL}/api/ads/google/oauth/callback` when not set.
  GOOGLE_ADS_REDIRECT_URI: z.string().url().optional(),
  GOOGLE_ADS_REQUIRE_OWNER_APPROVAL: boolEnv(true),

  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  META_ACCESS_TOKEN: z.string().optional(),
  META_AD_ACCOUNT_ID: z.string().optional(),
  META_ADS_REQUIRE_OWNER_APPROVAL: boolEnv(true),

  STORAGE_PROVIDER: z.string().default('s3'),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_ENDPOINT: z.string().url().optional(),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: numEnv(587).optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.preprocess((val) => (val === '' ? undefined : val), z.string().email().optional()),
  // Optional Resend HTTP API delivery (alternative to SMTP). EMAIL_FROM may be
  // "Ritesh Enterprises <no-reply@domain>" or a plain address.
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  // Password reset: reset links expire after this many minutes. The recovery
  // code lets the OWNER reset their password without email delivery configured.
  PASSWORD_RESET_TTL_MINUTES: numEnv(30),
  PASSWORD_RESET_RECOVERY_CODE: z.string().optional(),

  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  BCRYPT_SALT_ROUNDS: numEnv(12),
  SESSION_COOKIE_SAME_SITE: z.string().default('lax'),
  SESSION_COOKIE_SECURE: boolEnv(false),
});

export type Env = z.infer<typeof envSchema>;

let _env: Env;

export function getEnv(): Env {
  if (!_env) {
    const result = envSchema.safeParse(process.env);
    if (!result.success) {
      console.error('❌ Invalid environment variables:');
      console.error(result.error.format());
      process.exit(1);
    }
    _env = result.data;
  }
  return _env;
}

export const env = getEnv();
