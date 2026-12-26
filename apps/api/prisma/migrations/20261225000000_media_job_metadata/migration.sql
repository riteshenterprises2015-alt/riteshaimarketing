-- Async AI media generation jobs need to remember the fal.ai model, prompt,
-- request id and queue status/response URLs between requests.
ALTER TABLE "GeneratedMedia" ADD COLUMN "metadata" JSONB;
