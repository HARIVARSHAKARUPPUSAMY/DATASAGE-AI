import path from 'node:path';
import { parse as parseCsv } from 'csv-parse/sync';
import ExcelJS from 'exceljs';

export type RawRow = Record<string, string | number | boolean | null>;

const MISSING_TOKENS = new Set([
  '',
  'null',
  'nil',
  'none',
  'na',
  'n/a',
  'nan',
  '#n/a',
  '#value!',
  'undefined',
  '?',
]);

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_ROWS_PROCESSED = 25000;

export function normalizeCellValue(val: unknown): string | number | boolean | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'boolean') return val;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    // ExcelJS rich text / formula result handling
    const obj = val as Record<string, unknown>;
    if ('result' in obj) return normalizeCellValue(obj.result);
    if ('text' in obj) return normalizeCellValue(obj.text);
    if ('richText' in obj && Array.isArray(obj.richText)) {
      const joined = obj.richText.map((r) => String((r as { text?: string }).text ?? '')).join('');
      return normalizeCellValue(joined);
    }
    return String(val);
  }
  const str = String(val);
  const trimmed = str.trim();
  if (MISSING_TOKENS.has(trimmed.toLowerCase())) {
    return null;
  }
  // Keep original spacing inside strings if needed for consistency detection,
  // except pure numeric strings
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return str;
}

function sanitizeHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((h, idx) => {
    const base = (h || `column_${idx + 1}`).replace(/[\r\n\t]+/g, ' ').trim() || `column_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

export async function parseUploadedDataset(
  buffer: Buffer,
  originalFilename: string
): Promise<{ rows: RawRow[]; columns: string[]; truncatedWarning?: string }> {
  const ext = path.extname(originalFilename).toLowerCase();
  if (!['.csv', '.xlsx', '.xls'].includes(ext)) {
    throw new Error('Unsupported file format. Please upload a .csv or .xlsx file.');
  }
  if (!buffer || buffer.length === 0) {
    throw new Error('The uploaded file is empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 15 MB upload limit.');
  }

  let parsedRecords: Array<Record<string, unknown>> = [];
  let rawHeaders: string[] = [];

  if (ext === '.csv') {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    const matrix = parseCsv(text, {
      skip_empty_lines: true,
      relax_column_count: true,
      trim: false,
    }) as string[][];

    if (matrix.length < 2) {
      throw new Error('CSV file must contain a header row and at least one data row.');
    }

    rawHeaders = sanitizeHeaders(matrix[0].map((c) => String(c ?? '')));
    for (let r = 1; r < matrix.length; r++) {
      const line = matrix[r];
      if (!line || line.every((cell) => String(cell ?? '').trim() === '')) continue;
      const obj: Record<string, unknown> = {};
      for (let c = 0; c < rawHeaders.length; c++) {
        obj[rawHeaders[c]] = line[c] ?? null;
      }
      parsedRecords.push(obj);
    }
  } else {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount < 2) {
      throw new Error('Excel workbook must contain a worksheet with headers and data rows.');
    }

    const headerRow = sheet.getRow(1);
    const headerValues: string[] = [];
    headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      headerValues[colNumber - 1] = cell.text || String(cell.value ?? '');
    });
    rawHeaders = sanitizeHeaders(headerValues);

    if (rawHeaders.length < 2) {
      throw new Error('Dataset must contain at least 2 columns.');
    }

    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      const obj: Record<string, unknown> = {};
      let hasValue = false;
      for (let c = 0; c < rawHeaders.length; c++) {
        const cell = row.getCell(c + 1);
        const val = cell.value;
        if (val !== null && val !== undefined && String(val).trim() !== '') {
          hasValue = true;
        }
        obj[rawHeaders[c]] = val;
      }
      if (hasValue) parsedRecords.push(obj);
    });
  }

  if (rawHeaders.length < 2) {
    throw new Error('Dataset must contain at least 2 columns for analysis.');
  }
  if (parsedRecords.length < 5) {
    throw new Error('Dataset must contain at least 5 non-empty rows for meaningful analysis.');
  }

  let truncatedWarning: string | undefined;
  if (parsedRecords.length > MAX_ROWS_PROCESSED) {
    parsedRecords = parsedRecords.slice(0, MAX_ROWS_PROCESSED);
    truncatedWarning = `Large dataset detected. Processed the first ${MAX_ROWS_PROCESSED.toLocaleString()} rows for interactive responsiveness.`;
  }

  const rows: RawRow[] = parsedRecords.map((rec) => {
    const clean: RawRow = {};
    for (const col of rawHeaders) {
      clean[col] = normalizeCellValue(rec[col]);
    }
    return clean;
  });

  return { rows, columns: rawHeaders, truncatedWarning };
}
