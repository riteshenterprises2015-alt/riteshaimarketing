/**
 * Dependency-free spreadsheet reader for Outlet Master imports.
 *
 * Supports:
 *  - .xlsx (ZIP + XML, shared strings, inline strings, numbers, booleans)
 *  - .csv / .tsv / .txt (RFC 4180 quoting, UTF-8 BOM, delimiter auto-detect)
 *
 * Legacy binary .xls files are rejected with a clear message asking the user
 * to save the file as .xlsx or .csv. No third-party packages are used: the ZIP
 * container is read with Node's zlib and the worksheet XML is parsed with
 * small, strict helpers (values are taken from <v>/<is><t> only).
 */
import { inflateRawSync } from 'node:zlib';

export class SheetReadError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'SheetReadError';
  }
}

export interface ParsedSheet {
  /** Rows in order (row 0 = first row of the sheet). Cells are trimmed strings. */
  rows: string[][];
  /** Detected format for honest UI labels. */
  format: 'xlsx' | 'csv';
}

export const MAX_SHEET_ROWS = 5001; // 1 header row + 5,000 data rows
const MAX_ZIP_ENTRY_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 60 * 1024 * 1024;

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&(amp|lt|gt|quot|apos);/g, (_m, name: string) => {
      switch (name) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
        default:
          return '';
      }
    });
}

/** Decode text content from an XML fragment: CDATA, entities, Excel _xHHHH_ escapes. */
function xmlText(fragment: string): string {
  let text = fragment.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, inner: string) => inner);
  text = text.replace(/<[^>]+>/g, '');
  text = decodeXmlEntities(text);
  text = text.replace(/_x([0-9a-fA-F]{4})_/g, (_m, hex: string) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCharCode(code) : '';
  });
  // Strip control characters that are invalid in plain text cells.
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

/** Collect all <t> text nodes inside a fragment (handles rich-text runs). */
function collectTextRuns(fragment: string): string {
  let out = '';
  const re = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(fragment))) {
    out += xmlText(match[1]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Minimal ZIP reader (stored + deflate entries)
// ---------------------------------------------------------------------------

function readZipEntries(buf: Buffer): Map<string, Buffer> {
  if (buf.length < 22) throw new SheetReadError('The Excel file is empty or damaged.');
  let eocd = -1;
  const scanStart = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= scanStart; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new SheetReadError('The Excel file is damaged (ZIP directory not found).');
  const totalEntries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new SheetReadError('This Excel file uses ZIP64 format, which is not supported. Resave it as a regular .xlsx or .csv.');
  }
  if (cdOffset + cdSize > buf.length) throw new SheetReadError('The Excel file is damaged (invalid ZIP directory).');

  const entries = new Map<string, Buffer>();
  let totalOut = 0;
  let pointer = cdOffset;
  for (let n = 0; n < totalEntries && pointer + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(pointer) !== CENTRAL_SIG) break;
    const flags = buf.readUInt16LE(pointer + 8);
    const method = buf.readUInt16LE(pointer + 10);
    const compSize = buf.readUInt32LE(pointer + 20);
    const uncompSize = buf.readUInt32LE(pointer + 24);
    const nameLen = buf.readUInt16LE(pointer + 28);
    const extraLen = buf.readUInt16LE(pointer + 30);
    const commentLen = buf.readUInt16LE(pointer + 32);
    const localOffset = buf.readUInt32LE(pointer + 42);
    const name = buf.subarray(pointer + 46, pointer + 46 + nameLen).toString('utf8').replace(/\\/g, '/');
    pointer += 46 + nameLen + extraLen + commentLen;

    // Only XML parts are needed; skip binaries (media, printer settings, ...).
    if (!/\.(xml|rels)$/i.test(name)) continue;
    if (flags & 0x1) throw new SheetReadError('Password-protected Excel files are not supported. Remove the password and try again.');
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== LOCAL_SIG) continue;
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > buf.length) continue;
    if (uncompSize > MAX_ZIP_ENTRY_BYTES) {
      throw new SheetReadError('The Excel file is too large to import. Keep it under 8 MB or split it into smaller files.');
    }
    const compressed = buf.subarray(dataStart, dataStart + compSize);
    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(compressed);
    } else if (method === 8) {
      try {
        data = inflateRawSync(compressed, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
      } catch {
        throw new SheetReadError('The Excel file is damaged and could not be read. Re-save it as .xlsx or .csv and try again.');
      }
    } else {
      continue;
    }
    totalOut += data.length;
    if (totalOut > MAX_TOTAL_UNCOMPRESSED) {
      throw new SheetReadError('The Excel file is too large to import. Keep it under 8 MB or split it into smaller files.');
    }
    entries.set(name, data);
  }
  if (entries.size === 0) throw new SheetReadError('No readable worksheet was found in this Excel file.');
  return entries;
}

