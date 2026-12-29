import { describe, it, expect, vi, beforeEach } from 'vitest';

const { dbMock, whatsAppMock, integrationsMock, approvalMock, publishingMock } = vi.hoisted(() => ({
  dbMock: {
    auditLog: { deleteMany: vi.fn(), create: vi.fn(), upsert: vi.fn(), findUnique: vi.fn() },
    contentItem: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    contentVersion: { create: vi.fn(), findFirst: vi.fn() },
    generatedMedia: { count: vi.fn() },
    publishedContent: { findFirst: vi.fn(), count: vi.fn() },
    socialAccount: { findFirst: vi.fn() },
  },
  whatsAppMock: { expireStaleApprovals: vi.fn() },
  integrationsMock: { readWhatsAppApprovalMode: vi.fn() },
  approvalMock: {
    requestContentApproval: vi.fn(),
    invalidateContentApproval: vi.fn(),
    validateApprovalForPublish: vi.fn(),
    socialPlatformsOf: vi.fn((value: any) =>
      Array.isArray(value) ? value.map((p: any) => String(p).toLowerCase()) : []
    ),
  },
  publishingMock: { publish: vi.fn() },
}));

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/config', () => ({ env: { SCHEDULED_APPROVAL_LEAD_HOURS: 24 } }));
vi.mock('../src/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('../src/services/whatsapp', () => ({ whatsAppService: whatsAppMock }));
vi.mock('../src/services/integrations', () => integrationsMock);
vi.mock('../src/services/content-approval', () => ({
  ...approvalMock,
  ApprovalFlowError: class ApprovalFlowError extends Error {
    statusCode: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
}));
vi.mock('../src/services/social-publishing', () => ({ socialPublishingService: publishingMock }));

import { runScheduledPublishing } from '../src/services/scheduled-publishing';

const NOW = new Date('2026-12-27T10:00:00.000Z');

function dueItem(overrides: Record<string, any> = {}) {
  return {
    id: 'item-draft-1',
    title: 'Scheduled post',
    createdBy: 'user-1',
    status: 'DRAFT',
    scheduledFor: new Date(NOW.getTime() - 60 * 1000),
    targetPlatforms: ['facebook'],
    approvedVersionId: null,
    versions: [
      { id: 'ver-2', versionNumber: 2, caption: 'Latest caption' },
      { id: 'ver-1', versionNumber: 1, caption: 'Old caption' },
    ],
    ...overrides,
  };
}

const ownAccount = { id: 'acct-1', userId: 'user-1', platform: 'facebook', isActive: true };

describe('runScheduledPublishing — direct auto-publish (no approval)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.auditLog.create.mockResolvedValue({});
    dbMock.auditLog.upsert.mockResolvedValue({});
    dbMock.auditLog.deleteMany.mockResolvedValue({ count: 0 });
    whatsAppMock.expireStaleApprovals.mockResolvedValue(0);
    dbMock.contentItem.findMany.mockResolvedValue([]);
    dbMock.contentVersion.create.mockResolvedValue({ id: 'ver-new', versionNumber: 1 });
    dbMock.contentVersion.findFirst.mockResolvedValue(null);
    dbMock.generatedMedia.count.mockResolvedValue(0);
    dbMock.publishedContent.findFirst.mockResolvedValue(null);
    dbMock.publishedContent.count.mockResolvedValue(0);
    dbMock.socialAccount.findFirst.mockResolvedValue(ownAccount);
    publishingMock.publish.mockResolvedValue({ success: true, externalPostId: 'fb-post-1' });
  });

  it('publishes a due scheduled DRAFT directly with skipApproval and never requests or validates approval', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([dueItem()]);
    integrationsMock.readWhatsAppApprovalMode.mockResolvedValue('manual');

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    // Queries only due scheduled items of any status DRAFT/APPROVED.
    const query = dbMock.contentItem.findMany.mock.calls[0][0];
    expect(query.where.status).toEqual({ in: ['DRAFT', 'APPROVED'] });
    expect(query.where.scheduledFor).toMatchObject({ not: null });

    // No WhatsApp approval request or approval validation anymore.
    expect(approvalMock.requestContentApproval).not.toHaveBeenCalled();
    expect(approvalMock.validateApprovalForPublish).not.toHaveBeenCalled();
    expect(integrationsMock.readWhatsAppApprovalMode).not.toHaveBeenCalled();
    expect(summary.approvalRequests).toEqual([]);

    // Only the creator's own active account is used.
    expect(dbMock.socialAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1', platform: 'facebook', isActive: true } })
    );
    // Latest version is published directly, without approval.
    expect(publishingMock.publish).toHaveBeenCalledTimes(1);
    expect(publishingMock.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        contentItemId: 'item-draft-1',
        contentVersionId: 'ver-2',
        platform: 'facebook',
        socialAccountId: 'acct-1',
        skipApproval: true,
      })
    );
    expect(summary.published).toEqual([
      expect.objectContaining({
        contentItemId: 'item-draft-1',
        platform: 'facebook',
        success: true,
        externalPostId: 'fb-post-1',
        accountId: 'acct-1',
      }),
    ]);
  });

  it('also publishes legacy APPROVED scheduled items directly using the latest version', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([
      dueItem({
        id: 'item-approved-1',
        status: 'APPROVED',
        approvedVersionId: 'ver-1',
        targetPlatforms: ['instagram'],
      }),
    ]);
    dbMock.socialAccount.findFirst.mockResolvedValue({
      id: 'acct-ig',
      userId: 'user-1',
      platform: 'instagram',
      isActive: true,
    });

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    expect(approvalMock.validateApprovalForPublish).not.toHaveBeenCalled();
    expect(publishingMock.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        contentItemId: 'item-approved-1',
        contentVersionId: 'ver-2',
        platform: 'instagram',
        socialAccountId: 'acct-ig',
        skipApproval: true,
      })
    );
    expect(summary.published[0]).toMatchObject({ success: true, externalPostId: 'fb-post-1' });
  });

  it('skips when the creator has no own active account (never falls back to another user account)', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([dueItem({ createdBy: 'komal-1' })]);
    dbMock.socialAccount.findFirst.mockResolvedValue(null);

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    expect(dbMock.socialAccount.findFirst).toHaveBeenCalledTimes(1);
    expect(dbMock.socialAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'komal-1', platform: 'facebook', isActive: true } })
    );
    expect(publishingMock.publish).not.toHaveBeenCalled();
    expect(summary.skipped).toEqual([
      expect.objectContaining({
        contentItemId: 'item-draft-1',
        reason: 'facebook: no active connected account',
      }),
    ]);
  });

  it('does not republish a version already published to the platform', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([dueItem()]);
    dbMock.publishedContent.findFirst.mockResolvedValue({ id: 'pub-1' });

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    expect(publishingMock.publish).not.toHaveBeenCalled();
    expect(summary.published).toEqual([
      expect.objectContaining({ success: true, skipped: 'Already published' }),
    ]);
  });

  it('stops retrying a platform after the failed-attempt limit', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([dueItem()]);
    dbMock.publishedContent.count.mockResolvedValue(3);

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    expect(publishingMock.publish).not.toHaveBeenCalled();
    expect(summary.skipped[0].reason).toContain('reached 3 failed attempts');
    expect(summary.skipped[0].reason).toContain('publish manually');
  });

  it('auto-creates an empty-caption v1 version for a due media-only post with no version, then publishes it', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([dueItem({ versions: [] })]);
    dbMock.generatedMedia.count.mockResolvedValue(1);

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    expect(dbMock.contentVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ contentItemId: 'item-draft-1', versionNumber: 1 }),
      })
    );
    expect(summary.repairedVersions).toBe(1);
    expect(summary.skipped).toEqual([]);
    expect(publishingMock.publish).toHaveBeenCalledTimes(1);
    expect(publishingMock.publish).toHaveBeenCalledWith(
      expect.objectContaining({ contentItemId: 'item-draft-1', contentVersionId: 'ver-new', skipApproval: true })
    );
  });

  it('skips honestly when a post has no version and no media or link to publish', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([dueItem({ versions: [], targetUrl: null })]);
    dbMock.generatedMedia.count.mockResolvedValue(0);

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    expect(publishingMock.publish).not.toHaveBeenCalled();
    expect(summary.skipped).toEqual([
      expect.objectContaining({
        contentItemId: 'item-draft-1',
        reason: 'No version found and no media or link to publish',
      }),
    ]);
  });

  it('persists a heartbeat with trigger and counts, and only adds history rows when a run did work or failed', async () => {
    const quiet = await runScheduledPublishing({ now: NOW, leadHours: 24, trigger: 'cron' });
    expect(quiet.trigger).toBe('cron');

    const upsertCall = dbMock.auditLog.upsert.mock.calls[0][0];
    expect(upsertCall.where).toEqual({ id: '0b6f1f2c-8a4e-4b6a-9d0f-2f7c3e9a1b02' });
    expect(upsertCall.create.details).toMatchObject({
      trigger: 'cron',
      due: 0,
      counts: { published: 0, failed: 0, alreadyPublished: 0, skipped: 0 },
      error: null,
    });
    const historyCreates = dbMock.auditLog.create.mock.calls.filter(
      (c: any[]) => c[0]?.data?.action === 'scheduled_publish_run'
    );
    expect(historyCreates).toHaveLength(0);

    // A run with due content appends one history row.
    dbMock.contentItem.findMany.mockResolvedValue([dueItem()]);
    await runScheduledPublishing({ now: NOW, leadHours: 24, trigger: 'app' });
    const historyAfterDue = dbMock.auditLog.create.mock.calls.filter(
      (c: any[]) => c[0]?.data?.action === 'scheduled_publish_run'
    );
    expect(historyAfterDue).toHaveLength(1);
    expect(historyAfterDue[0][0].data.details).toMatchObject({
      trigger: 'app',
      due: 1,
      counts: { published: 1, failed: 0, skipped: 0 },
    });
    const lastUpsert = dbMock.auditLog.upsert.mock.calls[dbMock.auditLog.upsert.mock.calls.length - 1][0];
    expect(lastUpsert.update.details.trigger).toBe('app');

    // A due item that is only skipped (e.g. permanently blocked) updates the
    // heartbeat but must not append a history row on every poll.
    dbMock.contentItem.findMany.mockResolvedValue([dueItem({ versions: [], targetUrl: null })]);
    dbMock.generatedMedia.count.mockResolvedValue(0);
    await runScheduledPublishing({ now: NOW, leadHours: 24, trigger: 'app' });
    const historyAfterSkip = dbMock.auditLog.create.mock.calls.filter(
      (c: any[]) => c[0]?.data?.action === 'scheduled_publish_run'
    );
    expect(historyAfterSkip).toHaveLength(1);
    const upsertAfterSkip =
      dbMock.auditLog.upsert.mock.calls[dbMock.auditLog.upsert.mock.calls.length - 1][0];
    expect(upsertAfterSkip.update.details).toMatchObject({
      due: 1,
      counts: { published: 0, failed: 0, skipped: 1 },
    });
  });
});
