-- Enable Row Level Security (RLS) on every application table.
--
-- Why: on Supabase, tables in the public schema are reachable through the
-- auto-generated REST API using the anon/authenticated roles. With RLS enabled
-- and NO policies, those roles can read or write nothing.
--
-- The app itself connects through Prisma as the table owner / postgres role,
-- which bypasses RLS, so all API functionality keeps working unchanged.

ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BusinessProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContentTopic" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContentItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContentVersion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Approval" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GeneratedMedia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SocialAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InstagramAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MetaWebhookSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PublishedContent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlatformMetric" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GoogleAdsCampaign" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GoogleAdsKeyword" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MetaAdsCampaign" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AdsMetric" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Job" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WebhookEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Lead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LeadActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LeadSource" ENABLE ROW LEVEL SECURITY;