// ---------------------------------------------------------------------------
// XLSX worksheet parsing
// ---------------------------------------------------------------------------

function columnIndexFromRef(ref: string): number | null {
  const m = /^([A-Z]+)\d*$/i.exec(ref.trim());
  if (!m) return null;
  let n = 0;
  const letters = m[1].toUpperCase();
  for (let i = 0; i < letters.length; i++) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
  }
  return n - 1;
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const out: string[] = [];
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) out.push(collectTextRuns(match[1]));
  return out;
}

function findFirstSheetPath(entries: Map<string, Buffer>): string | null {
  const workbook = entries.get('xl/workbook.xml')?.toString('utf8');
  const rels = entries.get('xl/_rels/workbook.xml.rels')?.toString('utf8');
  if (workbook && rels) {
    const sheetMatch = /<sheet\b[^>]*?r:id="([^"]+)"[^>]*>/i.exec(workbook) || /<sheet\b[^>]*?Id="([^"]+)"[^>]*>/i.exec(workbook);
    if (sheetMatch) {
      const relRe = /<Relationship\b[^>]*>/g;
      let rel: RegExpExecArray | null;
      while ((rel = relRe.exec(rels))) {
        const tag = rel[0];
        const id = /\bId="([^"]+)"/i.exec(tag)?.[1];
        if (id !== sheetMatch[1]) continue;
        const target = /\bTarget="([^"]+)"/i.exec(tag)?.[1];
        if (!target) break;
        const cleanTarget = target.replace(/^\/+/, '');
        const normalized = cleanTarget.startsWith('xl/') ? cleanTarget : `xl/${cleanTarget.replace(/^\.\//, '')}`;
        if (entries.has(normalized)) return normalized;
      }
    }
  }
  const candidates = Array.from(entries.keys())
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(/(\d+)\.xml$/.exec(a)?.[1] || 0);
      const nb = Number(/(\d+)\.xml$/.exec(b)?.[1] || 0);
      return na - nb;
    });
  return candidates[0] || null;
}

function parseSheetXml(xml: string, sharedStrings: string[]): string[][] {
  const rowMap = new Map<number, string[]>();
  let maxRowNumber = 0;
  let sequentialRow = 0;
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml))) {
    sequentialRow += 1;
    const rowAttrs = rowMatch[1] || '';
    const rowBody = rowMatch[2] || '';
    const rAttr = /\br="(\d+)"/.exec(rowAttrs)?.[1];
    const rowNumber = rAttr ? Number.parseInt(rAttr, 10) : sequentialRow;
    const cells: string[] = [];
    let nextCol = 0;

    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowBody))) {
      const attrs = cellMatch[1] || '';
      const inner = cellMatch[2] || '';
      const ref = /\br="([^"]+)"/.exec(attrs)?.[1] || '';
      const parsedCol = ref ? columnIndexFromRef(ref) : null;
      const col = parsedCol !== null && parsedCol >= 0 ? parsedCol : nextCol;
      nextCol = col + 1;

      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] || '';
      let value = '';
      if (type === 'inlineStr') {
        const isMatch = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(inner);
        value = isMatch ? collectTextRuns(isMatch[1]) : collectTextRuns(inner);
      } else if (type === 's') {
        const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        const idx = v ? Number.parseInt(xmlText(v).trim(), 10) : NaN;
        value = Number.isFinite(idx) ? sharedStrings[idx] ?? '' : '';
      } else if (type === 'b') {
        const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        value = xmlText(v || '').trim() === '1' ? 'TRUE' : 'FALSE';
      } else if (type === 'e') {
        value = '';
      } else if (type === 'str') {
        const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        value = v ? xmlText(v) : '';
      } else {
        const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        if (v !== undefined) value = xmlText(v);
        else if (inner.includes('<is')) value = collectTextRuns(inner);
      }
      cells[col] = String(value ?? '').replace(/\r\n?/g, '\n').trim();
    }
    if (rowNumber > maxRowNumber) maxRowNumber = rowNumber;
    // Skip XML rows that contain no cells at all (formatting-only rows).
    if (cells.some((c) => c !== undefined && c !== '')) {
      rowMap.set(rowNumber, cells);
    }
  }
  if (rowMap.size === 0) return [];
  const rows: string[][] = [];
  for (let r = 1; r <= maxRowNumber; r++) {
    const cells = rowMap.get(r) || [];
    const normalized: string[] = [];
    for (let c = 0; c < cells.length; c++) normalized.push(cells[c] ?? '');
    rows.push(normalized);
  }
  return trimEmptyRows(rows);
}

