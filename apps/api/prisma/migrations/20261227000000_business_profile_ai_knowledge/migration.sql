-- Business Profile AI knowledge base + uploaded business assets.
-- Additive migration: only adds nullable columns to BusinessProfile and creates
-- the new BusinessAsset table. Existing rows/data are untouched.

ALTER TABLE "BusinessProfile"
  ADD COLUMN "businessCategory" TEXT,
  ADD COLUMN "address" TEXT,
  ADD COLUMN "mobile" TEXT,
  ADD COLUMN "email" TEXT,
  ADD COLUMN "profilePhotoUrl" TEXT,
  ADD COLUMN "businessSegments" JSONB,
  ADD COLUMN "topics" JSONB,
  ADD COLUMN "faqs" JSONB,
  ADD COLUMN "items" JSONB,
  ADD COLUMN "photos" JSONB;

CREATE TABLE "BusinessAsset" (
  "id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "fileName" TEXT,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "data" BYTEA NOT NULL,
  "createdBy" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BusinessAsset_pkey" PRIMARY KEY ("id")
);

-- Match the app-wide RLS posture (no anon/authenticated PostgREST access; the
-- API connects through Prisma as table owner and bypasses RLS).
ALTER TABLE "BusinessAsset" ENABLE ROW LEVEL SECURITY;
