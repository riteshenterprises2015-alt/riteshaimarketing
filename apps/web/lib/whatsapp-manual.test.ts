import { describe, it, expect } from 'vitest';
import {
  approvalCodeFor,
  buildManualApprovalMessage,
  manualApprovalShare,
  manualWhatsAppUrl,
  normalizeWhatsAppRecipient,
} from './whatsapp-manual';

describe('manual WhatsApp approval helpers (web)', () => {
  it('derives the same 8-character approval code as the API', () => {
    expect(approvalCodeFor('e40113c7-a839-44b1-9571-660d3d066be5')).toBe('e40113c7');
    expect(approvalCodeFor('')).toBe('');
  });

  it('normalizes owner numbers and defaults to +919604919747', () => {
    expect(normalizeWhatsAppRecipient('+91 96049 19747')).toBe('+919604919747');
    expect(normalizeWhatsAppRecipient('9604919747')).toBe('+919604919747');
    expect(normalizeWhatsAppRecipient('whatsapp:+919604919747')).toBe('+919604919747');
    expect(normalizeWhatsAppRecipient('')).toBe('+919604919747');
    expect(normalizeWhatsAppRecipient(null)).toBe('+919604919747');
  });

  it('opens the owner WhatsApp chat with no prefill or with encoded text', () => {
    expect(manualWhatsAppUrl()).toBe('https://wa.me/919604919747');
    expect(manualWhatsAppUrl('+91 96049 19747')).toBe('https://wa.me/919604919747');
    const url = manualWhatsAppUrl('+919604919747', 'APPROVE e40113c7');
    expect(url).toBe('https://wa.me/919604919747?text=APPROVE%20e40113c7');
  });

  it('builds a copy-ready message with code, snapshot and website instructions', () => {
    const message = buildManualApprovalMessage({
      approvalCode: 'e40113c7',
      title: 'Pharma Expiry & Collection Fixes',
      caption: 'Exact caption for approval',
      targetUrl: 'https://riteshenterprises.in/post',
      platforms: ['facebook', 'instagram'],
      mediaUrl: 'https://cdn.example.com/media.jpg',
      expiresAt: '2026-12-29T10:00:00.000Z',
    });
    expect(message).toContain('*Manual WhatsApp Approval Request*');
    expect(message).toContain('Title: Pharma Expiry & Collection Fixes');
    expect(message).toContain('Message: Exact caption for approval');
    expect(message).toContain('URL: https://riteshenterprises.in/post');
    expect(message).toContain('Platforms: facebook, instagram');
    expect(message).toContain('Media: https://cdn.example.com/media.jpg');
    expect(message).toContain('Approval code: e40113c7');
    expect(message).toContain('APPROVE e40113c7');
    expect(message).toContain('REJECT e40113c7');
    expect(message).toContain('Valid until:');
    expect(message).toContain('mark Approved or Rejected on the website Approvals page');
    expect(message).not.toContain('undefined');
  });

  it('creates a share payload whose link contains the same message and owner number', () => {
    const share = manualApprovalShare({
      approvalId: 'e40113c7-a839-44b1-9571-660d3d066be5',
      title: 'Post title',
      caption: 'Caption text',
      targetUrl: 'https://riteshenterprises.in/post',
      platforms: ['facebook'],
      expiresAt: '2026-12-29T10:00:00.000Z',
    });
    expect(share.approvalCode).toBe('e40113c7');
    expect(share.whatsappUrl.startsWith('https://wa.me/919604919747?text=')).toBe(true);
    expect(decodeURIComponent(share.whatsappUrl.split('?text=')[1])).toBe(share.message);
    expect(share.message).toContain('Caption text');
  });

  it('uses the normalized owner number passed by a manual request when valid', () => {
    const share = manualApprovalShare({
      approvalId: 'e40113c7-a839-44b1-9571-660d3d066be5',
      caption: 'Hello',
      whatsappTo: '+91 96049 19747',
    });
    expect(share.whatsappUrl.startsWith('https://wa.me/919604919747?text=')).toBe(true);
  });
});
