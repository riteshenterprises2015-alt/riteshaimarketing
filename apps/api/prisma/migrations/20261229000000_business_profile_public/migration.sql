-- Additive-only: public business website settings stored as JSON.
ALTER TABLE "BusinessProfile" ADD COLUMN IF NOT EXISTS "publicProfile" JSONB;
