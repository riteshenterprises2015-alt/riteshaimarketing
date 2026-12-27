# Deployment Guide

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Local Development](#local-development)
3. [Production Deployment](#production-deployment)
4. [Environment Variables](#environment-variables)
5. [Health Checks](#health-checks)
6. [Database Migrations](#database-migrations)
7. [CI/CD Pipeline](#ci-cd-pipeline)
8. [Security Checklist](#security-checklist)
9. [Monitoring & Logging](#monitoring--logging)
10. [Rollback](#rollback)

---

## Prerequisites

- Node.js >= 20 (v24 recommended)
- PostgreSQL 15+ (local or managed: Neon, Supabase, Railway)
- Redis 7+ (optional, for job queue)
- Docker & Docker Compose (for containerized deployment)
- Object storage: AWS S3, Cloudflare R2, or MinIO (for media files)

---

## Local Development

### 1. Clone and Install

```bash
cd riteshe-ai-marketing
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your local values
# For development, set all MOCK_*=true to use mock services
```

### 3. Start Infrastructure (Docker Compose)

```bash
docker-compose -f infra/docker-compose.yml up -d
```

This starts:
- PostgreSQL (port 5432)
- Redis (port 6379)
- MinIO (port 9000, console 9001)
- API (port 4000)
- Web (port 3000)

### 4. Database Migrations

```bash
cd apps/api
npm run db:migrate
npm run seed   # Development only - inserts labeled MOCK data
cd ../../
```

### 5. Start Development Servers

```bash
npm run dev
```

- Frontend: http://localhost:3000
- API: http://localhost:4000
- Health: http://localhost:4000/health
- MinIO Console: http://localhost:9001

---

## Production Deployment

### Option A: Docker Compose (Single Server)

```bash
# 1. Copy environment template
cp .env.example .env
# Edit .env with PRODUCTION values (see Environment Variables section)

# 2. Build and start
docker-compose -f infra/docker-compose.yml up -d --build

# 3. Run migrations
docker-compose exec api npx prisma migrate deploy

# 4. Verify
curl http://localhost:4000/health
```

### Option B: Vercel + Supabase (recommended)

This repo deploys as **two Vercel projects** from the same GitHub repository, with **Supabase** as the PostgreSQL database:

| Part | Where | Root Directory |
|---|---|---|
| Web (Next.js) | Vercel project e.g. `riteshe-web` | `apps/web` |
| API (Express, one serverless Function) | Vercel project e.g. `riteshe-api` | `apps/api` |
| PostgreSQL (+ optional file storage) | Supabase project | — |

> **Current production deployment (December 2026)**
>
> - Web: **https://riteshe-web.vercel.app** — Vercel project `riteshe-web`, Root Directory `apps/web`, Functions region `sin1` (Singapore), Node.js `26.x`.
> - API: **https://riteshe-api.vercel.app** — Vercel project `riteshe-api`, Root Directory `apps/api`, Functions region `sin1`, Node.js `26.x`. `/health` reports `database: "ok"`, `redis: "not-configured"`, `storage: "not-configured"`.
> - Database: Supabase project in **ap-southeast-1 (Singapore)**. The application lives in its own schema **`riteshe`** with the runtime role **`riteshe_app`** (the project's `public` schema belongs to another app and is untouched).
> - Both projects were deployed with the Vercel CLI from the repo root (`vercel deploy --prod --project <name> --yes`). A `.vercelignore` at the repo root keeps `.env` out of CLI uploads.
> - Integrations (social OAuth, live WhatsApp, real AI providers, Ads) are **not configured yet**; the UI and `/health` label those states truthfully. See B8.

#### B1. Supabase database

1. Create a Supabase project (Mumbai / Singapore region is closest for India).
2. Open **Connect → ORMs → Prisma** and copy the two connection strings:
   - **`DATABASE_URL`** — **Transaction pooler**, port **6543**, with `?pgbouncer=true&connection_limit=1` appended. Used by the API at runtime (serverless functions open short-lived connections).
   - **`DIRECT_URL`** — **Session pooler / direct**, port **5432**. Used only by Prisma Migrate to apply schema changes.
3. If the database password contains special characters (`@`, `#`, `%`, `:` …), URL-encode them.
4. **Dedicated schema for a shared Supabase project (what production uses):** the project's `public` schema is already used by another app, so create an isolated schema and a non-superuser login role instead of writing into `public`:
   ```sql
   CREATE ROLE riteshe_app LOGIN PASSWORD '<strong-password>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
   CREATE SCHEMA riteshe;
   GRANT ALL ON SCHEMA riteshe TO riteshe_app;
   ```
   Point Prisma at that schema by appending `&schema=riteshe` (or `?schema=riteshe`) to both URLs. The pooler username becomes `riteshe_app.<project-ref>`.
   For a fresh, empty Supabase project the default `public` schema and `postgres` role are fine — just append `?schema=public`.
5. Security: the migrations enable **Row Level Security** on all 22 application tables (migration tracking table excluded) with no policies. Prisma connects as the table owner (`riteshe_app` or `postgres`), which bypasses RLS, so the app works normally, while `anon` / `authenticated` have neither `USAGE` on the `riteshe` schema nor any table privileges — the Supabase auto-generated REST API cannot read or write business data.

> Supabase free projects pause after ~1 week of inactivity; open the dashboard to resume.

#### B2. Apply migrations from your computer

Run this once against the Supabase database **before** the first API deploy (the schema stays in sync through migrations committed in `apps/api/prisma/migrations`):

```powershell
cd "C:\Users\Administrator\Documents\Default Project\riteshe-ai-marketing"
$env:DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-1-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1"
$env:DIRECT_URL="postgresql://postgres.<ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres"
npm run db:deploy
```

Expected: `Applying migration 20261222000000_init`, `Applying migration 20261223000000_enable_rls`, `All migrations have been successfully applied.`

If you are using the dedicated `riteshe` schema from B1, append `&schema=riteshe` to `DATABASE_URL` and `?schema=riteshe` to `DIRECT_URL` (as in production). If a previous failed migrate attempt left a stale advisory lock, terminate idle `riteshe_app` sessions or retry the deploy.

Do **not** run `npm run seed` against this database — it creates development users with the known password `Ritesh@2018`. Use the library-only import in B7 if you want the FMCG/Medical content library.

#### B3. Push the code to GitHub

`.env` is git-ignored; migration SQL files are intentionally tracked.

```bash
git init
git add .
git commit -m "Ritesh AI Marketing platform"
git branch -M main
git remote add origin https://github.com/<your-account>/riteshe-ai-marketing.git
git push -u origin main
```

Check `git status` / `git ls-files` before pushing and confirm `.env` is NOT listed.

#### B4. Deploy the API project on Vercel

1. Vercel Dashboard → **Add New → Project** → import the GitHub repo.
2. Project name: `riteshe-api`.
3. **Root Directory:** `apps/api`. Framework Preset should auto-detect **Express** (no `vercel.json` needed; `apps/api/src/app.ts` exports the Express app and skips `app.listen()` on Vercel). Leave **Include source files outside of the Root Directory in the Build Step** enabled (default) — the API imports shared schemas from `packages/shared`.
4. **Node.js Version: `26.x`** and **Function Region: `sin1` (Singapore)** if the database is in `ap-southeast-1`. Vercel rejects Node `20.x` as discontinued (December 2026), and cross-region functions↔Supabase calls add 2–5 s of latency per page (co-locating them brings requests down to ~0.2–0.6 s).
5. Add environment variables (Production, and Preview if you want previews):

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase transaction pooler URL (6543, `pgbouncer=true`) |
| `DIRECT_URL` | Supabase session pooler URL (5432) |
| `JWT_SECRET` | random ≥ 32 chars (see generator below) |
| `REFRESH_TOKEN_SECRET` | different random ≥ 32 chars |
| `ENCRYPTION_KEY` | random ≥ 32 chars — keep it stable; changing it invalidates stored OAuth tokens |
| `JWT_ACCESS_TTL` | `15m` (increase e.g. `12h` if the 15-minute re-login feels short) |
| `JWT_REFRESH_TTL` | `7d` |
| `FRONTEND_URL` | web URL from B5, e.g. `https://riteshe-web.vercel.app` (set now if you know it, else update + redeploy in B6) |
| `API_URL` | `https://riteshe-api.vercel.app` |
| `CORS_ORIGIN` | same as `FRONTEND_URL` |
| `OWNER_WHATSAPP_NUMBER` | `+919604919747` |
| `SESSION_COOKIE_SECURE` | `true` |
| `SESSION_COOKIE_SAME_SITE` | `lax` |
| `LOG_LEVEL` | `info` |
| `WHATSAPP_PROVIDER` | `twilio` (or `meta-whatsapp-business`) |
| `MOCK_WHATSAPP` | `true` until Twilio/Meta credentials are added (B8) |
| `MOCK_AI` | `true` until `NEMOTRON_API_KEY` is added (B8) |
| `MOCK_IMAGE` / `MOCK_VIDEO` / `MOCK_VOICEOVER` | `true` |
| `PASSWORD_RESET_RECOVERY_CODE` | optional but recommended: random ≥ 8 chars (e.g. `RTSH-XXXX-XXXX-XXXX-XXXX`) — lets the OWNER reset a forgotten password from `/forgot-password` without email; rotate by changing the env var |
| `PASSWORD_RESET_TTL_MINUTES` | `30` (validity of emailed reset links) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | optional: SMTP email delivery for password reset links (e.g. Gmail app password, Zoho, Brevo) |
| `RESEND_API_KEY` / `EMAIL_FROM` | optional alternative to SMTP: Resend API key + verified sender, e.g. `Ritesh Enterprises <no-reply@yourdomain>` — email delivery is reported as not configured until either SMTP or Resend is complete |

   Generate secrets (PowerShell or Node):

   ```powershell
   node -e "const c=require('crypto'); for (const k of ['JWT_SECRET','REFRESH_TOKEN_SECRET','ENCRYPTION_KEY']) console.log(k+'='+c.randomBytes(32).toString('hex'))"
   ```

   Notes:
   - Do **not** set `PORT` or `NODE_ENV` (Vercel provides them).
   - Do **not** set `REDIS_URL` (optional; without it `/health` reports `redis: "not-configured"`).
   - `prisma generate` runs automatically during install via `postinstall`.

6. **Deploy** and open `https://riteshe-api.vercel.app/health` → expect `{"status":"ok",...,"checks":{"database":"ok",...}}`.
   - **CLI deploy (no Git connection required):** run from the repository root with `.vercelignore` present (it excludes `.env`, `.next`, `dist`, `node_modules`):
     ```powershell
     vercel deploy --prod --project riteshe-api --yes --archive=tgz
     ```
     Verify first with `vercel deploy --dry --project riteshe-api --yes`: the file list must not contain `.env`.

#### B5. Deploy the Web project on Vercel

1. Vercel Dashboard → **Add New → Project** → import the **same** repo.
2. Project name: `riteshe-web`.
3. **Root Directory:** `apps/web`; Framework Preset: **Next.js**; **Node.js Version: `26.x`**; **Function Region: `sin1`**. Keep **Include source files outside of the Root Directory in the Build Step** enabled (default).
4. Environment variables (Production):

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://riteshe-api.vercel.app` (no trailing slash) |
| `NEXT_PUBLIC_OWNER_WHATSAPP` | `+919604919747` |

5. Deploy → open `https://riteshe-web.vercel.app`.
   - The browser calls the API on `NEXT_PUBLIC_API_URL`; `CORS_ORIGIN` on the API must equal this web origin exactly.
   - `NEXT_PUBLIC_*` values are baked in at build time — change them only by redeploying.
   - **CLI deploy:** `vercel deploy --prod --project riteshe-web --yes --archive=tgz` from the repository root.
   - Deploy order for first-time setups: **API first, then Web** (the Web build needs the API URL to exist).

#### B6. Connect the two projects

In the **riteshe-api** Vercel project → Settings → Environment Variables, set/update:

```
FRONTEND_URL = https://riteshe-web.vercel.app
CORS_ORIGIN  = https://riteshe-web.vercel.app
API_URL      = https://riteshe-api.vercel.app
```

Then **Deployments → ⋯ → Redeploy** the API. If you later attach custom domains, update these three values, `NEXT_PUBLIC_API_URL`, and redeploy both projects.

#### B7. First owner account, sign-in + password reset

1. Open the web app (use the **web** URL, e.g. `https://riteshe-web.vercel.app/login` — opening `/login` on the API host redirects to the web app too) → **Register**. On a fresh database the **first registered user becomes OWNER**; every later public registration becomes MARKETER. If registration says "Email already registered", the account exists — use **Sign in** or **Forgot password?** instead of registering again.
2. **Forgot password:** the login page links to `/forgot-password`. Email reset links are sent when SMTP or Resend is configured; the link opens `/reset-password?token=...` and is valid for `PASSWORD_RESET_TTL_MINUTES` (default 30) and single-use. If email is not configured, the OWNER can reset with `PASSWORD_RESET_RECOVERY_CODE` from the same page (owner role only). The page reports honestly when neither option is configured. Signed-in users can also change their password in **Settings → Password & Security**.
3. Never run the development seed on production. To import the shared FMCG/Medical library (9 topics, 42 DRAFT items) attributed to your existing owner account — without creating users, passwords, or leads:

   ```powershell
   $env:DATABASE_URL="<same Supabase pooler URL>"
   $env:DIRECT_URL="<same Supabase 5432 URL>"
   node apps/api/scripts/seed.js --library-only --owner-email=you@example.com
   ```

   The command is idempotent, leaves all content in DRAFT, and does not overwrite an existing business profile.

#### B8. Enable real integrations later

All of these are configured as **environment variables on the `riteshe-api` Vercel project** (Production + Preview), then the API is redeployed. The redirect URIs below are already present in the production API env so only the app credentials are missing.

- **Social OAuth — owner setup option in the app (no redeploy needed):** sign in as the OWNER → **Social → Setup & Keys → Facebook Page & Instagram — Meta App Setup** → paste the Meta App ID + App Secret → **Update Meta Credentials** → **Check Meta setup** runs a live check against Meta. In the Meta app you must add **App Domain** `riteshe-api.vercel.app` (App Settings → Basic → App Domains), add both exact callback URLs under Facebook Login for Business → Settings → Valid OAuth Redirect URIs (`.../api/social/oauth/facebook/callback` and `.../api/social/oauth/instagram/callback`), and enable the 5 permissions below; the Check button turns green only when Meta accepts the credentials and both redirect URIs. Credentials are encrypted at rest in the `IntegrationConfig` table (RLS enabled, migration `20261223010000_integration_config`); the Facebook Page & Instagram Connect buttons on `/social` become active immediately. Server env vars (`FACEBOOK_APP_ID`/`FACEBOOK_APP_SECRET`) still take precedence, and only the OWNER role can read setup status or save/remove credentials (App Secret is never returned by the API).
- **Graph API version:** all Meta calls (Facebook/Instagram OAuth + publishing, WhatsApp Cloud API, Meta Ads) use `META_GRAPH_API_VERSION` (default `v26.0`) — override it in Vercel if Meta retires that version.
- **Social OAuth — create one developer app per provider and register the exact callback URL:**
  - **YouTube:** Google Cloud project → enable *YouTube Data API v3* → OAuth consent screen (External) → Credentials → OAuth client ID (Web application). Authorized redirect URI: `https://riteshe-api.vercel.app/api/social/oauth/youtube/callback`. Scopes requested: `youtube.upload`, `youtube.readonly`. Set `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`.
  - **Facebook Page:** Meta for Developers → Business app → Facebook Login for Business. App Domain: `riteshe-api.vercel.app`. Valid OAuth redirect URI: `https://riteshe-api.vercel.app/api/social/oauth/facebook/callback`. Scopes requested: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`. Set `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` (and `META_APP_ID`, `META_APP_SECRET` for Ads/lead webhooks). App must be Live (or the connecting Facebook user must have an Admin/Developer/Tester role on the app).
  - **Instagram:** uses the same Meta app + Facebook Login. Add `https://riteshe-api.vercel.app/api/social/oauth/instagram/callback` as a valid OAuth redirect URI. Set `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` (or reuse the Facebook app values). The Instagram account must be a professional/business account linked to a Facebook Page.
  - **LinkedIn:** LinkedIn Developer → Create app → request *Sign In with LinkedIn using OpenID Connect* and *Share on LinkedIn* products. Authorized redirect URL: `https://riteshe-api.vercel.app/api/social/oauth/linkedin/callback`. Scopes requested: `openid profile w_member_social`. Set `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`.
  - **Current status:** none of the app IDs/secrets are set, so every platform reports `Not configured` on `/social` and the dashboard. App review may be required for production posting scopes (Meta/Instagram and LinkedIn `w_member_social`).
- **WhatsApp via Twilio** — set `MOCK_WHATSAPP=false`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM=whatsapp:+14155238886` (sandbox) or your approved sender. Join the Twilio Sandbox from the owner's phone (`join <sandbox-code>` sent to the sandbox number), and set the Twilio Sandbox inbound webhook URL to `https://riteshe-api.vercel.app/api/whatsapp/webhook` (HTTP POST). Owner replies `APPROVE`, `REJECT`, `MODIFY <notes>` are processed; numbers are normalized automatically. **Current status:** `MOCK_WHATSAPP=true`, no Twilio credentials — settings show "MOCK mode — not delivered".
- **WhatsApp via Meta Cloud API** — set `WHATSAPP_PROVIDER=meta-whatsapp-business`, `META_WHATSAPP_TOKEN`, `META_WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (already generated in production), and use `https://riteshe-api.vercel.app/api/whatsapp/webhook` as the callback URL (the GET verification handshake is implemented). Business-initiated messages outside the 24-hour customer service window need an approved template.
- **AI generation — Google Gemini (owner setup option in the app, no redeploy needed):** sign in as the OWNER → **Social → Connect & Setup → Setup & Keys** → paste a Google AI Studio API key in the **Google Gemini API Connection** card → **Save & Verify**. The key is stored encrypted in `IntegrationConfig` (provider `gemini`), is never returned by the API, and is checked live for the key, text model and image model. It powers both AI Generator text (`gemini-3.5-flash-lite` default) and Image & Video Studio native image generation (Nano Banana 2 / `gemini-3.1-flash-image` default, images stored in Postgres `MediaBlob`). Server env `GEMINI_API_KEY` remains a fallback when no key is saved in the UI; `GEMINI_TEXT_MODEL`, `GEMINI_IMAGE_MODEL` and `GEMINI_BASE_URL` are optional overrides. With no Gemini key the Text Generator stays in labeled `MOCK AI mode`; real Gemini errors (invalid key, API disabled, 429 billing/quota, model 404) are surfaced and never silently swapped for mock. Nemotron (`MOCK_AI=false`, `NEMOTRON_API_KEY`, `NEMOTRON_BASE_URL`, `NEMOTRON_MODEL`) is only used when no Gemini key is configured. Image/video/voiceover mock flags (`MOCK_IMAGE`, `MOCK_VIDEO`, `MOCK_VOICEOVER`) stay `true`.
- **Business Profile AI knowledge base (owner-edited in Settings, no redeploy needed):** **Settings → Business Profile** (`GET/PUT /api/settings/business-profile`, owner-only PUT; asset upload `POST /api/settings/business-profile/assets`; public `GET /api/settings/business-profile/assets/:id`). Stores business name, category, address, mobile, email, website, about, brand voice, CTA, logo, profile photo, segments, topics, FAQs, items (name/details/price/photo) and gallery photos. `buildBusinessKnowledgeText` injects all of it into every AI Generator prompt (Gemini / Nemotron / mock). Applied via additive migration `20261227000000_business_profile_ai_knowledge`. The AI Generator is prompt + optional attached document(s) (TXT/MD/CSV/JSON text is chunked into the prompt; PDF/images are sent to Gemini as `inlineData`, max 6 binary docs) and never auto-saves output into content.
- **Content media sources:** `POST /api/media/upload` accepts an optional `content_item_id`; without it the file is stored in the Media Library (`GET /api/media/library`) and can be attached later via `POST /api/media/:id/attach`. The content create/edit UI asks Media Library / computer upload / AI generate (plus external URL).
- **Ads** — Google Ads: `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_REFRESH_TOKEN`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`. Meta Ads: `META_APP_ID`, `META_APP_SECRET`, `META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID`. Keep `GOOGLE_ADS_REQUIRE_OWNER_APPROVAL=true` and `META_ADS_REQUIRE_OWNER_APPROVAL=true` so no campaign spend happens without owner approval. The `/ads` page labels both providers "not configured" and reports unconfigured accounts with HTTP 200 `{ configured: false, error }`.
- **Media storage (optional)** — Supabase Storage is S3-compatible: `STORAGE_PROVIDER=s3`, `S3_ENDPOINT=https://<project-ref>.supabase.co/storage/v1/s3`, `S3_REGION=<project-region>`, `S3_BUCKET=<bucket>`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (Project Settings → Storage → S3 access keys). `/health` reports `storage: "not-configured"` until this is set.

#### B9. Vercel troubleshooting

| Symptom | Fix |
|---|---|
| Runtime log `Invalid environment variables` | Missing/short secret: `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `ENCRYPTION_KEY` must each be ≥ 32 chars; `DATABASE_URL` must be a valid URL. |
| `Can't reach database server` / `Tenant or user not found` | Use the Supabase **pooler** host and username `postgres.<project-ref>`; URL-encode special characters in the password; make sure `?pgbouncer=true&connection_limit=1` is on the 6543 URL. |
| Browser CORS / network error | `CORS_ORIGIN` must exactly match the web origin (scheme + host, no trailing slash), and the API must be redeployed after changing it. |
| Web calls `localhost:4000` or fails on Vercel | `NEXT_PUBLIC_API_URL` was missing at build time — set it and redeploy the web project. |
| 401 and redirect to `/login` after some time | Access tokens last `JWT_ACCESS_TTL` (default 15m); log in again or raise the TTL. |
| Login says "Not found" / "DEPLOYMENT_NOT_FOUND" | You opened an old deployment URL or an API-host page. Use `https://riteshe-web.vercel.app/login`; legacy Vercel projects redirect there and API-host web paths (`/login`, `/forgot-password`, …) 302-redirect to the web app. |
| Register says "Email already registered" | Expected — the account already exists. Use **Sign in** or **Forgot password?** (the error alert links to both with the email prefilled). |
| Forgot password does not email a link | Email delivery is not configured yet (the page shows this honestly). Add complete SMTP vars (`SMTP_HOST/SMTP_USER/SMTP_PASS/SMTP_FROM`) or `RESEND_API_KEY` + `EMAIL_FROM` to `riteshe-api`, redeploy, then retry; or use the owner recovery code. |
| Recovery code reset says not enabled | Set `PASSWORD_RESET_RECOVERY_CODE` (≥ 8 chars) on the `riteshe-api` Vercel project and redeploy the API. |
| Build fails at `prisma generate` | Ensure the project's install runs workspace `postinstall` (do not disable lifecycle scripts). |
| `Found invalid or discontinued Node.js Version: "20.x"` | Vercel now requires Node `26.x`; set **Project Settings → General → Node.js Version** (or `PATCH /v9/projects/{id}` with `{"nodeVersion":"26.x"}`) and redeploy. |
| Pages take 2–5 s per request | Function region and database region differ. Put the Vercel projects and Supabase database in the same region (`sin1` for `ap-southeast-1`) and redeploy. |
| `.env` accidentally uploaded with CLI deploy | Vercel CLI ignores `.gitignore` and only honours `.vercelignore`. Keep the repo-root `.vercelignore` committed and run `vercel deploy --dry --project <name> --yes` to verify `.env` is absent before deploying. |
| `/ads` shows "not configured" without errors | Expected: unconfigured Ads providers return HTTP 200 `{ configured: false, error }`, and the UI labels them truthfully. |

### Option C: Kubernetes / Managed Platform

Deploy `apps/api/Dockerfile` and `apps/web/Dockerfile` separately to your container platform (AWS ECS, Google Cloud Run, Azure Container Apps, etc.).

Required environment variables (see [Environment Variables](#environment-variables)).

Required services:
- PostgreSQL database
- Redis (optional, for job queue)
- Object storage (S3 / R2 / MinIO)

---

## Environment Variables

All variables from `.env.example` must be set. Never commit `.env`.

### Critical Production Values

| Variable | Description | Required |
|----------|-------------|----------|
| `NODE_ENV` | Set to `production` | Yes |
| `PORT` | API port (default 4000) | No |
| `DATABASE_URL` | PostgreSQL connection string (Supabase: transaction pooler, port 6543, `?pgbouncer=true`) | Yes |
| `DIRECT_URL` | Non-pooled PostgreSQL URL for Prisma Migrate (Supabase: port 5432 or direct host) | Yes for migrations |
| `REDIS_URL` | Redis connection string | No (optional) |
| `JWT_SECRET` | 32+ random characters | Yes |
| `REFRESH_TOKEN_SECRET` | 32+ random characters | Yes |
| `ENCRYPTION_KEY` | 32+ hex characters | Yes |
| `FRONTEND_URL` | Frontend URL for CORS | Yes |
| `API_URL` | API URL | Yes |
| `SESSION_COOKIE_SECURE` | `true` in production | Yes |
| `SESSION_COOKIE_SAME_SITE` | `lax` or `strict` | No |

### Password Reset & Email (optional, honest unconfigured state)

| Variable | Description |
|----------|-------------|
| `PASSWORD_RESET_TTL_MINUTES` | Reset-link validity in minutes (default `30`) |
| `PASSWORD_RESET_RECOVERY_CODE` | Owner lockout recovery code (≥ 8 chars, env-only secret); enables the recovery-code form on `/forgot-password` for the OWNER role |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | SMTP delivery for password reset links (nodemailer; port 465 uses TLS, 587 uses STARTTLS) |
| `RESEND_API_KEY` / `EMAIL_FROM` | Resend HTTP API alternative to SMTP; emails are sent only when both are set (or `SMTP_FROM` is set) |

Password reset tokens are 256-bit random values; only their SHA-256 hash is stored on `User.passwordResetTokenHash` (with `passwordResetExpiresAt`), single-use, and cleared on any successful reset or password change. `/api/auth/password-reset/status` is public and only exposes whether email/recovery is configured.

### AI Services (Google Gemini + NVIDIA Nemotron)

The owner can save the Gemini key directly in **Social → Connect & Setup → Setup & Keys → Google Gemini API Connection** (encrypted in `IntegrationConfig` provider `gemini`; saved key takes priority over env). The env vars below are the server fallback / optional overrides.

| Variable | Description |
|----------|-------------|
| `GEMINI_API_KEY` | Google Gemini API key fallback (used only when no key is saved in Social → Setup & Keys) — powers both text and image generation |
| `GEMINI_BASE_URL` | Optional Gemini API base URL override (default `https://generativelanguage.googleapis.com`) |
| `GEMINI_TEXT_MODEL` | Optional default text model override (default `gemini-3.5-flash-lite`; unknown values fall back to default) |
| `GEMINI_IMAGE_MODEL` | Optional default image model override (default `gemini-3.1-flash-image`; unknown values fall back to default) |
| `NEMOTRON_API_KEY` | NVIDIA Nemotron API key (used only when no Gemini key is configured and `MOCK_AI=false`) |
| `NEMOTRON_BASE_URL` | Nemotron API base URL |
| `IMAGE_API_KEY` | Image generation API key |
| `VIDEO_API_KEY` | Video generation API key |
| `VOICEOVER_API_KEY` | Voiceover API key |

Gemini model availability changes on Google's side; the **Verify** button in the Gemini card (Social → Setup & Keys) checks the key plus the configured text and image models and reports model 404 / API-disabled / invalid-key errors honestly. Gemini text and image failures never silently fall back to Nemotron or mock output.

### WhatsApp (Twilio or Meta)

| Variable | Description |
|----------|-------------|
| `TWILIO_ACCOUNT_SID` | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token |
| `TWILIO_FROM` | WhatsApp sender number |
| `OWNER_WHATSAPP_NUMBER` | Owner's WhatsApp (E.164) |

### Social Media OAuth

| Variable | Description |
|----------|-------------|
| `YOUTUBE_CLIENT_ID/SECRET` | YouTube OAuth credentials |
| `FACEBOOK_APP_ID/SECRET` | Facebook OAuth credentials |
| `INSTAGRAM_APP_ID/SECRET` | Instagram OAuth credentials |
| `LINKEDIN_CLIENT_ID/SECRET` | LinkedIn OAuth credentials |

### Google Ads

| Variable | Description |
|----------|-------------|
| `GOOGLE_ADS_DEVELOPER_TOKEN` | Google Ads API developer token |
| `GOOGLE_ADS_CLIENT_ID/SECRET` | OAuth credentials |
| `GOOGLE_ADS_REFRESH_TOKEN` | OAuth refresh token |
| `GOOGLE_ADS_LOGIN_CUSTOMER_ID` | Google Ads customer ID |
| `GOOGLE_ADS_REQUIRE_OWNER_APPROVAL` | `true` (required) |

### Meta Ads

| Variable | Description |
|----------|-------------|
| `META_APP_ID/SECRET` | Meta App credentials |
| `META_ACCESS_TOKEN` | System user access token |
| `META_AD_ACCOUNT_ID` | Ad account ID |
| `META_ADS_REQUIRE_OWNER_APPROVAL` | `true` (required) |

---

## Health Checks

- **API:** `GET https://api.yourdomain.com/health`
  - Returns database, Redis, and storage connectivity status
  - Returns 200 if healthy, 503 if degraded
- **Web:** `GET https://yourdomain.com/`
  - Returns 200 if frontend is running

---

## Database Migrations

```bash
# Generate Prisma client
npm run db:generate

# Create new migration
npx prisma migrate dev --name <migration_name>

# Deploy migrations to production
npm run db:migrate

# Reset database (development only)
npm run prisma migrate reset
```

---

## CI/CD Pipeline

A GitHub Actions workflow is defined at `.github/workflows/ci-cd.yml`. It:

1. **Lint & Type Check** - Runs ESLint and TypeScript type checking
2. **Test** - Runs test suite against PostgreSQL and Redis services
3. **Build & Push** - Builds and pushes Docker images to GitHub Container Registry
4. **Deploy** - Deploys to staging environment

### Required Secrets

Configure these in your GitHub repository settings:

- `GITHUB_TOKEN` - Auto-provided by GitHub Actions

### Manual Deployment

```bash
# Build images
docker build -t riteshe-api -f apps/api/Dockerfile .
docker build -t riteshe-web -f apps/web/Dockerfile .

# Tag and push
docker tag riteshe-api ghcr.io/your-org/riteshe-ai-marketing-api:latest
docker tag riteshe-web ghcr.io/your-org/riteshe-ai-marketing-web:latest
docker push ghcr.io/your-org/riteshe-ai-marketing-api:latest
docker push ghcr.io/your-org/riteshe-ai-marketing-web:latest
```

---

## Security Checklist

- [ ] `.env` is NOT committed to version control (listed in `.gitignore`)
- [ ] `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `ENCRYPTION_KEY` are 32+ characters
- [ ] `SESSION_COOKIE_SECURE=true` in production
- [ ] `GOOGLE_ADS_REQUIRE_OWNER_APPROVAL=true`
- [ ] `META_ADS_REQUIRE_OWNER_APPROVAL=true`
- [ ] No API keys hardcoded in source code
- [ ] OAuth tokens encrypted at rest (AES-256-GCM)
- [ ] CORS restricted to known frontend origin
- [ ] Rate limiting enabled on all endpoints
- [ ] Audit logging enabled for paid ads and approval actions
- [ ] On Supabase: RLS enabled on all public tables (migration `20261223000000_enable_rls`)
- [ ] Development seed (`npm run seed`) never run on production; demo users/passwords absent

---

## Monitoring & Logging

- **Structured JSON logs** via Pino (stdout)
- **Secret redaction** - passwords, tokens, keys automatically redacted
- **Health endpoint** - `/health` with dependency checks
- **Audit logging** - all paid ads and approval actions logged

### Log Aggregation

Ship stdout logs to your log aggregator (ELK, Datadog, CloudWatch, etc.):

```bash
docker-compose logs -f api
```

---

## Rollback

```bash
# Revert to previous Docker image tag
docker-compose pull api web
docker-compose up -d

# Revert database (if migration was backward-compatible)
npx prisma migrate resolve --rolled-back <migration_name>
```

---

## Support

For issues or questions, contact the Ritesh Enterprises technical team.
