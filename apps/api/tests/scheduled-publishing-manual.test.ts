import { describe, it, expect, vi, beforeEach } from 'vitest';

const { dbMock, whatsAppMock, integrationsMock, approvalMock } = vi.hoisted(() => ({
  dbMock: {
    auditLog: { deleteMany: vi.fn(), create: vi.fn() },
    contentItem: { findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  },
  whatsAppMock: { expireStaleApprovals: vi.fn() },
  integrationsMock: { readWhatsAppApprovalMode: vi.fn() },
  approvalMock: {
    requestContentApproval: vi.fn(),
    invalidateContentApproval: vi.fn(),
    validateApprovalForPublish: vi.fn(),
    socialPlatformsOf: vi.fn(() => []),
  },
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
vi.mock('../src/services/social-publishing', () => ({ socialPublishingService: {} }));

import { runScheduledPublishing } from '../src/services/scheduled-publishing';

const NOW = new Date('2026-12-27T10:00:00.000Z');

function dueDraft() {
  return {
    id: 'item-draft-1',
    title: 'Scheduled draft awaiting approval',
    scheduledFor: new Date(NOW.getTime() + 2 * 60 * 60 * 1000),
    versions: [{ id: 'ver-1', versionNumber: 1, caption: 'Caption' }],
  };
}

describe('runScheduledPublishing WhatsApp approval mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.auditLog.create.mockResolvedValue({});
    dbMock.auditLog.deleteMany.mockResolvedValue({ count: 0 });
    whatsAppMock.expireStaleApprovals.mockResolvedValue(0);
    dbMock.contentItem.findMany.mockResolvedValueOnce([dueDraft()]).mockResolvedValueOnce([]);
  });

  it('skips automatic approval requests in manual WhatsApp mode (no provider call, no request)', async () => {
    integrationsMock.readWhatsAppApprovalMode.mockResolvedValue('manual');

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    expect(approvalMock.requestContentApproval).not.toHaveBeenCalled();
    expect(summary.approvalRequests).toHaveLength(1);
    expect(summary.approvalRequests[0]).toMatchObject({
      contentItemId: 'item-draft-1',
      approvalRequested: false,
      skipped: expect.stringContaining('Manual WhatsApp approval mode'),
    });
    expect(summary.published).toEqual([]);
  });

  it('still requests approval automatically in automatic mode', async () => {
    integrationsMock.readWhatsAppApprovalMode.mockResolvedValue('auto');
    approvalMock.requestContentApproval.mockResolvedValue({
      approvalId: 'approval-1',
      expiresAt: new Date(NOW.getTime() + 48 * 60 * 60 * 1000),
      sendResult: { messageSid: 'wamid.1', success: true },
      mock: false,
      provider: 'meta-whatsapp-business',
      manual: false,
      approvalCode: 'approval',
      contentItemId: 'item-draft-1',
      contentVersionId: 'ver-1',
    });

    const summary = await runScheduledPublishing({ now: NOW, leadHours: 24 });

    expect(approvalMock.requestContentApproval).toHaveBeenCalledTimes(1);
    expect(approvalMock.requestContentApproval).toHaveBeenCalledWith({
      contentItemId: 'item-draft-1',
      actorUserId: null,
    });
    expect(summary.approvalRequests[0]).toMatchObject({
      approvalRequested: true,
      approvalId: 'approval-1',
      provider: 'meta-whatsapp-business',
    });
  });
});
