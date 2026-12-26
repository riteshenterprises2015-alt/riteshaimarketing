import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db } from '../src/lib/db';
import { env } from '../src/config';
import { encrypt } from '../src/lib/encryption';
import {
  requestContentApproval,
  validateApprovalForPublish,
  invalidateContentApproval,
  ApprovalFlowError,
} from '../src/services/content-approval';
import { whatsAppService } from '../src/services/whatsapp';
import { runScheduledPublishing } from '../src/services/scheduled-publishing';

let dbOk = false;
try {
  await db.$queryRaw`SELECT 1`;
  dbOk = true;
} catch {
  dbOk = false;
}

const OWNER_PHONE = env.OWNER_WHATSAPP_NUMBER || '+919604919747';
const createdUserIds: string[] = [];
const createdItemIds: string[] = [];
const createdAccountIds: string[] = [];

async function createTestUser(role = 'OWNER') {
  const user = await db.user.create({
    data: {
      email: `approval-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`,
      passwordHash: 'not-a-real-hash',
      fullName: 'Approval Flow Test Owner',
      role: role as any,
      isActive: true,
    },
  });
  createdUserIds.push(user.id);
  return user;
}

async function createItem(
  userId: string,
  opts: {
    caption?: string;
    targetUrl?: string | null;
    scheduledFor?: Date | null;
    platforms?: string[];
    status?: any;
  } = {}
) {
  const item = await db.contentItem.create({
    data: {
      title: `Approval flow test ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      format: 'image_post',
      targetPlatforms: opts.platforms ?? ['facebook'],
      status: opts.status ?? 'DRAFT',
      targetUrl: opts.targetUrl ?? null,
      scheduledFor: opts.scheduledFor ?? null,
      createdBy: userId,
    },
  });
  createdItemIds.push(item.id);
  const version = await db.contentVersion.create({
    data: {
      contentItemId: item.id,
      versionNumber: 1,
      caption: opts.caption ?? 'Approved message body',
      hashtags: ['#Test'],
      createdBy: userId,
    },
  });
  return { item, version };
}

async function createSocialAccount(userId: string, platform = 'facebook') {
  const account = await db.socialAccount.create({
    data: {
      userId,
      platform,
      accountName: `Test ${platform} account`,
      accountId: `test-${platform}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageId: 'page-test-1',
      accessTokenEncrypted: encrypt('fake-access-token-for-tests'),
      isActive: true,
    },
  });
  createdAccountIds.push(account.id);
  return account;
}

afterAll(async () => {
  if (!dbOk) return;
  try {
    const approvals = await db.approval.findMany({
      where: { contentItemId: { in: createdItemIds } },
      select: { id: true },
    });
    await db.publishedContent.deleteMany({ where: { contentItemId: { in: createdItemIds } } });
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
          { resourceId: { in: [...createdItemIds, ...approvals.map((a) => a.id)] } },
        ],
      },
    });
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  } catch (err: any) {
    console.error('Cleanup failed:', err?.message);
  }
  await db.$disconnect().catch(() => {});
});

