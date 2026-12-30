import { describe, it, expect } from 'vitest';
import {
  DEAL_STATUSES,
  DEAL_TYPES,
  OUTLET_IMPORT_FIELDS,
  computeOutstandingStatus,
  dealStatusLabel,
  haversineKm,
  normalizeDealStatus,
  normalizeDealType,
  normalizePriority,
  suggestOutletMapping,
  validLatitude,
  validLongitude,
} from '../src/services/deals';
import { buildCsv, buildXlsx } from '../src/lib/xlsx';
import { MAX_SHEET_ROWS, SheetReadError, parseDelimitedText, parseSheetBuffer } from '../src/lib/sheet-reader';

describe('deals domain helpers', () => {
  it('normalizes deal type aliases and rejects unknown types', () => {
    expect(normalizeDealType('order')).toBe('ORDER');
    expect(normalizeDealType('expire')).toBe('EXPIRY');
    expect(normalizeDealType('EXPIRY')).toBe('EXPIRY');
    expect(normalizeDealType('highlight_point')).toBe('HIGHLIGHT');
    expect(normalizeDealType('HighlightPoint')).toBe('HIGHLIGHT');
    expect(normalizeDealType('quote')).toBe('QUOTATION');
    expect(normalizeDealType('QUOTATION')).toBe('QUOTATION');
    expect(normalizeDealType('something')).toBeNull();
    expect(normalizeDealType('')).toBeNull();
    expect(DEAL_TYPES).toHaveLength(8);
    expect(DEAL_STATUSES.QUOTATION).toContain('DRAFT');
    expect(DEAL_STATUSES.QUOTATION).toContain('ACCEPTED');
  });

  it('validates statuses per deal type', () => {
    expect(DEAL_STATUSES.ORDER).toContain('SALE');
    expect(normalizeDealStatus('COMPLAINT', 'in_progress')).toBe('IN_PROGRESS');
    expect(normalizeDealStatus('COMPLAINT', 'closed')).toBe('CLOSED');
    expect(normalizeDealStatus('COMPLAINT', 'sale')).toBeNull();
    expect(normalizeDealStatus('TASK', 'done')).toBe('DONE');
    expect(normalizeDealStatus('OUTSTANDING', 'partial')).toBe('PARTIAL');
    expect(normalizeDealStatus('EXPIRY', 'settled')).toBe('SETTLED');
    expect(normalizeDealStatus('HIGHLIGHT', 'active')).toBe('ACTIVE');
    expect(dealStatusLabel('demo_booked')).toBe('Demo Booked');
    expect(dealStatusLabel('CUSTOM')).toBe('CUSTOM');
  });

  it('validates priorities', () => {
    expect(normalizePriority('high')).toBe('HIGH');
    expect(normalizePriority('urgent')).toBe('URGENT');
    expect(normalizePriority('critical')).toBeNull();
  });

  it('computes outstanding status from amount and paid amount', () => {
    expect(computeOutstandingStatus(1000, 0)).toBe('OPEN');
    expect(computeOutstandingStatus(1000, 400)).toBe('PARTIAL');
    expect(computeOutstandingStatus(1000, 1000)).toBe('PAID');
    expect(computeOutstandingStatus(1000, 1500)).toBe('PAID');
  });

  it('computes haversine distance and validates coordinates', () => {
    // Indore -> Bhopal is roughly 170-190 km.
    const km = haversineKm(22.7196, 75.8577, 23.2599, 77.4126);
    expect(km).toBeGreaterThan(160);
    expect(km).toBeLessThan(200);
    expect(haversineKm(22.7196, 75.8577, 22.7196, 75.8577)).toBeCloseTo(0, 5);
    expect(validLatitude('22.75')).toBe(22.75);
    expect(validLatitude('91')).toBeNull();
    expect(validLatitude('')).toBeNull();
    expect(validLongitude('75.89')).toBe(75.89);
    expect(validLongitude('-181')).toBeNull();
  });

  it('suggests outlet import mapping from common headers (including fuzzy)', () => {
    const mapping = suggestOutletMapping([
      'Shop Name',
      'Customer Code',
      'Mobile No',
      'Market',
      'Route',
      'Salesman Name',
      'Lat',
      'Long',
    ]);
    expect(mapping.name).toBe('Shop Name');
    expect(mapping.outletCode).toBe('Customer Code');
    expect(mapping.phone).toBe('Mobile No');
    expect(mapping.area).toBe('Market');
    expect(mapping.route).toBe('Route');
    expect(mapping.salesman).toBe('Salesman Name');
    expect(mapping.latitude).toBe('Lat');
    expect(mapping.longitude).toBe('Long');
    expect(mapping.email).toBeNull();
    expect(mapping.outletCode).not.toBeNull();
    expect(OUTLET_IMPORT_FIELDS.map((f) => f.key)).toContain('name');
  });
});

