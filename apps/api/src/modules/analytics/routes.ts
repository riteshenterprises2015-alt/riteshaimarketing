import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { analyticsService } from '../../services/analytics';
import { whatsAppService } from '../../services/whatsapp';
import { logger } from '../../lib/logger';

const formatNumber = (n: number) => n.toLocaleString();
const formatCurrency = (cents: number) => `₹${(cents / 100).toLocaleString()}`;

const router = Router();

// ============================================================================
// Analytics — Summary
// ============================================================================

router.get(
  '/summary',
  authenticate,
  async (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    const summary = await analyticsService.getSummary({ userId });
    res.json(summary);
  }
);

// ============================================================================
// Analytics — Platform Comparison
// ============================================================================

router.get(
  '/platform-comparison',
  authenticate,
  async (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    const comparison = await analyticsService.getPlatformComparison({ userId });
    res.json({ comparison, count: comparison.length });
  }
);

// ============================================================================
// Analytics — Topic Performance
// ============================================================================

router.get(
  '/topics',
  authenticate,
  async (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    const topics = await analyticsService.getTopicPerformance({ userId });
    res.json({ topics, count: topics.length });
  }
);

// ============================================================================
// Analytics — Weekly Report
// ============================================================================

router.get(
  '/weekly-report',
  authenticate,
  async (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    const report = await analyticsService.getWeeklyReport(userId);
    res.json(report);
  }
);

// ============================================================================
// Analytics — Post-wise performance (live FB/IG posts + latest metrics)
// ============================================================================

router.get(
  '/post-wise',
  authenticate,
  async (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    const data = await analyticsService.getPostWisePerformance(userId);
    res.json(data);
  }
);

// ============================================================================
// Analytics — Metrics Sync (real Meta Graph insights, read-only)
// ============================================================================

router.post(
  '/sync-metrics',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  async (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    logger.info({ action: 'metrics_sync', userId }, 'Manual metrics sync triggered');
    try {
      // Syncs ONLY the signed-in user's own connected accounts / posts.
      const result = await analyticsService.syncPublishedMetrics(userId);
      await db.auditLog
        .create({
          data: {
            userId,
            action: 'analytics_metrics_sync',
            resourceType: 'analytics',
            resourceId: randomUUID(),
            details: {
              syncedAt: result.syncedAt,
              ok: result.ok,
              synced: result.synced,
              postsProcessed: result.postsProcessed,
              postsSucceeded: result.postsSucceeded,
              postsFailed: result.postsFailed,
              errorCount: Array.isArray(result.errors) ? result.errors.length : 0,
            },
          },
        })
        .catch((err: any) => logger.warn({ error: err?.message }, 'Could not write metrics sync audit log'));
      res.json(result);
    } catch (err: any) {
      logger.error({ err }, 'Metrics sync failed');
      res.status(502).json({
        ok: false,
        synced: false,
        syncedAt: new Date().toISOString(),
        postsProcessed: 0,
        postsSucceeded: 0,
        postsFailed: 0,
        accounts: [],
        results: [],
        errors: [],
        message: err?.message || 'Metrics sync failed',
        error: err?.message || 'Metrics sync failed',
      });
    }
  }
);

// ============================================================================
// Analytics — Send Weekly Report via WhatsApp
// ============================================================================

router.post(
  '/send-weekly-report',
  authenticate,
  authorize('owner', 'admin'),
  async (req: Request, res: Response) => {
    try {
      const report = await analyticsService.getWeeklyReport(
        (req as AuthenticatedRequest).user!.id
      );

      const message = [
        `*📊 Weekly Marketing Report*`,
        `*Period:* ${report.period.startDate.slice(0, 10)} to ${report.period.endDate.slice(0, 10)}`,
        ``,
        `*📈 Key Metrics:*`,
        `• Views: ${formatNumber(report.summary.views)}`,
        `• Reach: ${formatNumber(report.summary.reach)}`,
        `• Engagement: ${formatNumber(report.summary.engagement)}`,
        `• CTR: ${report.summary.ctr.toFixed(1)}%`,
        `• Ad Spend: ${formatCurrency(report.summary.adSpendCents)}`,
        `• Conversions: ${report.summary.conversions}`,
        `• Cost per Lead: ${formatCurrency(report.summary.cplCents)}`,
        ``,
        `*📝 Published This Week:* ${report.publishedThisWeek}`,
        ``,
        `*🏆 Best Performing Topics:*`,
        report.bestPerformingTopics
          .slice(0, 3)
          .map((t, i) => `• ${t.topicTitle}: ${formatNumber(t.totalViews)} views`)
          .join('\n') || '• No topic data yet',
        ``,
        `*📋 Platform Comparison:*`,
        report.platformComparison
          .slice(0, 3)
          .map((p) => `• ${p.platform}: ${formatNumber(p.views)} views`)
          .join('\n') || '• No platform data yet',
        ``,
        `_Generated: ${new Date(report.generatedAt).toLocaleString()}_`,
      ].join('\n');

      const ownerNumber = process.env.OWNER_WHATSAPP_NUMBER || '';
      if (!ownerNumber) {
        return res.status(400).json({
          sent: false,
          error: 'Owner WhatsApp number not configured (OWNER_WHATSAPP_NUMBER)',
        });
      }

      const result = await whatsAppService.sendTextMessage(ownerNumber, message);
      if (!result.success) {
        return res.status(502).json({ sent: false, error: result.error || 'Failed to send WhatsApp message' });
      }

      await db.auditLog.create({
        data: {
          userId: (req as AuthenticatedRequest).user!.id,
          action: 'analytics_weekly_report_sent',
          resourceType: 'analytics',
          resourceId: randomUUID(),
          details: { sentVia: 'whatsapp', to: ownerNumber, mock: result.mock === true, messageSid: result.messageSid },
        },
      });

      res.json({
        sent: true,
        mock: result.mock === true,
        message: result.mock
          ? 'Weekly report simulated in MOCK WhatsApp mode (not delivered to a real phone).'
          : 'Weekly report sent via WhatsApp',
        sentAt: new Date().toISOString(),
      });
    } catch (err: any) {
      logger.error({ err }, 'Failed to send weekly report');
      res.status(500).json({
        sent: false,
        error: err.message || 'Failed to send weekly report',
      });
    }
  }
);

export default router;
