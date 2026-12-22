# Architecture Decisions

## Layered Architecture

```
Client (Next.js) → API Gateway (Node/Express) → Domain Services → Database + External APIs
```

Each domain service is isolated in `apps/api/src/modules/`:
- `auth/` — JWT, RBAC, sessions
- `content/` — CRUD, versioning, status machine
- `ai/` — Nemotron integration
- `media/` — image/video/thumbnail/voiceover/subtitle
- `approvals/` — WhatsApp send + decision handling
- `publishing/` — social platform publishing + retry
- `social/` — OAuth token store + refresh
- `google-ads/` — Google Ads API (approval-gated)
- `meta-ads/` — Meta Marketing API (approval-gated)
- `analytics/` — metrics aggregation + weekly report
- `jobs/` — background scheduler
- `webhooks/` — incoming provider webhooks

## Security Principles

1. **No secrets in source code** — all in `.env`, validated at startup via Zod
2. **No API keys in browser** — frontend calls `/api/*` routes only
3. **OAuth tokens encrypted at rest** — AES-256-GCM via `crypto` module
4. **Role-based access** — owner > admin > marketer > viewer
5. **Paid ads guardrails** — owner approval + audit log before any spend
6. **Approval-gated publishing** — only `approved` content publishes; approvals expire
7. **Real-file rule** — never claim media generated without a real file URL

## Database

- PostgreSQL 15+ with Prisma ORM
- UUID primary keys
- Soft deletes (`deleted_at`)
- Enum types for status fields
- Indexes on frequently queried columns (platform + date, status + run_at)

## Job Queue

- Primary: Bull with Redis
- Fallback: DB-backed queue (Prisma `Job` table) if Redis unavailable
- Retry: exponential backoff, max 3 attempts, dead-letter logging

## Media Storage

- Local dev: MinIO (S3-compatible) via Docker
- Production: AWS S3 or Cloudflare R2
- Signed URLs for private media; public URLs for published social media

## Authentication Flow

1. User logs in → JWT access token (15 min) + refresh token (7 days, rotated)
2. Access token in Authorization header for API calls
3. Refresh token in HttpOnly, SameSite cookie
4. RBAC middleware checks role per endpoint

## Error Handling

- Structured JSON logs (Pino) with secret redaction
- Global error handler returns generic messages in production
- Stack traces only in development
- Audit log for security-relevant actions
