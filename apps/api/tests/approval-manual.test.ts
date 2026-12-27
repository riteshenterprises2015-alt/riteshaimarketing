import { describe, it, expect, vi, beforeEach } from 'vitest';

const { dbMock, whatsAppMock } = vi.hoisted(() => ({
  dbMock: {
    contentItem: { findUnique: vi.fn(), update: vi.fn() },
    approval: { create: vi.fn(), update: vi.fn() },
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
vi.mock('../src/services/media', () => ({ getMediaPublicUrl: vi.fn((id: string) => `https://cdn.example.com/${id}.jpg`) }));

import {
  approvalCodeFor,
  buildManualApprovalMessage,
  buildManualWhatsAppLink,
  requestContentApproval,
} from '../src/services/content-approval';

const NOW = Date.now();
const OWNER = '+919604919747';

function itemWith(approvals: any[] = [], overrides: Record<string, any> = {}) {
  return {
    id: 'item-1',
    title: 'Pharma Expiry & Collection Fixes',
    targetUrl: 'https://riteshenterprises.in/post',
    targetPlatforms: ['facebook', 'instagram'],
    scheduledFor: new Date(NOW + 24 * 60 * 60 * 1000),
    versions: [
      {
        id: 'ver-2',
        versionNumber: 2,
        caption: 'Exact caption for approval',
        hashtags: ['MargERP'],
      },
    ],
    approvals,
    ...overrides,
  };
}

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

describe('manual WhatsApp approval helpers', () => {
  it('builds a plain message with approval code, snapshot and instructions', () => {
    const code = approvalCodeFor('e40113c7-a839-44b1-9571-660d3d066be5');
    expect(code).toBe('e40113c7');
    const message = buildManualApprovalMessage({
      approvalCode: code,
      title: 'Pharma Expiry & Collection Fixes',
      caption: 'Exact caption for approval',
      targetUrl: 'https://riteshenterprises.in/post',
      platforms: ['facebook', 'instagram'],
      mediaUrl: 'https://cdn.example.com/frozen.jpg',
      expiresAt: new Date(NOW + 60 * 60 * 1000),
    });
    expect(message).toContain('*Manual WhatsApp Approval Request*');
    expect(message).toContain('Approval code: e40113c7');
    expect(message).toContain('APPROVE e40113c7');
    expect(message).toContain('Exact caption for approval');
    expect(message).toContain('Platforms: facebook, instagram');
    expect(message).toContain('mark Approved or Rejected on the website Approvals page');
    expect(message).not.toContain('undefined');
  });

  it('builds a wa.me link for the owner number with the message prefilled', () => {
    const url = buildManualWhatsAppLink(OWNER, 'APPROVE e40113c7');
    expect(url.startsWith('https://wa.me/919604919747?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1])).toBe('APPROVE e40113c7');
  });
});

describe('requestContentApproval in manual WhatsApp mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.contentItem.findUnique.mockResolvedValue(null);
    dbMock.contentItem.update.mockResolvedValue({});
    dbMock.approval.create.mockResolvedValue({});
    dbMock.approval.update.mockResolvedValue({});
    dbMock.auditLog.create.mockResolvedValue({});
    dbMock.generatedMedia.findMany.mockResolvedValue([]);
    whatsAppMock.getResolvedConfig.mockResolvedValue({
      approvalMode: 'manual',
      ownerWhatsAppNumber: OWNER,
      mock: true,
      provider: 'mock',
    });
  });

  it('creates a PENDING approval snapshot without calling any WhatsApp provider', async () => {
    dbMock.contentItem.findUnique.mockResolvedValueOnce(itemWith());

    const result = await requestContentApproval({
      contentItemId: 'item-1',
      actorUserId: 'user-owner',
      resendPending: true,
    });

    expect(result.manual).toBe(true);
    expect(result.resent).toBeUndefined();
    expect(result.provider).toBe('mock');
    expect(result.mock).toBe(false);
    expect(result.sendResult).toEqual({ messageSid: null, success: true });
    expect(result.approvalCode).toBe(approvalCodeFor(result.approvalId));
    expect(result.manualMessage).toContain(`Approval code: ${result.approvalCode}`);
    expect(result.whatsappUrl).toContain('https://wa.me/919604919747?text=');

    expect(whatsAppMock.sendForApproval).not.toHaveBeenCalled();
    expect(whatsAppMock.resendApproval).not.toHaveBeenCalled();
    expect(dbMock.approval.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: result.approvalId,
        contentItemId: 'item-1',
        contentVersionId: 'ver-2',
        whatsappMessageSid: null,
        whatsappTo: OWNER,
        decision: 'PENDING',
        previewCaption: 'Exact caption for approval',
        previewTargetUrl: 'https://riteshenterprises.in/post',
        previewPlatforms: ['facebook', 'instagram'],
      }),
    });
    expect(dbMock.contentItem.update).toHaveBeenCalledWith({
      where: { id: 'item-1' },
      data: expect.objectContaining({ status: 'PENDING_APPROVAL' }),
    });
    expect(dbMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'whatsapp_approval_manual_requested',
        resourceId: result.approvalId,
      }),
    });
  });

  it('reuses the same pending approval/code on explicit resend without a provider call', async () => {
    const pending = pendingApproval();
    dbMock.contentItem.findUnique.mockResolvedValueOnce(itemWith([pending]));

    const result = await requestContentApproval({
      contentItemId: 'item-1',
      actorUserId: 'user-owner',
      resendPending: true,
    });

    expect(result).toMatchObject({
      approvalId: pending.id,
      approvalCode: 'e40113c7',
      manual: true,
      resent: true,
      provider: 'mock',
      mock: false,
      sendResult: { messageSid: null, success: true },
    });
    expect(result.manualMessage).toContain('Frozen caption from the original request');
    expect(result.manualMessage).toContain('https://riteshenterprises.in/frozen');
    expect(whatsAppMock.sendForApproval).not.toHaveBeenCalled();
    expect(whatsAppMock.resendApproval).not.toHaveBeenCalled();
    expect(dbMock.approval.create).not.toHaveBeenCalled();
    expect(dbMock.approval.update).not.toHaveBeenCalled();
  });

  it('keeps cron/automatic callers from silently resending an existing pending approval', async () => {
    const pending = pendingApproval();
    dbMock.contentItem.findUnique.mockResolvedValueOnce(itemWith([pending]));

    await expect(requestContentApproval({ contentItemId: 'item-1' })).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(whatsAppMock.sendForApproval).not.toHaveBeenCalled();
    expect(whatsAppMock.resendApproval).not.toHaveBeenCalled();
  });

  it('keeps automatic mode calling the configured WhatsApp provider', async () => {
    whatsAppMock.getResolvedConfig.mockResolvedValueOnce({
      approvalMode: 'auto',
      ownerWhatsAppNumber: OWNER,
      mock: false,
      provider: 'meta-whatsapp-business',
    });
    dbMock.contentItem.findUnique.mockResolvedValueOnce(itemWith());
    whatsAppMock.sendForApproval.mockResolvedValueOnce({
      approvalId: 'c0ffee00-1234-5678-9abc-def012345678',
      sendResult: { messageSid: 'wamid.OK', success: true },
      expiresAt: new Date(NOW + 48 * 60 * 60 * 1000),
      mock: false,
      provider: 'meta-whatsapp-business',
    });

    const result = await requestContentApproval({
      contentItemId: 'item-1',
      actorUserId: 'user-owner',
      resendPending: true,
    });

    expect(result.manual).toBe(false);
    expect(result.approvalCode).toBe('c0ffee00');
    expect(result.sendResult).toEqual({ messageSid: 'wamid.OK', success: true });
    expect(whatsAppMock.sendForApproval).toHaveBeenCalledTimes(1);
    expect(dbMock.approval.create).not.toHaveBeenCalled();
  });
});
