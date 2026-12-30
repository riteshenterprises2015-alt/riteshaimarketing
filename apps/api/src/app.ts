import './lib/express-async';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config';
import { logger } from './lib/logger';
import { db } from './lib/db';

import authRoutes from './modules/auth';
import contentRoutes from './modules/content';
import mediaRoutes from './modules/media';
import approvalRoutes from './modules/approvals';
import adsRoutes from './modules/ads';
import analyticsRoutes from './modules/analytics';
import aiRoutes from './modules/ai';
import whatsappRoutes from './modules/whatsapp';
import socialPublishingRoutes from './modules/social-publishing';
import settingsRoutes from './modules/settings';
import businessProfileRoutes from './modules/settings/business-profile';
import publishControlRoutes from './modules/social-publishing/publish-control';
import leadsRoutes from './modules/leads/routes';
import cronRoutes from './modules/cron/routes';
import adminRoutes from './modules/admin';
import catalogPublicRoutes from './modules/catalog/public-routes';
import ordersRoutes from './modules/orders/routes';
import activityRoutes from './modules/activity/routes';
import dealsMastersRoutes from './modules/deals/masters-routes';
import outletsRoutes from './modules/deals/outlets-routes';
import dealsRoutes from './modules/deals/deals-routes';
import stockRoutes from './modules/deals/stock-routes';
import staffPortalRoutes from './modules/deals/staff-portal-routes';

const app = express();

// Trust proxy (for rate limiting IP detection behind load balancers)
app.set('trust proxy', 1);

// Security headers
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false,
  })
);

// CORS — restrict to known frontend origin
app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Body parsing. Capture the raw JSON body for WhatsApp webhook requests so
// Meta's X-Hub-Signature-256 can be verified against the exact bytes.
app.use(
  express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      if (String(req.originalUrl || '').startsWith('/api/whatsapp/webhook')) {
        req.rawBody = buf;
      }
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// Rate limiting
const globalLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 120, // 120 requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});
app.use(globalLimiter);

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info({
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      durationMs: duration,
      ip: req.ip,
    });
  });
  next();
});

// Health check endpoint
app.get('/health', async (_req, res) => {
  const checks: Record<string, string> = {};
  let healthy = true;

  // Database connectivity check
  try {
    await db.$queryRaw`SELECT 1`;
    checks.database = 'ok';
  } catch {
    checks.database = 'error';
    healthy = false;
  }

  // Redis connectivity check (optional)
  try {
    if (process.env.REDIS_URL) {
      const { createClient } = await import('redis');
      const client = createClient({ url: process.env.REDIS_URL });
      await client.connect();
      await client.ping();
      await client.disconnect();
      checks.redis = 'ok';
    } else {
      checks.redis = 'not-configured';
    }
  } catch {
    // Redis is an optional dependency (caching/rate limiting). Do not mark the API unhealthy.
    checks.redis = 'unavailable (optional)';
  }

  // Storage check
  checks.storage = process.env.STORAGE_PROVIDER || 'not-configured';

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    service: 'riteshe-ai-marketing-api',
    env: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    checks,
  });
});

