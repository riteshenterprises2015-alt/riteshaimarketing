import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import { db } from '../src/lib/db';
import { env } from '../src/config';
import { encrypt } from '../src/lib/encryption';
import contentRoutes from '../src/modules/content/routes';
import {
  requestContentApproval,
  validateApprovalForPublish,
} from '../src/services/content-approval';
import { whatsAppService } from '../src/services/whatsapp';

let dbOk = false;
try {
  await db.$queryRaw`SELECT 1`;
  dbOk = true;
} catch {
  dbOk = false;
}

const createdUserIds: string[] = [];
const createdItemIds: string[] = [];
const createdMediaIds: string[] = [];
const createdAccountIds: string[] = [];

let server: any = null;
let baseUrl = '';

async function httpJson(
  path: string,
  opts: { method?: string; token?: string; body?: any } = {}
): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, body: json };
}

function tokenFor(user: { id: string; email: string; role: string }): string {
  return jwt.sign(
    { userId: user.id, email: user.email, role: String(user.role).toLowerCase() },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '1h' }
  );
}

async function createUser(role = 'MARKETER') {
  const user = await db.user.create({
    data: {
      email: `content-edit-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`,
      passwordHash: 'not-a-real-hash',
      fullName: `Content Edit Test ${role}`,
      role: role as any,
      isActive: true,
    },
  });
  createdUserIds.push(user.id);
  return user;
}

interface ItemOptions {
  title?: string;
  format?: string;
  platforms?: string[];
  status?: any;
  targetUrl?: string | null;
  scheduledFor?: Date | null;
  publishedAt?: Date | null;
  priority?: number;
  businessSegment?: string | null;
  caption?: string;
  hashtags?: string[];
  withVersion?: boolean;
  facebookCaption?: string | null;
  instagramCaption?: string | null;
}

async function createItem(userId: string, opts: ItemOptions = {}) {
  const item = await db.contentItem.create({
    data: {
      title: opts.title ?? `Content edit test ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      format: opts.format ?? 'image_post',
      targetPlatforms: opts.platforms ?? ['facebook', 'instagram'],
      status: opts.status ?? 'DRAFT',
      targetUrl: opts.targetUrl ?? null,
      scheduledFor: opts.scheduledFor ?? null,
      publishedAt: opts.publishedAt ?? null,
      priority: opts.priority ?? 0,
      businessSegment: opts.businessSegment ?? null,
      createdBy: userId,
    },
  });
  createdItemIds.push(item.id);
  let version: any = null;
  if (opts.withVersion !== false) {
    version = await db.contentVersion.create({
      data: {
        contentItemId: item.id,
        versionNumber: 1,
        caption: opts.caption ?? 'Original caption',
        hook: 'Original hook',
        cta: 'Original CTA',
        facebookCaption: opts.facebookCaption ?? null,
        instagramCaption: opts.instagramCaption ?? null,
        hashtags: opts.hashtags ?? ['#Test'],
        createdBy: userId,
      },
    });
  }
  return { item, version };
}

async function createMedia(
  itemId: string,
  versionId: string | null,
  overrides: {
    mediaType?: 'IMAGE' | 'VIDEO';
    fileUrl?: string;
    status?: 'READY' | 'QUEUED' | 'FAILED';
  } = {}
) {
  const media = await db.generatedMedia.create({
    data: {
      contentItemId: itemId,
      contentVersionId: versionId,
      mediaType: overrides.mediaType ?? 'IMAGE',
      provider: 'external',
      fileUrl: overrides.fileUrl ?? 'https://cdn.example.com/content-edit-test.jpg',
      mimeType: overrides.mediaType === 'VIDEO' ? 'video/mp4' : 'image/jpeg',
      status: (overrides.status ?? 'READY') as any,
      readyAt: overrides.status === 'FAILED' ? null : new Date(),
    },
  });
  createdMediaIds.push(media.id);
  return media;
}

async function createAccount(
  userId: string,
  platform: string,
  opts: { accountName?: string; isActive?: boolean } = {}
) {
  const account = await db.socialAccount.create({
    data: {
      userId,
      platform,
      accountName: opts.accountName ?? `Test ${platform} account`,
      accountId: `test-${platform}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageId: platform === 'facebook' ? `page-test-${Date.now()}` : null,
      accessTokenEncrypted: encrypt('fake-access-token-for-tests'),
      isActive: opts.isActive ?? true,
    },
  });
  createdAccountIds.push(account.id);
  return account;
}

async function createPublishedRow(
  itemId: string,
  versionId: string,
  accountId: string,
  overrides: { platform?: string; externalPostId?: string; externalUrl?: string; publishedAt?: Date } = {}
) {
  return db.publishedContent.create({
    data: {
      contentItemId: itemId,
      contentVersionId: versionId,
      socialAccountId: accountId,
      platform: overrides.platform ?? 'facebook',
      externalPostId: overrides.externalPostId ?? `fb_${Date.now()}`,
      externalUrl: overrides.externalUrl ?? null,
      status: 'PUBLISHED',
      publishedAt: overrides.publishedAt ?? new Date(),
      attempts: 1,
    },
  });
}

