# Ritesh Enterprises — AI Marketing Automation Platform

AI-powered marketing automation for **Ritesh Enterprises** — MargERP accounting and inventory software sales & service in India.

- **Live web app:** https://riteshe-web.vercel.app
- **Live API health:** https://riteshe-api.vercel.app/health
- **Production stack:** Vercel (web + API, Singapore region) + Supabase Postgres (schema `riteshe`, RLS enabled) — see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#option-b-vercel--supabase-recommended).

## Overview

This platform transforms your supplied business content (topics, customer problems, product features, segments, offers, content ideas) into marketing assets:

- Generates viral hooks, short video scripts, image prompts, captions, hashtags, YouTube titles/descriptions, Facebook/Instagram/LinkedIn posts
- Generates images and videos through integrated AI services (real files only — never fake claims)
- Sends content previews to your WhatsApp for approval (approve / reject / request modification)
- Publishes approved content to YouTube, Facebook, Instagram, LinkedIn
- Manages Google Ads and Meta Ads campaigns (owner approval required before any spend)
- Tracks marketing analytics and generates weekly reports

## Tech Stack

- **Frontend:** Next.js 14+ (App Router), TypeScript, Tailwind CSS, shadcn/ui
- **Backend:** Node.js, TypeScript, Express/Fastify, PostgreSQL, Prisma ORM
- **AI:** NVIDIA Nemotron 3.5 Lightning
- **Jobs:** Bull (Redis) or DB-backed queue
- **Storage:** AWS S3 / Cloudflare R2 / MinIO
- **Deploy:** Vercel (web + API) + Supabase Postgres — see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); Docker / any Node host also supported

## Repository Structure

```
riteshe-ai-marketing/
├── apps/
│   ├── web/                 # Next.js frontend
│   │   ├── app/
│   │   │   ├── (auth)/login
│   │   │   ├── dashboard/   # Marketing dashboard (live API stats)
│   │   │   ├── content/
│   │   │   │   ├── topics/          # Content Master: topics list + create
│   │   │   │   ├── items/           # Content Master: items list + create + detail
│   │   │   │   └── generate/        # AI Content Generator (Phase 2)
│   │   │   ├── approvals/           # WhatsApp Approval (Phase 5)
│   │   │   ├── media/               # Media Library (Phase 4)
│   │   │   ├── ads/                 # Ads Manager (Phase 6/7)
│   │   │   ├── analytics/           # Analytics (Phase 8)
│   │   │   └── settings/            # API keys, social OAuth, integrations
│   │   ├── components/        # shadcn/ui + custom
│   │   ├── lib/               # utils, validations (zod), api client
│   │   └── types/             # shared TS types
│   └── api/                 # Node.js backend
│       ├── src/
│       │   ├── config/        # env validation (zod), no keys in code
│       │   ├── db/            # prisma/migrations + raw pg
│       │   ├── lib/           # logger, db client, encryption
│       │   ├── middleware/    # auth (JWT/RBAC), validation
│       │   ├── modules/
│       │   │   ├── auth/              # JWT, RBAC, sessions
│       │   │   ├── content/           # CRUD, versions, status machine
│       │   │   ├── media/             # media library
│       │   │   ├── approvals/         # WhatsApp send + decision
│       │   │   ├── social/            # OAuth token store
│       │   │   ├── google-ads/        # Google Ads API
│       │   │   ├── meta-ads/          # Meta Marketing API
│       │   │   └── analytics/         # metrics + weekly report
│       │   └── app.ts             # server entry
│       ├── prisma/            # schema.prisma + migrations
│       ├── tests/             # unit + integration tests
│       └── Dockerfile
│       └── scripts/seed.js    # labeled MOCK seed data
├── packages/
│   └── shared/                # shared types, zod schemas, constants
├── infra/
│   └── docker-compose.yml     # local dev: api, web, postgres, redis, minio
├── docs/
│   ├── API_SETUP.md           # external API credentials & setup
│   ├── DEPLOYMENT.md          # build & deploy instructions
│   └── ARCHITECTURE.md        # architecture decisions
├── PLAN.md                    # full implementation plan
├── .env.example               # environment variable template
├── README.md                  # this file
├── package.json               # root workspace
└── tsconfig.json
```

## Getting Started

### Prerequisites

- Node.js >= 20 (v24 recommended)
- PostgreSQL database (local or hosted — Neon / Supabase / Railway)
- Git and Docker Desktop (recommended for containerized dev)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with your real values
```

For initial UI development, set all `MOCK_*=true` in `.env`. No real API credentials are required to start.

### 3. Set up the database

```bash
npm run db:migrate
npm run seed   # inserts labeled MOCK data for UI development
```

### 4. Run locally

```bash
npm run dev
```

- Frontend: http://localhost:3000
- Backend API: http://localhost:4000
- Health check: http://localhost:4000/health

### 5. Docker (when Docker is available)

```bash
docker-compose -f infra/docker-compose.yml up -d
```

## Development Phases

| Phase | Focus | Status |
|-------|-------|--------|
| 0 | Scaffolding, database, auth | ✅ Complete |
| 1 | Marketing dashboard + Content Master | ✅ Complete |
| 2 | AI Content Generator | ✅ Complete |
| 3 | Media Generation | ✅ Complete |
| 4 | WhatsApp Approval | ✅ Complete |
| 5 | Social Media Publishing | ✅ Complete |
| 6 | Google Ads | ✅ Complete |
| 7 | Meta Ads | ✅ Complete |
| 8 | Analytics + Weekly Report | ✅ Complete |
| 9 | Polish & Deploy | ✅ Complete |
| **10** | WhatsApp Approval + Meta Social Connect | ✅ Complete |
| **11** | Social Media Publishing (AI → WhatsApp Approval → Publish) | ✅ Complete |

See `PLAN.md` for the full roadmap.

## Security

- No API keys in source code — all secrets in `.env`
- `.env` is gitignored; `.env.example` is committed with placeholder names
- OAuth tokens encrypted at rest
- Paid ads require explicit owner approval + audit log before any spend
- Role-based access control (owner / admin / marketer / viewer)

## License

Private — Ritesh Enterprises