// Mount API routers
app.use('/api', authRoutes);
app.use('/api', contentRoutes);
app.use('/api', mediaRoutes);
app.use('/api', approvalRoutes);
// NOTE: the old stub modules/social router is intentionally NOT mounted — it had an
// unscoped /social/accounts route that shadowed the real per-user implementation.
app.use('/api', adsRoutes);
app.use('/api', analyticsRoutes);
app.use('/api', aiRoutes);
app.use('/api', whatsappRoutes);
app.use('/api', socialPublishingRoutes);
app.use('/api', settingsRoutes);
app.use('/api', businessProfileRoutes);
app.use('/api', catalogPublicRoutes);
app.use('/api', ordersRoutes);
app.use('/api', activityRoutes);
app.use('/api', dealsMastersRoutes);
app.use('/api', outletsRoutes);
app.use('/api', dealsRoutes);
app.use('/api', stockRoutes);
app.use('/api/staff-portal', staffPortalRoutes);
app.use('/api', publishControlRoutes);
app.use('/api', leadsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/cron', cronRoutes);

// Root endpoint
app.get('/', (_req, res) => {
  res.status(200).json({
    name: 'Ritesh AI Marketing API',
    version: '0.1.0',
    status: 'running',
    routes: [
      'GET /health',
      'POST /api/auth/login',
      'POST /api/auth/register',
      'POST /api/auth/refresh',
      'POST /api/auth/logout',
      'GET /api/auth/password-reset/status',
      'POST /api/auth/forgot-password',
      'POST /api/auth/reset-password',
      'POST /api/auth/reset-password/recovery',
      'POST /api/auth/change-password',
      'GET /api/admin/login-records',
      'GET /api/content/topics',
      'POST /api/content/topics',
      'GET /api/content/items',
      'POST /api/content/items',
      'GET /api/content/items/:id',
      'PATCH /api/content/items/:id',
      'POST /api/content/items/:id/versions',
      'POST /api/content/items/:id/schedule',
      'POST /api/content/schedule',
      'GET /api/content/dashboard-stats',
      'GET /api/content/recent',
      'GET /api/media/library',
      'POST /api/media/generate',
      'POST /api/media/upload',
      'GET /api/media/public/:id',
      'GET /api/media/:id',
      'POST /api/media/:id/regenerate',
      'DELETE /api/media/:id',
      'GET /api/approvals/pending',
      'POST /api/approvals/decide',
      'GET /api/social/accounts',
      'GET /api/social/oauth/:platform',
      'GET /api/social/oauth/:platform/callback',
      'GET /api/ai/status',
      'POST /api/ai/generate',
      'GET /api/settings/business-profile',
      'PUT /api/settings/business-profile',
      'GET /api/settings/business-profile/products',
      'PUT /api/settings/business-profile/products',
      'GET /api/public/business-profile/:slug',
      'POST /api/settings/business-profile/assets',
      'GET /api/settings/business-profile/assets/:id',
      'GET /api/settings/integrations',
      'PUT /api/settings/integrations/meta',
      'POST /api/settings/integrations/meta/verify',
      'DELETE /api/settings/integrations/meta',
      'POST /api/social/accounts/:id/test',
      'GET /api/social/published',
      'POST /api/social/publish',
      'DELETE /api/social/accounts/:id',
      'GET /api/ads/google/campaigns',
      'POST /api/ads/google/campaigns',
      'PATCH /api/ads/google/campaigns/:id',
      'POST /api/ads/google/campaigns/:id/approve',
      'GET /api/ads/google/keywords/research',
      'POST /api/ads/google/ad-copy/generate',
      'POST /api/ads/google/budget/recommend',
      'POST /api/ads/google/landing-pages/suggest',
      'POST /api/ads/google/conversion-tracking/setup',
      'GET /api/ads/google/performance',
      'GET /api/ads/meta/campaigns',
      'POST /api/ads/meta/campaigns',
      'PATCH /api/ads/meta/campaigns/:id',
      'POST /api/ads/meta/campaigns/:id/approve',
      'GET /api/ads/meta/account',
      'POST /api/ads/meta/audiences/suggest',
      'POST /api/ads/meta/creatives/suggest',
      'POST /api/ads/meta/budget/recommend',
      'GET /api/ads/meta/performance',
      'GET /api/analytics/summary',
      'GET /api/analytics/platform-comparison',
      'GET /api/analytics/topics',
      'GET /api/analytics/weekly-report',
      'POST /api/analytics/sync-metrics',
      'POST /api/analytics/send-weekly-report',
      'GET /api/whatsapp/status',
      'POST /api/whatsapp/send-for-approval',
      'GET /api/whatsapp/approvals',
      'POST /api/whatsapp/webhook',
      'GET /api/leads',
      'POST /api/leads',
      'GET /api/leads/stats',
      'GET /api/leads/:id',
      'PATCH /api/leads/:id',
      'DELETE /api/leads/:id',
      'GET /api/leads/:leadId/activities',
      'POST /api/leads/:leadId/activities',
      'POST /api/leads/:leadId/suggest-response',
      'POST /api/leads/:leadId/activities/:activityId/approve-send',
      'GET|POST /api/cron/scheduled-posts',
    ],
  });
});

// Friendly safety net: if a web page path is opened on the API host
// (e.g. https://riteshe-api.vercel.app/login), send the browser to the web app
// instead of showing a confusing JSON 404. Preserves path + query string.
const WEB_PAGE_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/dashboard',
  '/settings',
  '/social',
  '/content',
  '/media',
  '/approvals',
  '/leads',
  '/analytics',
  '/ads',
  '/admin',
];
const frontendBase = env.FRONTEND_URL.replace(/\/$/, '');
for (const pagePath of WEB_PAGE_PATHS) {
  app.get(pagePath, (req, res) => {
    const queryIndex = req.originalUrl.indexOf('?');
    const query = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : '';
    res.redirect(302, `${frontendBase}${pagePath}${query}`);
  });
}

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
app.use((err: any, _req: any, res: any, _next: any) => {
  logger.error(err);
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    error: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
  });
});

// Start server for local / long-running hosts.
// On Vercel the Express app is detected through the default export and run
// as a single Function; binding a port there is unnecessary.
if (!process.env.VERCEL) {
  const PORT = env.PORT || 4000;
  app.listen(PORT, () => {
    logger.info({ port: PORT }, `Server running on http://localhost:${PORT}`);
  });
}

export default app;
