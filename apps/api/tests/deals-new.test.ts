import { describe, expect, it } from 'vitest';
import {
  DEAL_TYPE_MENU_KEY,
  STAFF_MENU_KEYS,
  STAFF_PERMISSION_LABELS,
  STAFF_PERMISSION_LEVELS,
  computeOutstandingStatus,
  normalizeDealStatus,
  normalizeDealType,
  normalizeStaffPermissions,
  parseImportDate,
  parseImportNumber,
  staffCan,
  suggestOutstandingMapping,
  suggestProductMapping,
  suggestStockMapping,
} from '../src/services/deals';

describe('staff permissions', () => {
  it('covers every menu key with all 5 permission levels', () => {
    expect(STAFF_MENU_KEYS).toContain('dashboard');
    expect(STAFF_MENU_KEYS).toContain('quotations');
    expect(STAFF_MENU_KEYS).toContain('stockCount');
    expect(STAFF_PERMISSION_LEVELS).toEqual(['HIDDEN', 'PRINT', 'VIEW', 'NEW', 'DELETE']);
    expect(STAFF_PERMISSION_LABELS.HIDDEN).toBe('Not Seen');
    expect(STAFF_PERMISSION_LABELS.PRINT).toBe('Only Print');
  });

  it('maps each deal type to a menu key', () => {
    expect(DEAL_TYPE_MENU_KEY.ORDER).toBe('orders');
    expect(DEAL_TYPE_MENU_KEY.QUOTATION).toBe('quotations');
    expect(DEAL_TYPE_MENU_KEY.HIGHLIGHT).toBe('highlights');
    expect(DEAL_TYPE_MENU_KEY.OUTSTANDING).toBe('outstanding');
    expect(DEAL_TYPE_MENU_KEY.EXPIRY).toBe('expiry');
  });

  it('enforces HIDDEN < PRINT < VIEW < NEW < DELETE', () => {
    expect(staffCan('HIDDEN', 'view')).toBe(false);
    expect(staffCan('HIDDEN', 'print')).toBe(false);
    expect(staffCan('PRINT', 'view')).toBe(true);
    expect(staffCan('PRINT', 'print')).toBe(true);
    expect(staffCan('PRINT', 'create')).toBe(false);
    expect(staffCan('VIEW', 'view')).toBe(true);
    expect(staffCan('VIEW', 'create')).toBe(false);
    expect(staffCan('VIEW', 'delete')).toBe(false);
    expect(staffCan('NEW', 'create')).toBe(true);
    expect(staffCan('NEW', 'update')).toBe(true);
    expect(staffCan('NEW', 'delete')).toBe(false);
    expect(staffCan('DELETE', 'create')).toBe(true);
    expect(staffCan('DELETE', 'update')).toBe(true);
    expect(staffCan('DELETE', 'delete')).toBe(true);
    expect(staffCan(undefined, 'view')).toBe(false);
  });

  it('normalizes unknown values to VIEW and keeps valid levels', () => {
    const out = normalizeStaffPermissions({ orders: 'delete', tasks: 'print', leads: 'bogus' });
    expect(out.orders).toBe('DELETE');
    expect(out.tasks).toBe('PRINT');
    expect(out.leads).toBe('VIEW');
    expect(out.dashboard).toBe('VIEW');
    for (const key of STAFF_MENU_KEYS) expect(out[key]).toBeTruthy();
  });
});

describe('deal types and statuses', () => {
  it('recognises QUOTATION and its default statuses', () => {
    expect(normalizeDealType('quotation')).toBe('QUOTATION');
    expect(normalizeDealStatus('QUOTATION', 'sent')).toBe('SENT');
    expect(normalizeDealStatus('QUOTATION', 'accepted')).toBe('ACCEPTED');
    expect(normalizeDealStatus('QUOTATION', 'bogus')).toBeNull();
  });

  it('computes outstanding status from paid amount', () => {
    expect(computeOutstandingStatus(1000, 0)).toBe('OPEN');
    expect(computeOutstandingStatus(1000, 400)).toBe('PARTIAL');
    expect(computeOutstandingStatus(1000, 1000)).toBe('PAID');
  });
});

describe('import mapping detection', () => {
  it('maps the attached BULK ITEM headers', () => {
    const headers = [
      'ItemID',
      'Company',
      'ItemCode',
      'Name',
      'HSNCode',
      'LocalTax',
      'SGST',
      'CGST',
      'CentralTax',
      'IGST',
      'HsnName',
      'OldTax',
      'Rate',
      'AddLess',
      'P.Rate',
      'M.R.P.',
      'Stock',
      'Tax Diff.',
      'Category',
      'Group',
    ];
    const m = suggestProductMapping(headers);
    expect(m.name).toBe('Name');
    expect(m.company).toBe('Company');
    expect(m.itemCode).toBe('ItemCode');
    expect(m.rate).toBe('Rate');
    expect(m.mrp).toBe('M.R.P.');
    expect(m.purchaseRate).toBe('P.Rate');
    expect(m.gst).toBe('IGST');
    expect(m.hsn).toBe('HSNCode');
    expect(m.category).toBe('Category');
    expect(m.group).toBe('Group');
    expect(m.stock).toBe('Stock');
  });

  it('maps outstanding headers including bill value, received and due', () => {
    const m = suggestOutstandingMapping(['Outlet', 'Bill No', 'Bill Date', 'Remark', 'Bill Value', 'Recd', 'Due']);
    expect(m.outlet).toBe('Outlet');
    expect(m.billNo).toBe('Bill No');
    expect(m.billDate).toBe('Bill Date');
    expect(m.remark).toBe('Remark');
    expect(m.billValue).toBe('Bill Value');
    expect(m.recd).toBe('Recd');
    expect(m.due).toBe('Due');
  });

  it('maps stock import headers', () => {
    const m = suggestStockMapping(['Item Code', 'Barcode', 'Item Name', 'Company', 'Group', 'Rack No', 'Unit 1', 'Unit 2', 'MRP', 'Rate', 'GST %', 'HSN', 'Batch', 'Expiry', 'Stock']);
    expect(m.itemCode).toBe('Item Code');
    expect(m.barcode).toBe('Barcode');
    expect(m.name).toBe('Item Name');
    expect(m.rackNo).toBe('Rack No');
    expect(m.unit1).toBe('Unit 1');
    expect(m.unit2).toBe('Unit 2');
    expect(m.stock).toBe('Stock');
    expect(m.batchNo).toBeDefined();
  });

  it('parses indian-formatted numbers and common date strings', () => {
    expect(parseImportNumber('1,234.50')).toBe(1234.5);
    expect(parseImportNumber('₹ 12,000')).toBe(12000);
    expect(parseImportNumber('abc')).toBeNull();
    const d = parseImportDate('31-Dec-2027');
    expect(d).toBeInstanceOf(Date);
    expect(d!.getUTCFullYear()).toBe(2027);
    expect(parseImportDate('')).toBeNull();
  });
});
