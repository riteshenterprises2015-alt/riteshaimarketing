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

#### B1. Supabase database

1. Create a Supabase project (Mumbai / Singapore region is closest for India).
2. Open **Connect → ORMs → Prisma** and copy the two connection strings:
   - **`DATABASE_URL`** — **Transaction pooler**, port **6543**, with `?pgbouncer=true&connection_limit=1` appended. Used by the API at runtime (serverless functions open short-lived connections).
   - **`DIRECT_URL`** — **Session pooler / direct**, port **5432**. Used only by Prisma Migrate to apply schema changes.
3. If the database password contains special characters (`@`, `#`, `%`, `:` …), URL-encode them.
4. Security: the migrations enable **Row Level Security** on all 22 application tables (with no policies). Prisma connects as the table owner / `postgres` role and bypasses RLS, so the app works normally, while the Supabase auto-generated REST API (anon/authenticated keys) cannot read or write any business data.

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
4. Node.js version: **20.x** or **22.x**.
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

   Generate secrets (PowerShell or Node):

   ```powershell
   node -e "const c=require('crypto'); for (const k of ['JWT_SECRET','REFRESH_TOKEN_SECRET','ENCRYPTION_KEY']) console.log(k+'='+c.randomBytes(32).toString('hex'))"
   ```

   Notes:
   - Do **not** set `PORT` or `NODE_ENV` (Vercel provides them).
   - Do **not** set `REDIS_URL` (optional; without it `/health` reports `redis: "not-configured"`).
   - `prisma generate` runs automatically during install via `postinstall`.

6. **Deploy** and open `https://riteshe-api.vercel.app/health` → expect `{"status":"ok",...,"checks":{"database":"ok",...}}`.

#### B5. Deploy the Web project on Vercel

1. Vercel Dashboard → **Add New → Project** → import the **same** repo.
2. Project name: `riteshe-web`.
3. **Root Directory:** `apps/web`; Framework Preset: **Next.js**. Keep **Include source files outside of the Root Directory in the Build Step** enabled (default).
4. Environment variables (Production):

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://riteshe-api.vercel.app` (no trailing slash) |
| `NEXT_PUBLIC_OWNER_WHATSAPP` | `+919604919747` |

5. Deploy → open `https://riteshe-web.vercel.app`.
   - The browser calls the API on `NEXT_PUBLIC_API_URL`; `CORS_ORIGIN` on the API must equal this web origin exactly.
   - `NEXT_PUBLIC_*` values are baked in at build time — change them only by redeploying.

#### B6. Connect the two projects

In the **riteshe-api** Vercel project → Settings → Environment Variables, set/update:

```
FRONTEND_URL = https://riteshe-web.vercel.app
CORS_ORIGIN  = https://riteshe-web.vercel.app
API_URL      = https://riteshe-api.vercel.app
```

Then **Deployments → ⋯ → Redeploy** the API. If you later attach custom domains, update these three values, `NEXT_PUBLIC_API_URL`, and redeploy both projects.

#### B7. First owner account + content library

1. Open the web URL → **Register**. On a fresh database the **first registered user becomes OWNER**; every later public registration becomes MARKETER.
2. Never run the development seed on production. To import the shared FMCG/Medical library (9 topics, 42 DRAFT items) attributed to your existing owner account — without creating users, passwords, or leads:

   ```powershell
   $env:DATABASE_URL="<same Supabase pooler URL>"
   $env:DIRECT_URL="<same Supabase 5432 URL>"
   node apps/api/scripts/seed.js --library-only --owner-email=you@example.com
   ```

   The command is idempotent, leaves all content in DRAFT, and does not overwrite an existing business profile.

#### B8. Enable real integrations later

Add/change these variables on the **riteshe-api** Vercel project and redeploy:

- **Social OAuth** — register these exact redirect URIs in each provider's developer console:
  `https://riteshe-api.vercel.app/api/social/oauth/<facebook|instagram|youtube|linkedin>/callback`
  Then set `FACEBOOK_APP_ID/SECRET`, `INSTAGRAM_APP_ID/SECRET` (or reuse the Facebook app), `YOUTUBE_CLIENT_ID/SECRET`, `LINKEDIN_CLIENT_ID/SECRET`, and the four `*_REDIRECT_URI` values.
- **WhatsApp via Twilio** — set `MOCK_WHATSAPP=false`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM=whatsapp:+14155238886` (sandbox) or your approved sender. Join the Twilio Sandbox from the owner's phone (`join <sandbox-code>` sent to the sandbox number), and set the Twilio Sandbox inbound webhook URL to `https://riteshe-api.vercel.app/api/whatsapp/webhook` (HTTP POST). Owner replies `APPROVE`, `REJECT`, `MODIFY <notes>` are processed; numbers are normalized automatically.
- **WhatsApp via Meta Cloud API** — set `WHATSAPP_PROVIDER=meta-whatsapp-business`, `META_WHATSAPP_TOKEN`, `META_WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, and use `https://riteshe-api.vercel.app/api/whatsapp/webhook` as the callback URL (the GET verification handshake is implemented). Business-initiated messages outside the 24-hour customer service window need an approved template.
- **AI generation** — `MOCK_AI=false`, `NEMOTRON_API_KEY`, `NEMOTRON_BASE_URL`, `NEMOTRON_MODEL`.
- **Media storage (optional)** — Supabase Storage is S3-compatible: `STORAGE_PROVIDER=s3`, `S3_ENDPOINT=https://<project-ref>.supabase.co/storage/v1/s3`, `S3_REGION=<project-region>`, `S3_BUCKET=<bucket>`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (Project Settings → Storage → S3 access keys).

#### B9. Vercel troubleshooting

| Symptom | Fix |
|---|---|
| Runtime log `Invalid environment variables` | Missing/short secret: `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `ENCRYPTION_KEY` must each be ≥ 32 chars; `DATABASE_URL` must be a valid URL. |
| `Can't reach database server` / `Tenant or user not found` | Use the Supabase **pooler** host and username `postgres.<project-ref>`; URL-encode special characters in the password; make sure `?pgbouncer=true&connection_limit=1` is on the 6543 URL. |
| Browser CORS / network error | `CORS_ORIGIN` must exactly match the web origin (scheme + host, no trailing slash), and the API must be redeployed after changing it. |
| Web calls `localhost:4000` or fails on Vercel | `NEXT_PUBLIC_API_URL` was missing at build time — set it and redeploy the web project. |
| 401 and redirect to `/login` after some time | Access tokens last `JWT_ACCESS_TTL` (default 15m); log in again or raise the TTL. |
| Build fails at `prisma generate` | Ensure the project's install runs workspace `postinstall` (do not disable lifecycle scripts). |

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

### AI Services (set `MOCK_AI=false` for real)

| Variable | Description |
|----------|-------------|
| `NEMOTRON_API_KEY` | NVIDIA Nemotron API key |
| `NEMOTRON_BASE_URL` | Nemotron API base URL |
| `IMAGE_API_KEY` | Image generation API key |
| `VIDEO_API_KEY` | Video generation API key |
| `VOICEOVER_API_KEY` | Voiceover API key |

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