describe('sheet reader', () => {
  it('parses CSV with quotes, embedded commas/newlines, BOM and escaped quotes', () => {
    const rows = parseDelimitedText(
      '\uFEFFName,Address,Notes\r\n"Shree Balaji, Traders","12 ""MG"" Road","Line 1\nLine 2"\r\nSecond Shop,,Plain\r\n'
    );
    expect(rows).toEqual([
      ['Name', 'Address', 'Notes'],
      ['Shree Balaji, Traders', '12 "MG" Road', 'Line 1\nLine 2'],
      ['Second Shop', '', 'Plain'],
    ]);
  });

  it('detects tab and semicolon delimiters', () => {
    expect(parseDelimitedText('Name\tArea\nA\tB')).toEqual([
      ['Name', 'Area'],
      ['A', 'B'],
    ]);
    expect(parseDelimitedText('Name;Area\nA;B')).toEqual([
      ['Name', 'Area'],
      ['A', 'B'],
    ]);
  });

  it('reads a generated XLSX workbook back (inline strings + numbers)', () => {
    const buffer = buildXlsx(
      [
        ['Outlet Name', 'Phone', 'Latitude', 'Credit Limit'],
        ['Shree Balaji Traders', '9876543210', 22.7533, 50000],
        ['Annapurna Store', '', 0, 0],
      ],
      { name: 'Outlets' }
    );
    const parsed = parseSheetBuffer(buffer, 'outlets.xlsx');
    expect(parsed.format).toBe('xlsx');
    expect(parsed.rows).toEqual([
      ['Outlet Name', 'Phone', 'Latitude', 'Credit Limit'],
      ['Shree Balaji Traders', '9876543210', '22.7533', '50000'],
      ['Annapurna Store', '', '0', '0'],
    ]);
  });

  it('reads a CSV buffer with BOM as csv format', () => {
    const buffer = buildCsv([
      ['Outlet Name', 'Area'],
      ['A', 'Vijay Nagar'],
    ]);
    const parsed = parseSheetBuffer(buffer, 'outlets.csv');
    expect(parsed.format).toBe('csv');
    expect(parsed.rows).toEqual([
      ['Outlet Name', 'Area'],
      ['A', 'Vijay Nagar'],
    ]);
  });

  it('rejects legacy .xls, empty files and non-zip .xlsx with friendly messages', () => {
    const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(16)]);
    expect(() => parseSheetBuffer(ole, 'legacy.xls')).toThrowError(SheetReadError);
    expect(() => parseSheetBuffer(ole, 'legacy.xls')).toThrowError(/Save the file as \.xlsx or \.csv/);
    expect(() => parseSheetBuffer(Buffer.alloc(0), 'empty.csv')).toThrowError(/empty/i);
    expect(() => parseSheetBuffer(Buffer.from('not a zip'), 'fake.xlsx')).toThrowError(/not a valid \.xlsx/);
    expect(() => parseSheetBuffer(Buffer.from('   \n  '), 'blank.csv')).toThrowError(/no rows/i);
  });

  it('rejects files above the row limit', () => {
    const header = 'Name\n';
    const body = `${'Shop\n'.repeat(MAX_SHEET_ROWS)}`;
    expect(() => parseSheetBuffer(Buffer.from(header + body), 'huge.csv')).toThrowError(/Import up to 5000 outlets/);
  });
});
