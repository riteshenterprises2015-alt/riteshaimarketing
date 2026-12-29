-- Additive-only performance indexes for hot dashboard/content/order queries.
-- No table, column or existing index is modified or dropped.

-- Login records, activity feed, auto-publish heartbeat/history.
CREATE INDEX IF NOT EXISTS "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt" DESC);

-- Scheduled-publish due scan, per-user content lists and dashboard counts.
CREATE INDEX IF NOT EXISTS "ContentItem_status_scheduledFor_idx" ON "ContentItem"("status", "scheduledFor");
CREATE INDEX IF NOT EXISTS "ContentItem_createdBy_updatedAt_idx" ON "ContentItem"("createdBy", "updatedAt" DESC);
CREATE INDEX IF NOT EXISTS "ContentItem_createdBy_status_idx" ON "ContentItem"("createdBy", "status");

-- Media lookups per content item.
CREATE INDEX IF NOT EXISTS "GeneratedMedia_contentItemId_status_idx" ON "GeneratedMedia"("contentItemId", "status");

-- Publish idempotency / retry counts and recent published lists.
CREATE INDEX IF NOT EXISTS "PublishedContent_item_version_platform_idx" ON "PublishedContent"("contentItemId", "contentVersionId", "platform");
CREATE INDEX IF NOT EXISTS "PublishedContent_status_publishedAt_idx" ON "PublishedContent"("status", "publishedAt" DESC);

-- Creator's own connected account lookup.
CREATE INDEX IF NOT EXISTS "SocialAccount_userId_platform_isActive_idx" ON "SocialAccount"("userId", "platform", "isActive");

-- Admin dashboard order list.
CREATE INDEX IF NOT EXISTS "orders_createdAt_idx" ON "orders"("createdAt" DESC);
