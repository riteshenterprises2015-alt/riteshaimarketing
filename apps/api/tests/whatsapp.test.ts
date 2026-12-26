import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { whatsAppService, normalizePhoneNumber, toTwilioAddress, toMetaAddress } from '../src/services/whatsapp';
import { extractWebhookMessage, extractMetaStatusUpdates } from '../src/modules/whatsapp/routes';
import { PrismaClient } from '@prisma/client';

let db: PrismaClient | null = null;
let canConnectToDb = false;

beforeAll(async () => {
  try {
    db = new PrismaClient();
    await db.$connect();
    canConnectToDb = true;
  } catch {
    canConnectToDb = false;
  }
});

afterAll(async () => {
  if (db) {
    await db.$disconnect().catch(() => {});
  }
});

describe.skipIf(!canConnectToDb)('WhatsApp Approval Service (requires DB)', () => {
  it('whatsappService is initialized', () => {
    expect(whatsAppService).toBeDefined();
    expect(typeof whatsAppService.sendForApproval).toBe('function');
    expect(typeof whatsAppService.processInboundDecision).toBe('function');
    expect(typeof whatsAppService.expireStaleApprovals).toBe('function');
  });

  it('provider name is twilio, meta-whatsapp-business or mock', async () => {
    const provider = await whatsAppService.getProviderName();
    expect(['twilio', 'meta-whatsapp-business', 'mock']).toContain(provider);
  });

  it('processInboundDecision parses APPROVE', async () => {
    const result = await whatsAppService.processInboundDecision({
      messageSid: 'test-sid-1',
      from: '+919876543210',
      body: 'APPROVE',
      timestamp: new Date().toISOString(),
    });
    expect(['approved', 'pending', 'expired']).toContain(result.decision);
  });

  it('processInboundDecision parses REJECT', async () => {
    const result = await whatsAppService.processInboundDecision({
      messageSid: 'test-sid-2',
      from: '+919876543210',
      body: 'REJECT',
      timestamp: new Date().toISOString(),
    });
    expect(['rejected', 'pending', 'expired']).toContain(result.decision);
  });

  it('processInboundDecision parses MODIFY', async () => {
    const result = await whatsAppService.processInboundDecision({
      messageSid: 'test-sid-3',
      from: '+919876543210',
      body: 'MODIFY change the caption',
      timestamp: new Date().toISOString(),
    });
    expect(['modification_requested', 'pending', 'expired']).toContain(result.decision);
  });

  it('expireStaleApprovals returns a number', async () => {
    const count = await whatsAppService.expireStaleApprovals();
    expect(typeof count).toBe('number');
    expect(count).toBeGreaterThanOrEqual(0);
  });
});

describe('WhatsApp phone normalization', () => {
  it('normalizes Indian numbers to E.164', () => {
    expect(normalizePhoneNumber('9604919747')).toBe('+919604919747');
    expect(normalizePhoneNumber('09604919747')).toBe('+919604919747');
    expect(normalizePhoneNumber('+91 96049 19747')).toBe('+919604919747');
    expect(normalizePhoneNumber('whatsapp:+919604919747')).toBe('+919604919747');
    expect(normalizePhoneNumber('919604919747')).toBe('+919604919747');
  });

  it('builds provider-specific addresses', () => {
    expect(toTwilioAddress('+919604919747')).toBe('whatsapp:+919604919747');
    expect(toTwilioAddress('whatsapp:+14155238886')).toBe('whatsapp:+14155238886');
    expect(toTwilioAddress('9604919747')).toBe('whatsapp:+919604919747');
    expect(toMetaAddress('+919604919747')).toBe('919604919747');
    expect(toMetaAddress('whatsapp:+919604919747')).toBe('919604919747');
  });
});

// Service-level tests that don't require a database
describe('WhatsApp Service (no DB)', () => {
  it('whatsappService is initialized', () => {
    expect(whatsAppService).toBeDefined();
  });

  it('provider name is valid', async () => {
    const provider = await whatsAppService.getProviderName();
    expect(['twilio', 'meta-whatsapp-business', 'mock']).toContain(provider);
  });

  it('isConfigured returns boolean', async () => {
    expect(typeof (await whatsAppService.isConfigured())).toBe('boolean');
  });
});

describe('Meta WhatsApp status webhooks', () => {
  const failedDeliveryPayload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: '1491684799072892',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { phone_number_id: '1477892298749016' },
              statuses: [
                {
                  id: 'wamid.TEST',
                  status: 'failed',
                  timestamp: '1798290249',
                  recipient_id: '919604919747',
                  errors: [
                    {
                      code: 131047,
                      title: 'Re-engagement message',
                      message: 'More than 24 hours have passed since the recipient last replied',
                      href: 'https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes/',
                    },
                  ],
                },
              ],
            },
          },
        ],
      },
    ],
  };

  it('still classifies status-only payloads as ignored inbound messages', () => {
    expect(extractWebhookMessage(failedDeliveryPayload)).toEqual({ kind: 'ignored' });
  });

  it('extracts failed delivery statuses with error details', () => {
    const updates = extractMetaStatusUpdates(failedDeliveryPayload);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toEqual({
      messageId: 'wamid.TEST',
      status: 'failed',
      recipientId: '919604919747',
      timestamp: '2026-12-26T13:04:09.000Z',
      errors: [expect.objectContaining({ code: 131047, title: 'Re-engagement message' })],
    });
  });

  it('returns no status updates for an inbound message payload', () => {
    const payload = {
      entry: [{ changes: [{ value: { messages: [{ id: 'wamid.IN', from: '919604919747', timestamp: '1798290249', text: { body: 'APPROVE' } }] } }] }],
    };
    expect(extractMetaStatusUpdates(payload)).toEqual([]);
  });
});
