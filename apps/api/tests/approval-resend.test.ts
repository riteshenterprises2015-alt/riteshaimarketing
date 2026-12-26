import { describe, it, expect, vi, beforeEach } from 'vitest';

const { dbMock, whatsAppMock } = vi.hoisted(() => ({
  dbMock: {
    contentItem: { findUnique: vi.fn(), update: vi.fn() },
    approval: { update: vi.fn() },
    auditLog: { create: vi.fn() },
    generatedMedia: { findMany: vi.fn() },
  },
  whatsAppMock: {
    getResolvedConfig: vi.fn(),
    resendApproval: vi.fn(),
    sendForApproval: vi.fn(),
  },
}));

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/services/whatsapp', () => ({ whatsAppService: whatsAppMock }));
vi.mock('../src/services/media', () => ({ getMediaPublicUrl: vi.fn() }));

import { requestContentApproval } from '../src/services/content-approval';

const NOW = Date.now();
const OWNER = '+919604919747';

function pendingApproval(overrides: Record<string, any> = {}) {
  return {
    id: 'e40113c7-a839-44b1-9571-660d3d066be5',
    contentItemId: 'item-1',
    contentVersionId: 'ver-2',
    whatsappTo: OWNER,
    decision: 'PENDING',
    expiresAt: new Date(NOW + 60 * 60 * 1000),
    previewCaption: 'Frozen caption from the original request',
    previewMediaUrl: 'https://cdn.example.com/frozen.jpg',
    previewMediaType: 'image',
    previewTargetUrl: 'https://riteshenterprises.in/frozen',
    previewPlatforms: ['facebook'],
    ...overrides,
  };
}

function itemWith(approvals: any[], overrides: Record<string, any> = {}) {
  return {
    id: 'item-1',
    title: 'Pharma Expiry & Collection Fixes',
    targetUrl: 'https://riteshenterprises.in/frozen',
    targetPlatforms: ['facebook'],
    scheduledFor: null,
    versions: [
      {
        id: 'ver-2',
        versionNumber: 2,
        caption: 'Latest caption',
        hashtags: ['MargERP', 'Pharma'],
      },
    ],
    approvals,
    ...overrides,
  };
}

describe('requestContentApproval pending resend flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.contentItem.findUnique.mockResolvedValue(null);
    dbMock.contentItem.update.mockResolvedValue({});
    dbMock.approval.update.mockResolvedValue({});
    dbMock.auditLog.create.mockResolvedValue({});
    dbMock.generatedMedia.findMany.mockResolvedValue([]);
    whatsAppMock.getResolvedConfig.mockResolvedValue({
      ownerWhatsAppNumber: OWNER,
      mock: false,
      provider: 'meta-whatsapp-business',
    });
  });

  it('keeps throwing 409 for automatic/cron callers when a matching pending approval exists', async () => {
    const pending = pendingApproval();
    dbMock.contentItem.findUnique.mockResolvedValueOnce(itemWith([pending]));

    await expect(
      requestContentApproval({ contentItemId: 'item-1' })
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(whatsAppMock.resendApproval).not.toHaveBeenCalled();
    expect(whatsAppMock.sendForApproval).not.toHaveBeenCalled();
  });

  it('re-sends the same pending approval on explicit user action instead of creating a duplicate', async () => {
    const pending = pendingApproval();
    dbMock.contentItem.findUnique.mockResolvedValueOnce(itemWith([pending]));
    whatsAppMock.resendApproval.mockResolvedValue({
      approvalId: pending.id,
      sendResult: { messageSid: 'wamid.NEW', success: true },
      expiresAt: pending.expiresAt,
      mock: false,
      provider: 'meta-whatsapp-business',
      resent: true,
    });

    const result = await requestContentApproval({
      contentItemId: 'item-1',
      actorUserId: 'user-owner',
      resendPending: true,
    });

    expect(result).toMatchObject({
      approvalId: pending.id,
      expiresAt: pending.expiresAt,
      resent: true,
      provider: 'meta-whatsapp-business',
      sendResult: { success: true, messageSid: 'wamid.NEW' },
    });
    expect(whatsAppMock.resendApproval).toHaveBeenCalledTimes(1);
    expect(whatsAppMock.resendApproval).toHaveBeenCalledWith(pending, {
      title: 'Pharma Expiry & Collection Fixes',
      hashtags: ['MargERP', 'Pharma'],
      scheduledFor: null,
      whatsappTo: OWNER,
    });
    // Must not create a new approval row or expire the matching pending one.
    expect(whatsAppMock.sendForApproval).not.toHaveBeenCalled();
    expect(dbMock.approval.update).not.toHaveBeenCalled();
    expect(dbMock.contentItem.update).toHaveBeenCalledWith({
      where: { id: 'item-1' },
      data: expect.objectContaining({ status: 'PENDING_APPROVAL' }),
    });
  });

  it('keeps the pending approval PENDING and records the error when a resend fails', async () => {
    const pending = pendingApproval();
    const failure = 'Meta WhatsApp error 131047: 24-hour WhatsApp reply window is closed.';
    dbMock.contentItem.findUnique.mockResolvedValueOnce(itemWith([pending]));
    whatsAppMock.resendApproval.mockResolvedValue({
      approvalId: pending.id,
      sendResult: { messageSid: null, success: false, error: failure },
      expiresAt: pending.expiresAt,
      mock: false,
      provider: 'meta-whatsapp-business',
      resent: true,
    });

    const result = await requestContentApproval({
      contentItemId: 'item-1',
      actorUserId: 'user-owner',
      resendPending: true,
    });

    expect(result.resent).toBe(true);
    expect(result.sendResult).toMatchObject({ success: false, error: failure });
    expect(whatsAppMock.sendForApproval).not.toHaveBeenCalled();
    expect(dbMock.approval.update).not.toHaveBeenCalled();
    expect(dbMock.contentItem.update).not.toHaveBeenCalled();
    expect(dbMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'whatsapp_approval_resend_failed',
        resourceType: 'approval',
        resourceId: pending.id,
        details: expect.objectContaining({ error: failure }),
      }),
    });
  });

  it('expires an obsolete pending approval for an older version and requests fresh approval for the latest version', async () => {
    const oldPending = pendingApproval({
      id: 'old-approval-id',
      contentVersionId: 'ver-1',
    });
    dbMock.contentItem.findUnique.mockResolvedValueOnce(itemWith([oldPending]));
    whatsAppMock.sendForApproval.mockResolvedValue({
      approvalId: 'new-approval-id',
      sendResult: { messageSid: 'wamid.FRESH', success: true },
      expiresAt: new Date(NOW + 48 * 60 * 60 * 1000),
      mock: false,
      provider: 'meta-whatsapp-business',
    });

    const result = await requestContentApproval({
      contentItemId: 'item-1',
      actorUserId: 'user-owner',
      resendPending: true,
    });

    expect(dbMock.approval.update).toHaveBeenCalledWith({
      where: { id: 'old-approval-id' },
      data: { decision: 'EXPIRED' },
    });
    expect(whatsAppMock.resendApproval).not.toHaveBeenCalled();
    expect(whatsAppMock.sendForApproval).toHaveBeenCalledTimes(1);
    expect(result.approvalId).toBe('new-approval-id');
    expect(result.resent).toBeUndefined();
  });
});
