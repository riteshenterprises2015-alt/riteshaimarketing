-- Owner-managed integration credentials (e.g. Meta App ID + encrypted App Secret
-- for Facebook Page + Instagram). Kept separate from env vars, which still win.
CREATE TABLE "IntegrationConfig" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "appSecretEncrypted" TEXT NOT NULL,
    "updatedBy" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationConfig_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "IntegrationConfig_provider_key" ON "IntegrationConfig"("provider");

-- Same RLS posture as every other application table: enabled, no policies.
-- Prisma connects as the table owner (riteshe_app) so the API keeps working,
-- while Supabase's anon/authenticated roles cannot reach this table at all.
ALTER TABLE "IntegrationConfig" ENABLE ROW LEVEL SECURITY;
