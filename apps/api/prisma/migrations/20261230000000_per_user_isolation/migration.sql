-- Additive-only: per-user ownership for business profiles and standalone media.
ALTER TABLE "BusinessProfile" ADD COLUMN IF NOT EXISTS "userId" UUID;
ALTER TABLE "GeneratedMedia" ADD COLUMN IF NOT EXISTS "createdBy" UUID;

CREATE UNIQUE INDEX IF NOT EXISTS "BusinessProfile_userId_key" ON "BusinessProfile"("userId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'BusinessProfile_userId_fkey'
  ) THEN
    ALTER TABLE "BusinessProfile"
      ADD CONSTRAINT "BusinessProfile_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'GeneratedMedia_createdBy_fkey'
  ) THEN
    ALTER TABLE "GeneratedMedia"
      ADD CONSTRAINT "GeneratedMedia_createdBy_fkey"
      FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
