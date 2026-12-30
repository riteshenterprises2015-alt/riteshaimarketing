import { describe, it, expect } from 'vitest';
import {
  DEAL_STATUSES,
  DEAL_TYPES,
  dealStatusBadgeClass,
  dealStatusLabel,
  dealTypeLabel,
  formatINR,
  geoErrorMessage,
  outstandingBalance,
  statusOptionsFor,
  toDateInput,
} from './deals';

describe('web deal helpers', () => {
  it('covers every deal type with labels and non-empty status lists', () => {
    expect(DEAL_TYPES).toEqual(['ORDER', 'COMPLAINT', 'TASK', 'LEAD', 'OUTSTANDING', 'EXPIRY', 'HIGHLIGHT', 'QUOTATION']);
    expect(dealTypeLabel('EXPIRY')).toBe('Expiry');
    expect(dealTypeLabel('HIGHLIGHT')).toBe('Highlight Point');
    expect(dealTypeLabel('QUOTATION')).toBe('Quotation');
    for (const type of DEAL_TYPES) {
      expect(DEAL_STATUSES[type].length).toBeGreaterThan(0);
      const options = statusOptionsFor(type);
      expect(options).toHaveLength(DEAL_STATUSES[type].length);
      for (const option of options) {
        expect(option.label.length).toBeGreaterThan(0);
        expect(option.label).not.toBe(option.value);
      }
    }
  });

  it('formats statuses and badges with sensible fallbacks', () => {
    expect(dealStatusLabel('IN_PROGRESS')).toBe('In Progress');
    expect(dealStatusLabel('closed_won')).toBe('Closed Won');
    expect(dealStatusLabel(null)).toBe('—');
    expect(dealStatusBadgeClass('SALE')).toContain('emerald');
    expect(dealStatusBadgeClass('UNKNOWN_STATUS')).toContain('slate');
  });

  it('computes outstanding balances safely', () => {
    expect(outstandingBalance(15000, 5000)).toBe(10000);
    expect(outstandingBalance(1000, 1500)).toBe(0);
    expect(outstandingBalance(null, null)).toBe(0);
    expect(outstandingBalance(999.995, 0)).toBe(1000);
  });

  it('formats INR and date inputs', () => {
    expect(formatINR(125000)).toContain('1,25,000');
    expect(formatINR(null)).toBe('—');
    expect(toDateInput(null)).toBe('');
    expect(toDateInput('2026-12-30T10:00:00.000Z')).toMatch(/^2026-12-(30|31)$/);
  });

  it('maps geolocation errors to helpful instructions', () => {
    expect(geoErrorMessage({ code: 1 })).toContain('permission was denied');
    expect(geoErrorMessage({ code: 2 })).toContain('unavailable');
    expect(geoErrorMessage({ code: 3 })).toContain('took too long');
    expect(geoErrorMessage({})).toContain('Could not read');
  });
});