// ---------------------------------------------------------------------------
// CSV / TSV parsing
// ---------------------------------------------------------------------------

function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 5).join('\n');
  const counts: Record<string, number> = { ',': 0, '\t': 0, ';': 0 };
  for (const ch of sample) {
    if (ch in counts) counts[ch] += 1;
  }
  if (counts['\t'] > counts[','] && counts['\t'] >= counts[';']) return '\t';
  if (counts[';'] > counts[','] && counts[';'] > counts['\t']) return ';';
  return ',';
}

export function parseDelimitedText(input: string, delimiter?: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const delim = delimiter || detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === delim) {
      row.push(field.trim());
      field = '';
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      field = '';
      rows.push(row);
      row = [];
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return trimEmptyRows(rows.map((r) => r.map((c) => c.replace(/\r\n?/g, '\n'))));
}

function trimEmptyRows(rows: string[][]): string[][] {
  const isEmptyRow = (r: string[]) => !r || r.every((c) => String(c ?? '').trim() === '');
  let end = rows.length;
  while (end > 0 && isEmptyRow(rows[end - 1])) end -= 1;
  return rows.slice(0, end);
}

/**
 * Read a spreadsheet buffer into rows of strings.
 * Throws SheetReadError (HTTP 400) with a user-facing message on bad input.
 */
export function parseSheetBuffer(buffer: Buffer, fileName = ''): ParsedSheet {
  if (!buffer || buffer.length === 0) throw new SheetReadError('The selected file is empty.');
  const lower = fileName.toLowerCase();
  const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
  const isOle = buffer.length >= 8 && buffer.readUInt32BE(0) === 0xd0cf11e0;

  if (isOle) {
    throw new SheetReadError('Legacy Excel .xls files are not supported. Save the file as .xlsx or .csv and try again.');
  }
  if (lower.endsWith('.xls') && !isZip) {
    throw new SheetReadError('Legacy Excel .xls files are not supported. Save the file as .xlsx or .csv and try again.');
  }

  let rows: string[][];
  let format: 'xlsx' | 'csv';
  if (isZip) {
    format = 'xlsx';
    const entries = readZipEntries(buffer);
    const sheetPath = findFirstSheetPath(entries);
    if (!sheetPath) throw new SheetReadError('No worksheet was found in this Excel file.');
    const sheetXml = entries.get(sheetPath)?.toString('utf8') || '';
    const sharedStrings = parseSharedStrings(entries.get('xl/sharedStrings.xml')?.toString('utf8'));
    rows = parseSheetXml(sheetXml, sharedStrings);
  } else {
    format = 'csv';
    if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
      throw new SheetReadError('This file is not a valid .xlsx workbook. Re-save it in Excel and try again.');
    }
    rows = parseDelimitedText(buffer.toString('utf8'));
  }

  if (rows.length === 0) throw new SheetReadError('The file has no rows to import.');
  if (rows.length > MAX_SHEET_ROWS) {
    throw new SheetReadError(`The file has ${rows.length - 1} data rows. Import up to ${MAX_SHEET_ROWS - 1} outlets per file.`);
  }
  return { rows, format };
}