describe.skipIf(!dbOk)('Approval-gated publishing flow (real local DB, mock WhatsApp)', () => {
  beforeAll(async () => {
    expect(await whatsAppService.isMock()).toBe(true);
  });

  it('creates a pending approval with an exact snapshot of message, URL, media and platforms', async () => {
    const owner = await createTestUser();
    const { item, version } = await createItem(owner.id, {
      caption: 'Big sale on MargERP billing software',
      targetUrl: 'https://riteshenterprises.in/offer',
      platforms: ['facebook', 'instagram'],
    });
    await db.generatedMedia.create({
      data: {
        contentItemId: item.id,
        contentVersionId: version.id,
        mediaType: 'IMAGE',
        provider: 'external',
        fileUrl: 'https://cdn.example.com/offer.jpg',
        mimeType: 'image/jpeg',
        status: 'READY',
        readyAt: new Date(),
      },
    });

    const res = await requestContentApproval({ contentItemId: item.id });
    expect(res.sendResult.success).toBe(true);
    expect(res.mock).toBe(true);

    const approval = await db.approval.findUniqueOrThrow({ where: { id: res.approvalId } });
    expect(approval.decision).toBe('PENDING');
    expect(approval.whatsappTo).toBe(OWNER_PHONE);
    expect(approval.previewCaption).toBe('Big sale on MargERP billing software');
    expect(approval.previewTargetUrl).toBe('https://riteshenterprises.in/offer');
    expect(approval.previewMediaUrl).toBe('https://cdn.example.com/offer.jpg');
    expect(approval.previewMediaType).toBe('image');
    expect(approval.previewPlatforms).toEqual(['facebook', 'instagram']);

    const pendingItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(pendingItem.status).toBe('PENDING_APPROVAL');

    // Duplicate pending request for the same version is blocked.
    await expect(requestContentApproval({ contentItemId: item.id })).rejects.toBeInstanceOf(
      ApprovalFlowError
    );

    // Before approval, publishing validation must fail.
    const before = await validateApprovalForPublish({ item: pendingItem, version });
    expect(before.valid).toBe(false);
  });

  it('WhatsApp APPROVE <code> approves the exact snapshot and enables valid matching publish checks only', async () => {
    const owner = await createTestUser();
    const { item, version } = await createItem(owner.id, {
      caption: 'Original approved caption',
      targetUrl: 'https://riteshenterprises.in/original',
      platforms: ['facebook'],
    });

    const res = await requestContentApproval({ contentItemId: item.id });
    const code = res.approvalId.replace(/-/g, '').slice(0, 8);

    // Wrong code does not approve.
    const wrong = await whatsAppService.processInboundDecision({
      messageSid: `test-wrong-${Date.now()}`,
      from: OWNER_PHONE,
      body: 'APPROVE deadbeef',
      timestamp: new Date().toISOString(),
    });
    expect(wrong.decision).not.toBe('approved');

    const decision = await whatsAppService.processInboundDecision({
      messageSid: `test-approve-${Date.now()}`,
      from: OWNER_PHONE,
      body: `APPROVE ${code}`,
      timestamp: new Date().toISOString(),
    });
    expect(decision.decision).toBe('approved');
    expect(decision.approvalId).toBe(res.approvalId);

    const approvedItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(approvedItem.status).toBe('APPROVED');
    expect(approvedItem.approvedVersionId).toBe(version.id);
    expect(approvedItem.approvalExpiresAt).toBeTruthy();

    const valid = await validateApprovalForPublish({
      item: approvedItem,
      version,
      platform: 'facebook',
    });
    expect(valid.valid).toBe(true);
    expect(valid.approvalId).toBe(res.approvalId);

    // Not approved for instagram.
    const wrongPlatform = await validateApprovalForPublish({
      item: approvedItem,
      version,
      platform: 'instagram',
    });
    expect(wrongPlatform.valid).toBe(false);

    // URL changed after approval (even directly in DB) → blocked.
    await db.contentItem.update({
      where: { id: item.id },
      data: { targetUrl: 'https://riteshenterprises.in/changed-after-approval' },
    });
    const changedUrlItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    const urlCheck = await validateApprovalForPublish({ item: changedUrlItem, version });
    expect(urlCheck.valid).toBe(false);
    expect(urlCheck.reason).toMatch(/URL changed/i);

    // Restore URL, then change caption directly → blocked.
    await db.contentItem.update({
      where: { id: item.id },
      data: { targetUrl: 'https://riteshenterprises.in/original' },
    });
    await db.contentVersion.update({
      where: { id: version.id },
      data: { caption: 'Changed caption not approved' },
    });
    const restoredItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    const changedVersion = await db.contentVersion.findUniqueOrThrow({ where: { id: version.id } });
    const captionCheck = await validateApprovalForPublish({
      item: restoredItem,
      version: changedVersion,
    });
    expect(captionCheck.valid).toBe(false);
    expect(captionCheck.reason).toMatch(/caption changed/i);

    // Invalidate explicitly (as any content route does) → approval state cleared.
    const inv = await invalidateContentApproval(item.id, 'test invalidation');
    expect(inv.invalidated).toBe(true);
    const invalidatedItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(invalidatedItem.status).toBe('DRAFT');
    expect(invalidatedItem.approvedVersionId).toBeNull();
    const afterInvalidation = await validateApprovalForPublish({
      item: invalidatedItem,
      version: changedVersion,
    });
    expect(afterInvalidation.valid).toBe(false);
  });

  it('WhatsApp REJECT and MODIFY never produce publishable approval', async () => {
    const owner = await createTestUser();
    const { item, version } = await createItem(owner.id);

    const res1 = await requestContentApproval({ contentItemId: item.id });
    const code1 = res1.approvalId.replace(/-/g, '').slice(0, 8);
    await whatsAppService.processInboundDecision({
      messageSid: `test-reject-${Date.now()}`,
      from: OWNER_PHONE,
      body: `REJECT ${code1} not suitable`,
      timestamp: new Date().toISOString(),
    });
    let current = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(current.status).toBe('REJECTED');
    expect((await validateApprovalForPublish({ item: current, version })).valid).toBe(false);

    // Rejected item should not be auto-requested nor auto-published by cron.
    const due = new Date(Date.now() + 5 * 60 * 1000);
    await db.contentItem.update({ where: { id: item.id }, data: { scheduledFor: due } });
    const cronSummary = await runScheduledPublishing({ now: new Date(), leadHours: 24 });
    expect(
      cronSummary.approvalRequests.some((r) => r.contentItemId === item.id && r.approvalRequested)
    ).toBe(false);
    expect(cronSummary.published.some((p) => p.contentItemId === item.id)).toBe(false);

    // Fresh request after reset to draft → MODIFY keeps it unpublishable.
    await db.contentItem.update({ where: { id: item.id }, data: { status: 'DRAFT', scheduledFor: null } });
    const res2 = await requestContentApproval({ contentItemId: item.id });
    const code2 = res2.approvalId.replace(/-/g, '').slice(0, 8);
    await whatsAppService.processInboundDecision({
      messageSid: `test-modify-${Date.now()}`,
      from: OWNER_PHONE,
      body: `MODIFY ${code2} please change the price`,
      timestamp: new Date().toISOString(),
    });
    current = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(current.status).toBe('MODIFICATION_REQUESTED');
    expect((await validateApprovalForPublish({ item: current, version })).valid).toBe(false);
  });

  it('cron auto-requests approval for due scheduled drafts, publishes only after approval, and is idempotent', async () => {
    const owner = await createTestUser();
    const account = await createSocialAccount(owner.id, 'facebook');
    const due = new Date(Date.now() + 10 * 60 * 1000);
    const { item, version } = await createItem(owner.id, {
      caption: 'Scheduled cron test caption',
      targetUrl: 'https://riteshenterprises.in/cron-test',
      scheduledFor: due,
      platforms: ['facebook'],
    });

    const now1 = new Date();
    const firstRun = await runScheduledPublishing({ now: now1, leadHours: 24 });

    // Draft came due within lead window → approval requested, still nothing published.
    const req = firstRun.approvalRequests.find((r) => r.contentItemId === item.id);
    expect(req?.approvalRequested).toBe(true);
    expect(req?.approvalId).toBeTruthy();
    expect(req?.mock).toBe(true);
    expect(firstRun.published.some((p) => p.contentItemId === item.id)).toBe(false);

    const pendingItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(pendingItem.status).toBe('PENDING_APPROVAL');

    // Not due yet (scheduled in future relative to now1) → not published even after approval? approve now, run with now = due+1min.
    const approvalId = req!.approvalId!;
    const code = approvalId.replace(/-/g, '').slice(0, 8);
    const decision = await whatsAppService.processInboundDecision({
      messageSid: `test-cron-approve-${Date.now()}`,
      from: OWNER_PHONE,
      body: `APPROVE ${code}`,
      timestamp: new Date().toISOString(),
    });
    expect(decision.decision).toBe('approved');

    // Mock the Facebook Graph API call so the real publish service runs end-to-end.
    const originalFetch = global.fetch;
    const fetchCalls: Array<{ url: string; body: any }> = [];
    global.fetch = (async (url: any, init?: any) => {
      let parsed: any = null;
      try {
        parsed = init?.body ? JSON.parse(String(init.body)) : null;
      } catch {
        parsed = null;
      }
      fetchCalls.push({ url: String(url), body: parsed });
      return {
        ok: true,
        json: async () => ({ id: 'fb-post-123', post_id: 'page_post_123' }),
        text: async () => '',
      } as any;
    }) as any;

    try {
      const dueRunAt = new Date(due.getTime() + 60 * 1000);
      const secondRun = await runScheduledPublishing({ now: dueRunAt, leadHours: 24 });
      const pub = secondRun.published.find((p) => p.contentItemId === item.id);
      expect(pub?.success).toBe(true);
      expect(pub?.platform).toBe('facebook');
      expect(pub?.accountId).toBe(account.id);
      expect(fetchCalls.length).toBe(1);
      expect(fetchCalls[0].url).toContain('/page-test-1/feed');
      expect(String(fetchCalls[0].body?.message || '')).toContain('Scheduled cron test caption');
      expect(String(fetchCalls[0].body?.message || '')).toContain('https://riteshenterprises.in/cron-test');

      const publishedItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
      expect(publishedItem.status).toBe('PUBLISHED');
      expect(publishedItem.publishedAt).toBeTruthy();

      const rows = await db.publishedContent.findMany({
        where: { contentItemId: item.id, contentVersionId: version.id },
      });
      expect(rows.length).toBe(1);
      expect(rows[0].status).toBe('PUBLISHED');
      expect(rows[0].approvalId).toBe(approvalId);
      expect(rows[0].scheduledFor).toBeTruthy();
      expect(rows[0].externalPostId).toBe('fb-post-123');

      // Running again at the same time is idempotent — no duplicate publish.
      await runScheduledPublishing({ now: dueRunAt, leadHours: 24 });
      expect(fetchCalls.length).toBe(1);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('cron never publishes expired approvals and resets them to DRAFT', async () => {
    const owner = await createTestUser();
    await createSocialAccount(owner.id, 'facebook');
    const due = new Date(Date.now() + 10 * 60 * 1000);
    const { item } = await createItem(owner.id, {
      caption: 'Expired approval cron test',
      scheduledFor: due,
      platforms: ['facebook'],
    });

    const res = await requestContentApproval({ contentItemId: item.id });
    const code = res.approvalId.replace(/-/g, '').slice(0, 8);
    await whatsAppService.processInboundDecision({
      messageSid: `test-expired-approve-${Date.now()}`,
      from: OWNER_PHONE,
      body: `APPROVE ${code}`,
      timestamp: new Date().toISOString(),
    });

    const approvedItem = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(approvedItem.status).toBe('APPROVED');

    const originalFetch = global.fetch;
    const fetchSpy = async () => {
      throw new Error('fetch must not be called when approval is expired');
    };
    global.fetch = fetchSpy as any;
    try {
      // 48h TTL + 24h grace after scheduledFor: jump far beyond expiry.
      const wayLater = new Date(due.getTime() + 10 * 24 * 60 * 60 * 1000);
      const run = await runScheduledPublishing({ now: wayLater, leadHours: 24 });
      expect(run.published.some((p) => p.contentItemId === item.id && p.success)).toBe(false);

      const after = await db.contentItem.findUniqueOrThrow({ where: { id: item.id } });
      expect(after.status).toBe('DRAFT');
      expect(after.approvedVersionId).toBeNull();
    } finally {
      global.fetch = originalFetch;
    }
  });
});