async function approveLatest(itemId: string) {
  const res = await requestContentApproval({ contentItemId: itemId });
  const code = res.approvalId.replace(/-/g, '').slice(0, 8);
  const decision = await whatsAppService.processInboundDecision({
    messageSid: `test-edit-approve-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    from: env.OWNER_WHATSAPP_NUMBER || '+919604919747',
    body: `APPROVE ${code}`,
    timestamp: new Date().toISOString(),
  });
  return { approvalId: res.approvalId, decision };
}

describe.skipIf(!dbOk)('Content edit, live revision, media remove, previews & schedule API', () => {
  beforeAll(async () => {
    expect(await whatsAppService.isMock()).toBe(true);

    const app = express();
    app.use(express.json({ limit: '1mb' }));
    app.use('/api/content', contentRoutes);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    app.use((err: any, _req: any, res: any, _next: any) => {
      const status =
        err?.statusCode || err?.status || (err?.type === 'entity.parse.failed' ? 400 : 500);
      res.status(status).json({ error: err?.message || 'Internal server error' });
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (!dbOk) return;
    try {
      const approvals = await db.approval.findMany({
        where: { contentItemId: { in: createdItemIds } },
        select: { id: true },
      });
      await db.publishedContent.deleteMany({
        where: { contentItemId: { in: createdItemIds } },
      });
      await db.contentItem.updateMany({
        where: { id: { in: createdItemIds } },
        data: { approvedVersionId: null },
      });
      await db.approval.deleteMany({ where: { contentItemId: { in: createdItemIds } } });
      await db.generatedMedia.deleteMany({ where: { contentItemId: { in: createdItemIds } } });
      await db.contentVersion.deleteMany({ where: { contentItemId: { in: createdItemIds } } });
      await db.contentItem.deleteMany({ where: { id: { in: createdItemIds } } });
      await db.socialAccount.deleteMany({ where: { id: { in: createdAccountIds } } });
      await db.auditLog.deleteMany({
        where: {
          OR: [
            { userId: { in: createdUserIds } },
            {
              resourceId: {
                in: [...createdItemIds, ...createdMediaIds, ...approvals.map((a) => a.id)],
              },
            },
          ],
        },
      });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    } catch (err: any) {
      console.error('Cleanup failed:', err?.message);
    }
    await db.$disconnect().catch(() => {});
  });

  it('rejects unauthenticated requests, viewers and invalid edit payloads', async () => {
    const marketer = await createUser('MARKETER');
    const viewer = await createUser('VIEWER');
    const marketerToken = tokenFor(marketer);
    const viewerToken = tokenFor(viewer);
    const { item, version } = await createItem(marketer.id);
    const media = await createMedia(item.id, version.id);
    const missingId = '00000000-0000-4000-8000-000000000000';
    const missingMediaId = '00000000-0000-4000-8000-000000000001';

    // Unauthenticated
    expect((await httpJson('/api/content/schedule')).status).toBe(401);
    expect(
      (await httpJson(`/api/content/items/${item.id}/edit`, { method: 'PATCH', body: { caption: 'x' } }))
        .status
    ).toBe(401);
    expect(
      (await httpJson(`/api/content/items/${item.id}/media/${media.id}`, { method: 'DELETE' })).status
    ).toBe(401);

    // Viewer role cannot edit or remove media
    expect(
      (
        await httpJson(`/api/content/items/${item.id}/edit`, {
          method: 'PATCH',
          token: viewerToken,
          body: { caption: 'viewer edit' },
        })
      ).status
    ).toBe(403);
    expect(
      (
        await httpJson(`/api/content/items/${item.id}/media/${media.id}`, {
          method: 'DELETE',
          token: viewerToken,
        })
      ).status
    ).toBe(403);

    // Schema validation
    const invalidBodies: any[] = [
      {},
      { target_url: 'not-a-url' },
      { target_url: 'ftp://example.com/file' },
      { scheduled_for: 'not-a-date' },
      { title: '   ' },
      { target_platforms: [] },
      { target_platforms: ['myspace'] },
      { priority: 11 },
      { priority: -1 },
      { hashtags: [''] },
      { format: 'unknown_format' },
    ];
    for (const body of invalidBodies) {
      const res = await httpJson(`/api/content/items/${item.id}/edit`, {
        method: 'PATCH',
        token: marketerToken,
        body,
      });
      expect(res.status, `body ${JSON.stringify(body)}`).toBe(400);
    }

    // Missing items / media
    expect(
      (
        await httpJson(`/api/content/items/${missingId}/edit`, {
          method: 'PATCH',
          token: marketerToken,
          body: { caption: 'x' },
        })
      ).status
    ).toBe(404);
    expect(
      (
        await httpJson(`/api/content/items/${item.id}/media/${missingMediaId}`, {
          method: 'DELETE',
          token: marketerToken,
        })
      ).status
    ).toBe(404);
    expect(
      (
        await httpJson(`/api/content/items/${missingId}/media/${media.id}`, {
          method: 'DELETE',
          token: marketerToken,
        })
      ).status
    ).toBe(404);

    // Invalid schedule window
    expect(
      (await httpJson('/api/content/schedule?from=not-a-date', { token: marketerToken })).status
    ).toBe(400);

    // Status still cannot be forced through the generic PATCH
    const forced = await httpJson(`/api/content/items/${item.id}`, {
      method: 'PATCH',
      token: marketerToken,
      body: { status: 'approved' },
    });
    expect(forced.status).toBe(400);

    // Unchanged item is untouched
    const fresh = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(fresh.priority).toBe(0);
    expect(fresh.status).toBe('DRAFT');
  });

  it('edits version text, per-platform captions and metadata in one call (with no-op detection)', async () => {
    const marketer = await createUser('MARKETER');
    const token = tokenFor(marketer);
    const { item, version } = await createItem(marketer.id, {
      caption: 'Original caption',
      hashtags: ['#Test'],
      platforms: ['facebook', 'instagram'],
    });

    // Text + platform override + metadata
    const first = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: {
        caption: 'Updated caption',
        facebook_caption: 'FB special caption',
        priority: 3,
      },
    });
    expect(first.status).toBe(200);
    expect(first.body.mode).toBe('updated_version');
    expect(first.body.approvalCleared).toBe(false);
    expect(first.body.changedFields).toEqual(['priority', 'Caption', 'Facebook caption']);
    expect(first.body.versionId).toBe(version.id);
    expect(first.body.versionNumber).toBe(1);

    const v1 = await db.contentVersion.findUniqueOrThrow({ where: { id: version.id } });
    expect(v1.caption).toBe('Updated caption');
    expect(v1.facebookCaption).toBe('FB special caption');
    expect(v1.instagramCaption).toBeNull();
    expect(v1.hook).toBe('Original hook');
    expect(v1.cta).toBe('Original CTA');
    expect(v1.hashtags).toEqual(['#Test']);
    const afterFirst = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(afterFirst.priority).toBe(3);
    expect(afterFirst.status).toBe('DRAFT');
    // Response item includes previewAccounts for the dashboard previews.
    expect(Array.isArray(first.body.item.previewAccounts)).toBe(true);

    // Identical values → no-op, no audit noise
    const auditBefore = await db.auditLog.count({
      where: { resourceId: item.id, action: 'content_edit' },
    });
    const noop = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { caption: 'Updated caption', hashtags: ['#Test'], priority: 3 },
    });
    expect(noop.status).toBe(200);
    expect(noop.body.mode).toBe('unchanged');
    expect(noop.body.changedFields).toEqual([]);
    expect(noop.body.approvalCleared).toBe(false);
    const auditAfterNoop = await db.auditLog.count({
      where: { resourceId: item.id, action: 'content_edit' },
    });
    expect(auditAfterNoop).toBe(auditBefore);

    // Hashtags are de-duplicated; same set in a different order is a no-op
    const tags = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { hashtags: ['#Test', '#New', '#Test'] },
    });
    expect(tags.body.mode).toBe('updated_version');
    expect(tags.body.changedFields).toEqual(['hashtags']);
    expect(
      (await db.contentVersion.findUniqueOrThrow({ where: { id: version.id } })).hashtags
    ).toEqual(['#Test', '#New']);

    const tagsReordered = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { hashtags: ['#New', '#Test'] },
    });
    expect(tagsReordered.body.mode).toBe('unchanged');

    // Per-platform caption override can be set and cleared with an empty string
    const ig = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { instagram_caption: 'IG only caption' },
    });
    expect(ig.body.mode).toBe('updated_version');
    expect(ig.body.changedFields).toEqual(['Instagram caption']);
    expect(
      (await db.contentVersion.findUniqueOrThrow({ where: { id: version.id } })).instagramCaption
    ).toBe('IG only caption');

    const igCleared = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { instagram_caption: '   ' },
    });
    expect(igCleared.body.mode).toBe('updated_version');
    expect(
      (await db.contentVersion.findUniqueOrThrow({ where: { id: version.id } })).instagramCaption
    ).toBeNull();

    const igClearedAgain = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { instagram_caption: null },
    });
    expect(igClearedAgain.body.mode).toBe('unchanged');

    // Metadata-only change (segment + priority) is mode updated_metadata
    const meta = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { business_segment: 'fmcg', priority: 6 },
    });
    expect(meta.status).toBe(200);
    expect(meta.body.mode).toBe('updated_metadata');
    expect(meta.body.changedFields).toEqual(['segment', 'priority']);
    expect(meta.body.approvalCleared).toBe(false);
    const afterMeta = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(afterMeta.businessSegment).toBe('fmcg');
    expect(afterMeta.priority).toBe(6);

    // Item-level publish settings
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const itemLevel = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: {
        title: 'Updated item title',
        format: 'reel',
        target_platforms: ['facebook', 'youtube'],
        target_url: 'https://riteshenterprises.in/updated-offer',
        scheduled_for: future.toISOString(),
      },
    });
    expect(itemLevel.status).toBe(200);
    expect(itemLevel.body.mode).toBe('updated_item');
    expect(itemLevel.body.approvalCleared).toBe(false);
    expect(itemLevel.body.changedFields).toEqual([
      'title',
      'format',
      'platforms',
      'target URL',
      'schedule',
    ]);
    const afterItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(afterItem.title).toBe('Updated item title');
    expect(afterItem.format).toBe('reel');
    expect(afterItem.targetPlatforms).toEqual(['facebook', 'youtube']);
    expect(afterItem.targetUrl).toBe('https://riteshenterprises.in/updated-offer');
    expect(afterItem.scheduledFor?.toISOString()).toBe(future.toISOString());

    // Clearing target URL and schedule
    const cleared = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { target_url: null, scheduled_for: null },
    });
    expect(cleared.body.mode).toBe('updated_item');
    expect(cleared.body.changedFields).toEqual(['target URL removed', 'schedule cleared']);
    const afterCleared = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(afterCleared.targetUrl).toBeNull();
    expect(afterCleared.scheduledFor).toBeNull();

    // An item without any version gets one created when text is added
    const bare = await createItem(marketer.id, { withVersion: false });
    const createFirst = await httpJson(`/api/content/items/${bare.item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { caption: 'First caption via edit', youtube_title: 'YT title via edit' },
    });
    expect(createFirst.status).toBe(200);
    expect(createFirst.body.mode).toBe('updated_version');
    expect(createFirst.body.versionNumber).toBe(1);
    const createdVersion = await db.contentVersion.findUniqueOrThrow({
      where: { id: createFirst.body.versionId },
    });
    expect(createdVersion.caption).toBe('First caption via edit');
    expect(createdVersion.youtubeTitle).toBe('YT title via edit');
    expect(createdVersion.versionNumber).toBe(1);
  });

  it('clears pending and approved approval state on edits, but not on metadata-only edits', async () => {
    const marketer = await createUser('MARKETER');
    const token = tokenFor(marketer);
    const { item, version } = await createItem(marketer.id, {
      caption: 'Approval edit caption',
      targetUrl: 'https://riteshenterprises.in/approval-edit',
      platforms: ['facebook'],
    });

    // Pending approval is expired by an edit
    const pendingReq = await requestContentApproval({ contentItemId: item.id });
    expect(
      (await db.contentItem.findUniqueOrThrow({ where: { id: item.id } })).status
    ).toBe('PENDING_APPROVAL');

    const editWhilePending = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { caption: 'Changed while pending' },
    });
    expect(editWhilePending.status).toBe(200);
    expect(editWhilePending.body.mode).toBe('updated_version');
    expect(editWhilePending.body.approvalCleared).toBe(true);
    expect(editWhilePending.body.message).toMatch(/approval was cleared/i);
    expect(
      (await db.approval.findUniqueOrThrow({ where: { id: pendingReq.approvalId } })).decision
    ).toBe('EXPIRED');
    const afterPendingEdit = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(afterPendingEdit.status).toBe('DRAFT');
    expect(afterPendingEdit.approvedVersionId).toBeNull();

    // Approve, then edit a per-platform caption → approved state cleared
    const approved = await approveLatest(item.id);
    expect(approved.decision.decision).toBe('approved');
    const approvedItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(approvedItem.status).toBe('APPROVED');
    expect(approvedItem.approvedVersionId).toBe(version.id);

    // Metadata-only change keeps the approval valid
    const metaEdit = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { priority: 4 },
    });
    expect(metaEdit.body.mode).toBe('updated_metadata');
    expect(metaEdit.body.approvalCleared).toBe(false);
    const stillApproved = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(stillApproved.status).toBe('APPROVED');
    expect(stillApproved.approvedVersionId).toBe(version.id);
    const stillValid = await validateApprovalForPublish({
      item: stillApproved,
      version: await db.contentVersion.findUniqueOrThrow({ where: { id: version.id } }),
    });
    expect(stillValid.valid).toBe(true);

    // Caption override edit clears the approval
    const editAfterApproval = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { facebook_caption: 'Changed after approval' },
    });
    expect(editAfterApproval.status).toBe(200);
    expect(editAfterApproval.body.mode).toBe('updated_version');
    expect(editAfterApproval.body.approvalCleared).toBe(true);
    const afterApprovalEdit = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(afterApprovalEdit.status).toBe('DRAFT');
    expect(afterApprovalEdit.approvedVersionId).toBeNull();
    expect(afterApprovalEdit.approvedAt).toBeNull();
    expect(
      (
        await validateApprovalForPublish({
          item: afterApprovalEdit,
          version: await db.contentVersion.findUniqueOrThrow({ where: { id: version.id } }),
        })
      ).valid
    ).toBe(false);

    // Approve again, then change only the schedule → approval cleared too
    const approvedAgain = await approveLatest(item.id);
    expect(approvedAgain.decision.decision).toBe('approved');
    const newSchedule = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const scheduleEdit = await httpJson(`/api/content/items/${item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { scheduled_for: newSchedule.toISOString() },
    });
    expect(scheduleEdit.status).toBe(200);
    expect(scheduleEdit.body.mode).toBe('updated_item');
    expect(scheduleEdit.body.changedFields).toEqual(['schedule']);
    expect(scheduleEdit.body.approvalCleared).toBe(true);
    const afterScheduleEdit = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(afterScheduleEdit.status).toBe('DRAFT');
    expect(afterScheduleEdit.approvedVersionId).toBeNull();
    expect(afterScheduleEdit.scheduledFor?.toISOString()).toBe(newSchedule.toISOString());
  });

  it('editing PUBLISHED content creates a new DRAFT revision and keeps the live post intact', async () => {
    const owner = await createUser('OWNER');
    const token = tokenFor(owner);
    const account = await createAccount(owner.id, 'facebook', { accountName: 'Live FB Page' });

    const live = await createItem(owner.id, {
      caption: 'Live caption v1',
      platforms: ['facebook'],
      targetUrl: 'https://riteshenterprises.in/live',
    });
    const liveAt = new Date();
    await db.contentItem.update({
      where: { id: live.item.id },
      data: {
        status: 'PUBLISHED',
        publishedAt: liveAt,
        approvedVersionId: live.version.id,
        approvedAt: liveAt,
        approvalExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    const liveRow = await createPublishedRow(live.item.id, live.version.id, account.id, {
      platform: 'facebook',
      externalPostId: 'fb_live_123',
      externalUrl: 'https://www.facebook.com/fb_live_123',
      publishedAt: liveAt,
    });

    // No-op edit on live content does not create a revision
    const noop = await httpJson(`/api/content/items/${live.item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { caption: 'Live caption v1', target_platforms: ['facebook'] },
    });
    expect(noop.status).toBe(200);
    expect(noop.body.mode).toBe('unchanged');
    expect((await db.contentItem.findUniqueOrThrow({ where: { id: live.item.id } })).status).toBe(
      'PUBLISHED'
    );

    // Metadata-only edit on live content stays live
    const meta = await httpJson(`/api/content/items/${live.item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { priority: 5 },
    });
    expect(meta.body.mode).toBe('updated_metadata');
    expect(meta.body.approvalCleared).toBe(false);
    const metaItem = await db.contentItem.findUniqueOrThrow({ where: { id: live.item.id } });
    expect(metaItem.status).toBe('PUBLISHED');
    expect(metaItem.priority).toBe(5);
    expect(await db.contentVersion.count({ where: { contentItemId: live.item.id } })).toBe(1);

    // Text correction → v2 DRAFT, v1 and PublishedContent untouched
    const correction = await httpJson(`/api/content/items/${live.item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { caption: 'Corrected caption v2', facebook_caption: 'Corrected FB v2' },
    });
    expect(correction.status).toBe(200);
    expect(correction.body.mode).toBe('new_version');
    expect(correction.body.approvalCleared).toBe(true);
    expect(correction.body.versionNumber).toBe(2);
    expect(correction.body.changedFields).toEqual(['Caption', 'Facebook caption']);
    expect(correction.body.message).toMatch(/v2/);
    expect(correction.body.message).toMatch(/DRAFT/);

    const correctedItem = await db.contentItem.findUniqueOrThrow({ where: { id: live.item.id } });
    expect(correctedItem.status).toBe('DRAFT');
    expect(correctedItem.approvedVersionId).toBeNull();
    expect(correctedItem.approvedAt).toBeNull();
    expect(correctedItem.approvalExpiresAt).toBeNull();
    expect(correctedItem.title).toBe(live.item.title);

    const versions = await db.contentVersion.findMany({
      where: { contentItemId: live.item.id },
      orderBy: { versionNumber: 'asc' },
    });
    expect(versions.map((v) => v.versionNumber)).toEqual([1, 2]);
    expect(versions[0].id).toBe(live.version.id);
    expect(versions[0].caption).toBe('Live caption v1');
    expect(versions[0].facebookCaption).toBeNull();
    expect(versions[1].id).toBe(correction.body.versionId);
    expect(versions[1].caption).toBe('Corrected caption v2');
    expect(versions[1].facebookCaption).toBe('Corrected FB v2');
    expect(versions[1].hook).toBe(versions[0].hook);
    expect(versions[1].cta).toBe(versions[0].cta);
    expect(versions[1].hashtags).toEqual(versions[0].hashtags);

    // Live history preserved exactly
    const liveRows = await db.publishedContent.findMany({
      where: { contentItemId: live.item.id },
    });
    expect(liveRows.length).toBe(1);
    expect(liveRows[0].id).toBe(liveRow.id);
    expect(liveRows[0].contentVersionId).toBe(live.version.id);
    expect(liveRows[0].status).toBe('PUBLISHED');
    expect(liveRows[0].externalUrl).toBe('https://www.facebook.com/fb_live_123');

    // Audit trail recorded the revision
    const revisionAudit = await db.auditLog.findFirst({
      where: { resourceId: live.item.id, action: 'content_revision_created' },
      orderBy: { createdAt: 'desc' },
    });
    expect(revisionAudit).toBeTruthy();
    expect((revisionAudit!.details as any)?.toVersion).toBe(2);

    // A second correction now targets the latest revision (v2), creating v3 only when
    // it comes from live content again — the item is DRAFT so v2 is updated in place.
    const secondCorrection = await httpJson(`/api/content/items/${live.item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { caption: 'Corrected caption v2 again' },
    });
    expect(secondCorrection.body.mode).toBe('updated_version');
    expect(secondCorrection.body.versionId).toBe(versions[1].id);
    expect(
      (await db.contentVersion.findUniqueOrThrow({ where: { id: versions[1].id } })).caption
    ).toBe('Corrected caption v2 again');

    // Platform change on a fresh PUBLISHED item also starts a new revision
    const live2 = await createItem(owner.id, {
      caption: 'Live two',
      platforms: ['facebook'],
    });
    await db.contentItem.update({
      where: { id: live2.item.id },
      data: { status: 'PUBLISHED', publishedAt: new Date(), approvedVersionId: live2.version.id },
    });
    const platformEdit = await httpJson(`/api/content/items/${live2.item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { target_platforms: ['facebook', 'instagram'] },
    });
    expect(platformEdit.body.mode).toBe('new_version');
    expect(platformEdit.body.versionNumber).toBe(2);
    expect(platformEdit.body.changedFields).toEqual(['platforms']);
    const live2After = await db.contentItem.findUniqueOrThrow({ where: { id: live2.item.id } });
    expect(live2After.status).toBe('DRAFT');
    expect(live2After.targetPlatforms).toEqual(['facebook', 'instagram']);

    // Stale past schedule is cleared by the revision; a future schedule is kept
    const live3 = await createItem(owner.id, {
      caption: 'Live stale schedule',
      platforms: ['facebook'],
      scheduledFor: new Date(Date.now() - 60 * 60 * 1000),
      publishedAt: new Date(),
      status: 'PUBLISHED',
    });
    const staleEdit = await httpJson(`/api/content/items/${live3.item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { title: 'Live stale schedule retitled' },
    });
    expect(staleEdit.body.mode).toBe('new_version');
    expect(staleEdit.body.changedFields).toEqual(['title']);
    const live3After = await db.contentItem.findUniqueOrThrow({ where: { id: live3.item.id } });
    expect(live3After.status).toBe('DRAFT');
    expect(live3After.title).toBe('Live stale schedule retitled');
    expect(live3After.scheduledFor).toBeNull();

    const futureSchedule = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
    const live4 = await createItem(owner.id, {
      caption: 'Live future schedule',
      platforms: ['facebook'],
      scheduledFor: futureSchedule,
      publishedAt: new Date(),
      status: 'PUBLISHED',
    });
    const futureEdit = await httpJson(`/api/content/items/${live4.item.id}/edit`, {
      method: 'PATCH',
      token,
      body: { caption: 'Live future schedule corrected' },
    });
    expect(futureEdit.body.mode).toBe('new_version');
    const live4After = await db.contentItem.findUniqueOrThrow({ where: { id: live4.item.id } });
    expect(live4After.status).toBe('DRAFT');
    expect(live4After.scheduledFor?.toISOString()).toBe(futureSchedule.toISOString());
  });

  it('generic PATCH /items/:id creates a DRAFT revision for publish-affecting changes on live items', async () => {
    const owner = await createUser('OWNER');
    const token = tokenFor(owner);
    const account = await createAccount(owner.id, 'facebook', { accountName: 'Patch Live FB' });

    const makeLive = async (opts: ItemOptions = {}) => {
      const created = await createItem(owner.id, {
        caption: 'Patch live caption',
        platforms: ['facebook'],
        ...opts,
      });
      const at = new Date();
      await db.contentItem.update({
        where: { id: created.item.id },
        data: { status: 'PUBLISHED', publishedAt: at, approvedVersionId: created.version.id },
      });
      await createPublishedRow(created.item.id, created.version.id, account.id);
      return created;
    };

    // Title change → revision
    const titleLive = await makeLive();
    const titleRes = await httpJson(`/api/content/items/${titleLive.item.id}`, {
      method: 'PATCH',
      token,
      body: { title: 'Retitled live item' },
    });
    expect(titleRes.status).toBe(200);
    expect(titleRes.body.createdRevision).toBe(true);
    expect(titleRes.body.revisionVersionNumber).toBe(2);
    expect(titleRes.body.item.status).toBe('DRAFT');
    expect(titleRes.body.item.title).toBe('Retitled live item');
    expect(titleRes.body.item.approvedVersionId).toBeNull();
    const titleVersions = await db.contentVersion.findMany({
      where: { contentItemId: titleLive.item.id },
      orderBy: { versionNumber: 'asc' },
    });
    expect(titleVersions.map((v) => v.versionNumber)).toEqual([1, 2]);
    expect(titleVersions[1].caption).toBe('Patch live caption');

    // URL change → revision
    const urlLive = await makeLive({ targetUrl: 'https://riteshenterprises.in/old-url' });
    const urlRes = await httpJson(`/api/content/items/${urlLive.item.id}`, {
      method: 'PATCH',
      token,
      body: { target_url: 'https://riteshenterprises.in/new-url' },
    });
    expect(urlRes.status).toBe(200);
    expect(urlRes.body.createdRevision).toBe(true);
    expect(urlRes.body.item.status).toBe('DRAFT');
    expect(urlRes.body.item.targetUrl).toBe('https://riteshenterprises.in/new-url');
    expect(await db.contentVersion.count({ where: { contentItemId: urlLive.item.id } })).toBe(2);

    // External media URL → revision + media attached to the fresh revision
    const mediaLive = await makeLive();
    const mediaRes = await httpJson(`/api/content/items/${mediaLive.item.id}`, {
      method: 'PATCH',
      token,
      body: {
        media_url: 'https://cdn.example.com/patch-live-video.mp4',
        media_type: 'video',
      },
    });
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.body.createdRevision).toBe(true);
    expect(mediaRes.body.item.status).toBe('DRAFT');
    const updatedVersions = await db.contentVersion.findMany({
      where: { contentItemId: mediaLive.item.id },
      orderBy: { versionNumber: 'asc' },
    });
    expect(updatedVersions.map((v) => v.versionNumber)).toEqual([1, 2]);
    const attached = await db.generatedMedia.findFirst({
      where: { contentItemId: mediaLive.item.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(attached).toBeTruthy();
    createdMediaIds.push(attached!.id);
    expect(attached!.contentVersionId).toBe(updatedVersions[1].id);
    expect(attached!.mediaType).toBe('VIDEO');
    expect(attached!.provider).toBe('external');
    expect(attached!.fileUrl).toBe('https://cdn.example.com/patch-live-video.mp4');

    // Draft item attaching external media by URL does NOT claim a revision was created
    const draftForMedia = await createItem(owner.id, { caption: 'Draft media url' });
    const draftMedia = await httpJson(`/api/content/items/${draftForMedia.item.id}`, {
      method: 'PATCH',
      token,
      body: { media_url: 'https://cdn.example.com/draft-external.mp4', media_type: 'video' },
    });
    expect(draftMedia.status).toBe(200);
    expect(draftMedia.body.createdRevision).toBe(false);
    expect(draftMedia.body.item.status).toBe('DRAFT');
    const draftAttached = await db.generatedMedia.findFirst({
      where: { contentItemId: draftForMedia.item.id },
    });
    expect(draftAttached?.fileUrl).toBe('https://cdn.example.com/draft-external.mp4');
    expect(await db.contentVersion.count({ where: { contentItemId: draftForMedia.item.id } })).toBe(1);

    // Unchanged URL and metadata-only changes do not create a revision
    const stableLive = await makeLive({ targetUrl: 'https://riteshenterprises.in/stable' });
    const sameUrl = await httpJson(`/api/content/items/${stableLive.item.id}`, {
      method: 'PATCH',
      token,
      body: { target_url: 'https://riteshenterprises.in/stable' },
    });
    expect(sameUrl.status).toBe(200);
    expect(sameUrl.body.createdRevision).toBe(false);
    expect(sameUrl.body.item.status).toBe('PUBLISHED');

    const metaOnly = await httpJson(`/api/content/items/${stableLive.item.id}`, {
      method: 'PATCH',
      token,
      body: { business_segment: 'medical', priority: 8 },
    });
    expect(metaOnly.status).toBe(200);
    expect(metaOnly.body.createdRevision).toBe(false);
    expect(metaOnly.body.item.status).toBe('PUBLISHED');
    expect(metaOnly.body.item.businessSegment).toBe('medical');
    expect(metaOnly.body.item.priority).toBe(8);
    expect(await db.contentVersion.count({ where: { contentItemId: stableLive.item.id } })).toBe(1);

    // Live item's PublishedContent row is untouched by all of the above
    const rows = await db.publishedContent.findMany({
      where: { contentItemId: titleLive.item.id },
    });
    expect(rows.length).toBe(1);
    expect(rows[0].contentVersionId).toBe(titleLive.version.id);
    expect(rows[0].status).toBe('PUBLISHED');
  });

  it('scheduling live content creates a revision and scheduling drafts requests owner approval', async () => {
    const owner = await createUser('OWNER');
    const token = tokenFor(owner);

    // Draft + schedule → auto approval request in mock WhatsApp
    const draft = await createItem(owner.id, {
      caption: 'Schedule draft caption',
      targetUrl: 'https://riteshenterprises.in/schedule-draft',
      platforms: ['facebook', 'instagram'],
    });
    const when1 = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const sched1 = await httpJson(`/api/content/items/${draft.item.id}/schedule`, {
      method: 'POST',
      token,
      body: { scheduled_for: when1.toISOString() },
    });
    expect(sched1.status).toBe(200);
    expect(sched1.body.scheduleChanged).toBe(true);
    expect(sched1.body.createdRevision).toBe(false);
    expect(sched1.body.approvalRequested).toBe(true);
    expect(sched1.body.approval?.mock).toBe(true);
    expect(sched1.body.item.status).toBe('PENDING_APPROVAL');
    expect(sched1.body.item.scheduledFor).toBe(when1.toISOString());

    const firstApproval = await db.approval.findUniqueOrThrow({
      where: { id: sched1.body.approval.approvalId },
    });
    expect(firstApproval.decision).toBe('PENDING');
    expect(firstApproval.previewCaption).toBe('Schedule draft caption');
    expect(firstApproval.previewTargetUrl).toBe('https://riteshenterprises.in/schedule-draft');
    expect(firstApproval.previewPlatforms).toEqual(['facebook', 'instagram']);

    // Approve, then reschedule → old approval expires and a fresh request is sent
    const code = firstApproval.id.replace(/-/g, '').slice(0, 8);
    const decision = await whatsAppService.processInboundDecision({
      messageSid: `test-resched-approve-${Date.now()}`,
      from: env.OWNER_WHATSAPP_NUMBER || '+919604919747',
      body: `APPROVE ${code}`,
      timestamp: new Date().toISOString(),
    });
    expect(decision.decision).toBe('approved');
    expect((await db.contentItem.findUniqueOrThrow({ where: { id: draft.item.id } })).status).toBe(
      'APPROVED'
    );

    const when2 = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const sched2 = await httpJson(`/api/content/items/${draft.item.id}/schedule`, {
      method: 'POST',
      token,
      body: { scheduled_for: when2.toISOString() },
    });
    expect(sched2.status).toBe(200);
    expect(sched2.body.scheduleChanged).toBe(true);
    expect(sched2.body.approvalRequested).toBe(true);
    expect(sched2.body.item.status).toBe('PENDING_APPROVAL');
    expect(sched2.body.item.scheduledFor).toBe(when2.toISOString());
    expect(sched2.body.approval.approvalId).not.toBe(firstApproval.id);
    // The earlier decision row stays in history, but item-level approval is reset
    // so it can no longer authorize publishing; a fresh PENDING row is required.
    expect(
      (await db.approval.findUniqueOrThrow({ where: { id: firstApproval.id } })).decision
    ).toBe('APPROVED');
    const newApproval = await db.approval.findUniqueOrThrow({
      where: { id: sched2.body.approval.approvalId },
    });
    expect(newApproval.decision).toBe('PENDING');
    expect(newApproval.contentVersionId).toBe(draft.version.id);
    expect(
      (
        await validateApprovalForPublish({
          item: await db.contentItem.findUniqueOrThrow({ where: { id: draft.item.id } }),
          version: await db.contentVersion.findUniqueOrThrow({ where: { id: draft.version.id } }),
        })
      ).valid
    ).toBe(false);

    // Already-live content reschedule → new DRAFT revision, live post untouched
    const live = await createItem(owner.id, {
      caption: 'Live schedule caption',
      platforms: ['facebook'],
      scheduledFor: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    await db.contentItem.update({
      where: { id: live.item.id },
      data: { status: 'PUBLISHED', publishedAt: new Date(), approvedVersionId: live.version.id },
    });
    const when3 = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const schedLive = await httpJson(`/api/content/items/${live.item.id}/schedule`, {
      method: 'POST',
      token,
      body: { scheduled_for: when3.toISOString() },
    });
    expect(schedLive.status).toBe(200);
    expect(schedLive.body.createdRevision).toBe(true);
    expect(schedLive.body.scheduleChanged).toBe(true);
    expect(schedLive.body.approvalRequested).toBe(true);
    expect(schedLive.body.message).toMatch(/new DRAFT version \(v2\)/i);
    expect(schedLive.body.item.status).toBe('PENDING_APPROVAL');
    expect(schedLive.body.item.scheduledFor).toBe(when3.toISOString());
    const liveVersions = await db.contentVersion.findMany({
      where: { contentItemId: live.item.id },
      orderBy: { versionNumber: 'asc' },
    });
    expect(liveVersions.map((v) => v.versionNumber)).toEqual([1, 2]);
    const liveApproval = await db.approval.findUniqueOrThrow({
      where: { id: schedLive.body.approval.approvalId },
    });
    expect(liveApproval.contentVersionId).toBe(liveVersions[1].id);
    expect(liveApproval.decision).toBe('PENDING');
  });

  it('removes media, clears approval, and creates a revision when media is removed from live content', async () => {
    const marketer = await createUser('MARKETER');
    const token = tokenFor(marketer);
    const { item, version } = await createItem(marketer.id, {
      caption: 'Media remove caption',
      platforms: ['facebook', 'instagram'],
    });
    const image = await createMedia(item.id, version.id, {
      mediaType: 'IMAGE',
      fileUrl: 'https://cdn.example.com/remove-me.jpg',
    });
    const video = await createMedia(item.id, version.id, {
      mediaType: 'VIDEO',
      fileUrl: 'https://cdn.example.com/keep-me.mp4',
    });
    const other = await createItem(marketer.id);
    const foreignMedia = await createMedia(other.item.id, other.version.id);

    await requestContentApproval({ contentItemId: item.id });

    // Media from another item cannot be deleted through this item's URL
    const foreign = await httpJson(`/api/content/items/${item.id}/media/${foreignMedia.id}`, {
      method: 'DELETE',
      token,
    });
    expect(foreign.status).toBe(404);
    expect(await db.generatedMedia.findUnique({ where: { id: foreignMedia.id } })).toBeTruthy();

    const removed = await httpJson(`/api/content/items/${item.id}/media/${image.id}`, {
      method: 'DELETE',
      token,
    });
    expect(removed.status).toBe(200);
    expect(removed.body.approvalCleared).toBe(true);
    expect(removed.body.createdRevision).toBe(false);
    expect(removed.body.message).toMatch(/approval was cleared/i);
    expect(await db.generatedMedia.findUnique({ where: { id: image.id } })).toBeNull();
    expect(await db.generatedMedia.findUnique({ where: { id: video.id } })).toBeTruthy();
    const remaining = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(remaining.status).toBe('DRAFT');
    expect(remaining.approvedVersionId).toBeNull();
    const approvals = await db.approval.findMany({ where: { contentItemId: item.id } });
    expect(approvals.length).toBeGreaterThan(0);
    expect(approvals.every((a) => a.decision === 'EXPIRED')).toBe(true);

    const audit = await db.auditLog.findFirst({
      where: { action: 'media_remove', resourceId: image.id },
    });
    expect(audit).toBeTruthy();
    expect((audit!.details as any)?.contentItemId).toBe(item.id);
    expect((audit!.details as any)?.approvalCleared).toBe(true);

    // Draft item without any approval: removal still works and reports no approval cleared
    const plain = await createItem(marketer.id, { withVersion: false });
    const plainMedia = await createMedia(plain.item.id, null);
    const plainRemoved = await httpJson(`/api/content/items/${plain.item.id}/media/${plainMedia.id}`, {
      method: 'DELETE',
      token,
    });
    expect(plainRemoved.status).toBe(200);
    expect(plainRemoved.body.createdRevision).toBe(false);
    expect(await db.generatedMedia.findUnique({ where: { id: plainMedia.id } })).toBeNull();

    // Live content: removing media starts a new DRAFT revision, live post + PublishedContent intact
    const owner = await createUser('OWNER');
    const ownerToken = tokenFor(owner);
    const account = await createAccount(owner.id, 'facebook', { accountName: 'Live media FB' });
    const live = await createItem(owner.id, {
      caption: 'Live media caption',
      platforms: ['facebook'],
    });
    const liveMedia = await createMedia(live.item.id, live.version.id, {
      mediaType: 'VIDEO',
      fileUrl: 'https://cdn.example.com/live-video.mp4',
    });
    await db.contentItem.update({
      where: { id: live.item.id },
      data: { status: 'PUBLISHED', publishedAt: new Date(), approvedVersionId: live.version.id },
    });
    const liveRow = await createPublishedRow(live.item.id, live.version.id, account.id);
    const liveRemoved = await httpJson(`/api/content/items/${live.item.id}/media/${liveMedia.id}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    expect(liveRemoved.status).toBe(200);
    expect(liveRemoved.body.createdRevision).toBe(true);
    expect(liveRemoved.body.approvalCleared).toBe(true);
    expect(liveRemoved.body.message).toMatch(/v2/);
    expect(await db.generatedMedia.findUnique({ where: { id: liveMedia.id } })).toBeNull();
    const liveAfter = await db.contentItem.findUniqueOrThrow({ where: { id: live.item.id } });
    expect(liveAfter.status).toBe('DRAFT');
    expect(liveAfter.approvedVersionId).toBeNull();
    const liveVersions = await db.contentVersion.findMany({
      where: { contentItemId: live.item.id },
      orderBy: { versionNumber: 'asc' },
    });
    expect(liveVersions.map((v) => v.versionNumber)).toEqual([1, 2]);
    const livePub = await db.publishedContent.findUniqueOrThrow({ where: { id: liveRow.id } });
    expect(livePub.contentVersionId).toBe(live.version.id);
    expect(livePub.status).toBe('PUBLISHED');
  });

  it('shows publishing preview accounts on items, previews and schedule without leaking tokens', async () => {
    const creator = await createUser('MARKETER');
    const requester = await createUser('MARKETER');
    const owner = await createUser('OWNER');
    const third = await createUser('MARKETER');
    const requesterToken = tokenFor(requester);

    const creatorFb = await createAccount(creator.id, 'facebook', {
      accountName: 'Creator FB Page',
      isActive: true,
    });
    await createAccount(creator.id, 'instagram', {
      accountName: 'Creator IG Inactive',
      isActive: false,
    });
    const requesterFb = await createAccount(requester.id, 'facebook', {
      accountName: 'Requester FB Page',
    });
    const requesterLi = await createAccount(requester.id, 'linkedin', {
      accountName: 'Requester LinkedIn',
    });
    const ownerYt = await createAccount(owner.id, 'youtube', {
      accountName: 'Owner YouTube Channel',
    });

    // Item created by "creator" → creator accounts first, then owner, then requester
    const creatorItem = await createItem(creator.id, {
      platforms: ['facebook', 'instagram', 'youtube', 'linkedin'],
      scheduledFor: new Date(Date.now() + 26 * 60 * 60 * 1000),
    });
    await createMedia(creatorItem.item.id, creatorItem.version.id, {
      mediaType: 'IMAGE',
      fileUrl: 'https://cdn.example.com/old-thumb.jpg',
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const newestMedia = await createMedia(creatorItem.item.id, creatorItem.version.id, {
      mediaType: 'VIDEO',
      fileUrl: 'https://cdn.example.com/newest-thumb.mp4',
    });

    const detailRes = await httpJson(`/api/content/items/${creatorItem.item.id}`, {
      token: requesterToken,
    });
    expect(detailRes.status).toBe(200);
    const serialized = JSON.stringify(detailRes.body);
    expect(serialized).not.toContain('accessTokenEncrypted');
    expect(serialized).not.toContain('refreshTokenEncrypted');
    expect(serialized).not.toContain('fake-access-token-for-tests');

    const accounts: any[] = detailRes.body.item.previewAccounts || [];
    const byPlatform = new Map(accounts.map((a) => [a.platform, a]));
    expect(Array.from(byPlatform.keys()).sort()).toEqual([
      'facebook',
      'linkedin',
      'youtube',
    ]);

    // Creator's own active Facebook account wins over requester's account
    expect(byPlatform.get('facebook').id).toBe(creatorFb.id);
    expect(byPlatform.get('facebook').source).toBe('creator');
    expect(byPlatform.get('facebook').canAutoPublish).toBe(true);
    expect(byPlatform.get('facebook').canManualPublish).toBe(false);

    // Creator's Instagram account is inactive → not offered (nobody else has IG)
    expect(byPlatform.has('instagram')).toBe(false);

    // No creator account on YouTube → owner account handles auto publish
    expect(byPlatform.get('youtube').id).toBe(ownerYt.id);
    expect(byPlatform.get('youtube').source).toBe('owner');
    expect(byPlatform.get('youtube').canAutoPublish).toBe(true);
    expect(byPlatform.get('youtube').canManualPublish).toBe(false);

    // No creator/owner LinkedIn account → requester can publish manually only
    expect(byPlatform.get('linkedin').id).toBe(requesterLi.id);
    expect(byPlatform.get('linkedin').source).toBe('current_user');
    expect(byPlatform.get('linkedin').canAutoPublish).toBe(false);
    expect(byPlatform.get('linkedin').canManualPublish).toBe(true);

    // Item created by the requester → their own account is the creator account
    const ownItem = await createItem(requester.id, { platforms: ['facebook', 'linkedin'] });
    const ownDetail = await httpJson(`/api/content/items/${ownItem.item.id}`, {
      token: requesterToken,
    });
    const ownAccounts: any[] = ownDetail.body.item.previewAccounts || [];
    const ownFb = ownAccounts.find((a) => a.platform === 'facebook');
    expect(ownFb.id).toBe(requesterFb.id);
    expect(ownFb.source).toBe('creator');
    expect(ownFb.canAutoPublish).toBe(true);
    expect(ownFb.canManualPublish).toBe(true);

    // Item created by someone with no accounts → requester's LinkedIn account is manual-only
    const thirdItem = await createItem(third.id, { platforms: ['facebook', 'linkedin'] });
    const thirdDetail = await httpJson(`/api/content/items/${thirdItem.item.id}`, {
      token: requesterToken,
    });
    const thirdAccounts: any[] = thirdDetail.body.item.previewAccounts || [];
    const thirdLi = thirdAccounts.find((a) => a.platform === 'linkedin');
    expect(thirdLi.id).toBe(requesterLi.id);
    expect(thirdLi.source).toBe('current_user');
    expect(thirdLi.canAutoPublish).toBe(false);
    expect(thirdLi.canManualPublish).toBe(true);
    expect(JSON.stringify(thirdDetail.body)).not.toContain('accessTokenEncrypted');

    // Content list includes the latest media for thumbnails
    const listRes = await httpJson(`/api/content/items?status=DRAFT&limit=500`, {
      token: requesterToken,
    });
    expect(listRes.status).toBe(200);
    const listed = (listRes.body.items || []).find((i: any) => i.id === creatorItem.item.id);
    expect(listed).toBeTruthy();
    expect(Array.isArray(listed.media)).toBe(true);
    expect(listed.media.length).toBe(1);
    expect(listed.media[0].id).toBe(newestMedia.id);
    expect(listed.media[0].mediaType).toBe('VIDEO');
    // The list keeps its lightweight shape (no token fields)
    expect(JSON.stringify(listed)).not.toContain('accessTokenEncrypted');
  });

  it('serves the day-wise schedule window with previews, published links and unscheduled drafts', async () => {
    const marketer = await createUser('MARKETER');
    const token = tokenFor(marketer);
    const account = await createAccount(marketer.id, 'facebook', { accountName: 'Schedule FB' });

    const from = '2031-05-01T00:00:00.000Z';
    const to = '2031-05-31T23:59:59.999Z';

    // Inside window: scheduled draft + published item
    const scheduledIn = await createItem(marketer.id, {
      title: 'Schedule IN draft',
      platforms: ['facebook', 'instagram'],
      scheduledFor: new Date('2031-05-10T09:00:00.000Z'),
      caption: 'Scheduled in caption',
      targetUrl: 'https://riteshenterprises.in/sched-in',
    });
    await createMedia(scheduledIn.item.id, scheduledIn.version.id, {
      mediaType: 'IMAGE',
      fileUrl: 'https://cdn.example.com/sched-in.jpg',
    });
    await requestContentApproval({ contentItemId: scheduledIn.item.id });

    const publishedIn = await createItem(marketer.id, {
      title: 'Schedule IN published',
      platforms: ['facebook'],
      caption: 'Published in caption',
      publishedAt: new Date('2031-05-12T10:00:00.000Z'),
      status: 'PUBLISHED',
    });
    await createPublishedRow(publishedIn.item.id, publishedIn.version.id, account.id, {
      platform: 'facebook',
      externalPostId: 'fb_sched_in',
      externalUrl: 'https://www.facebook.com/fb_sched_in',
      publishedAt: new Date('2031-05-12T10:00:00.000Z'),
    });

    // Outside window
    const scheduledOut = await createItem(marketer.id, {
      title: 'Schedule OUT draft',
      platforms: ['facebook'],
      scheduledFor: new Date('2031-06-05T09:00:00.000Z'),
    });
    const publishedOut = await createItem(marketer.id, {
      title: 'Schedule OUT published',
      platforms: ['facebook'],
      publishedAt: new Date('2031-04-20T09:00:00.000Z'),
      status: 'PUBLISHED',
    });
    // Archived items never appear
    const archived = await createItem(marketer.id, {
      title: 'Schedule ARCHIVED',
      platforms: ['facebook'],
      status: 'ARCHIVED',
      scheduledFor: new Date('2031-05-15T09:00:00.000Z'),
      publishedAt: new Date('2031-05-15T09:00:00.000Z'),
    });
    // Unscheduled drafts appear only in the unscheduled list
    const unscheduled = await createItem(marketer.id, {
      title: 'Schedule UNSCHEDULED',
      platforms: ['facebook'],
      caption: 'Unscheduled caption',
      scheduledFor: null,
      publishedAt: null,
    });
    await requestContentApproval({ contentItemId: unscheduled.item.id });
    // Published item without any date must not be listed as an unscheduled draft
    const publishedNoDate = await createItem(marketer.id, {
      title: 'Schedule PUBLISHED no date',
      platforms: ['facebook'],
      status: 'PUBLISHED',
      publishedAt: null,
      scheduledFor: null,
    });

    const res = await httpJson(
      `/api/content/schedule?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      { token }
    );
    expect(res.status).toBe(200);
    expect(res.body.window).toEqual({ from, to });
    const ids: string[] = (res.body.items || []).map((i: any) => i.id);
    expect(ids).toContain(scheduledIn.item.id);
    expect(ids).toContain(publishedIn.item.id);
    expect(ids).not.toContain(scheduledOut.item.id);
    expect(ids).not.toContain(publishedOut.item.id);
    expect(ids).not.toContain(archived.item.id);
    expect(ids).not.toContain(unscheduled.item.id);
    expect(ids).not.toContain(publishedNoDate.item.id);
    // Chronological: scheduled draft (May 10) before published item with no schedule (May 12)
    expect(ids.indexOf(scheduledIn.item.id)).toBeLessThan(ids.indexOf(publishedIn.item.id));

    const inRow = (res.body.items || []).find((i: any) => i.id === scheduledIn.item.id);
    expect(inRow.scheduledFor).toBe('2031-05-10T09:00:00.000Z');
    expect(inRow.versions.length).toBe(1);
    expect(inRow.versions[0].caption).toBe('Scheduled in caption');
    expect(inRow.media.length).toBe(1);
    expect(inRow.media[0].fileUrl).toBe('https://cdn.example.com/sched-in.jpg');
    expect(inRow.approvals.length).toBeGreaterThan(0);
    expect(inRow.approvals[0].decision).toBe('PENDING');
    expect(Array.isArray(inRow.previewAccounts)).toBe(true);
    const fbPreview = (inRow.previewAccounts || []).find((a: any) => a.platform === 'facebook');
    expect(fbPreview.accountName).toBe('Schedule FB');
    expect(fbPreview.source).toBe('creator');

    const pubRow = (res.body.items || []).find((i: any) => i.id === publishedIn.item.id);
    expect(pubRow.status).toBe('PUBLISHED');
    expect(pubRow.publishedAt).toBe('2031-05-12T10:00:00.000Z');
    expect(Array.isArray(pubRow.publishedContent)).toBe(true);
    expect(pubRow.publishedContent.length).toBe(1);
    expect(pubRow.publishedContent[0].platform).toBe('facebook');
    expect(pubRow.publishedContent[0].externalUrl).toBe('https://www.facebook.com/fb_sched_in');
    expect(pubRow.publishedContent[0].socialAccount.accountName).toBe('Schedule FB');
    expect(JSON.stringify(res.body)).not.toContain('accessTokenEncrypted');

    const unschedIds: string[] = (res.body.unscheduled || []).map((i: any) => i.id);
    expect(unschedIds).toContain(unscheduled.item.id);
    expect(unschedIds).not.toContain(publishedNoDate.item.id);
    expect(unschedIds).not.toContain(scheduledIn.item.id);
    expect(unschedIds).not.toContain(archived.item.id);
    const unschedRow = (res.body.unscheduled || []).find((i: any) => i.id === unscheduled.item.id);
    expect(Array.isArray(unschedRow.previewAccounts)).toBe(true);
    expect(unschedRow.previewAccounts.some((a: any) => a.platform === 'facebook')).toBe(true);

    // Open-ended window (from only)
    const fromOnly = await httpJson(
      `/api/content/schedule?from=${encodeURIComponent('2031-05-01T00:00:00.000Z')}`,
      { token }
    );
    expect(fromOnly.status).toBe(200);
    const fromIds: string[] = (fromOnly.body.items || []).map((i: any) => i.id);
    expect(fromIds).toContain(scheduledIn.item.id);
    expect(fromIds).toContain(publishedIn.item.id);
    expect(fromIds).toContain(scheduledOut.item.id);
    expect(fromIds).not.toContain(publishedOut.item.id);
    expect(fromIds).not.toContain(archived.item.id);

    // Empty window → no items, unscheduled drafts still listed
    const empty = await httpJson(
      `/api/content/schedule?from=${encodeURIComponent('2032-01-01T00:00:00.000Z')}&to=${encodeURIComponent(
        '2032-01-31T23:59:59.999Z'
      )}`,
      { token }
    );
    expect(empty.status).toBe(200);
    expect(empty.body.items).toEqual([]);
    expect((empty.body.unscheduled || []).some((i: any) => i.id === unscheduled.item.id)).toBe(true);
  });
});
