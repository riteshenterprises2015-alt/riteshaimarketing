import { Router, Request, Response } from 'express';
import { timingSafeEqual } from 'crypto';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import { ApprovalFlowError } from '../../services/content-approval';
import { runScheduledPublishing } from '../../services/scheduled-publishing';

const router = Router();

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function providedCronSecret(req: Request): string {
  const auth = String(req.headers.authorization || '');
  const bearer = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (bearer) return bearer[1].trim();
  const header = req.headers['x-cron-secret'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  if (typeof req.query.secret === 'string' && req.query.secret.trim()) return req.query.secret.trim();
  return '';
}

/**
 * GET|POST /api/cron/scheduled-posts
 * Vercel Cron (or any external scheduler) calls this with `Authorization: Bearer
 * <CRON_SECRET>` (or `?secret=<CRON_SECRET>`).
 *
 * Scheduled content publishes automatically when due — no approval step.
 * Every run publishes due DRAFT (and legacy APPROVED) posts through each
 * creator's own active connected account.
 */
async function handleScheduledPosts(req: Request, res: Response) {
  const secret = env.CRON_SECRET;
  if (!secret) {
    return res.status(503).json({
      error:
        'CRON_SECRET is not configured on the API. Set CRON_SECRET in the API environment to enable the scheduled-publish cron.',
    });
  }

  const provided = providedCronSecret(req);
  if (!provided || !safeEqual(provided, secret)) {
    return res.status(401).json({ error: 'Unauthorized cron request' });
  }

  try {
    const summary = await runScheduledPublishing({ trigger: 'cron' });
    return res.json({ ok: true, ...summary });
  } catch (err: any) {
    if (err instanceof ApprovalFlowError) {
      if (err.statusCode === 409) {
        // Another trigger is already running; it will publish anything due.
        return res.json({ ok: true, skipped: err.message });
      }
      return res.status(err.statusCode).json({ ok: false, error: err.message });
    }
    logger.error({ error: err?.message }, 'Scheduled publishing cron failed');
    return res.status(500).json({ ok: false, error: err?.message || 'Cron run failed' });
  }
}

router.get('/scheduled-posts', handleScheduledPosts);
router.post('/scheduled-posts', handleScheduledPosts);

export default router;
