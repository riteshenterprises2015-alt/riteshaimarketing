-- Scheduled publishing jobs store their due time + the exact owner approval that
-- authorized them, so the cron only publishes approved content when it is due.
ALTER TABLE "PublishedContent"
    ADD COLUMN "scheduledFor" TIMESTAMP(3),
    ADD COLUMN "approvalId" UUID,
    ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "PublishedContent_status_scheduledFor_idx"
    ON "PublishedContent"("status", "scheduledFor");
