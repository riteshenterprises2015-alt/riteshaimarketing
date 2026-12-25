-- Content -> WhatsApp approval -> scheduled publish workflow:
--   * attach a target URL to a content item
--   * snapshot what the owner was asked to approve on WhatsApp
--   * DB-backed uploaded image/video storage (works on Vercel without S3)
ALTER TABLE "ContentItem" ADD COLUMN "targetUrl" TEXT;

ALTER TABLE "Approval"
    ADD COLUMN "previewCaption" TEXT,
    ADD COLUMN "previewMediaUrl" TEXT,
    ADD COLUMN "previewMediaType" TEXT,
    ADD COLUMN "previewTargetUrl" TEXT,
    ADD COLUMN "previewPlatforms" JSONB;

ALTER TABLE "GeneratedMedia"
    ADD COLUMN "isUploaded" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "originalName" TEXT;

CREATE TABLE "MediaBlob" (
    "id" UUID NOT NULL,
    "mediaId" UUID NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MediaBlob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MediaBlob_mediaId_key" ON "MediaBlob"("mediaId");

ALTER TABLE "MediaBlob"
    ADD CONSTRAINT "MediaBlob_mediaId_fkey"
    FOREIGN KEY ("mediaId") REFERENCES "GeneratedMedia"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- Same RLS posture as every other application table: enabled, no policies.
ALTER TABLE "MediaBlob" ENABLE ROW LEVEL SECURITY;
