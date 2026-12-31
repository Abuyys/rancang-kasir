/**
 * Shared RFC-4180 CSV builder and parser (zero dependencies).
 * Exports UTF-8 BOM + ';' delimiter for clean opening in Indonesian Excel.
 * Imports auto-detect ',' or ';', skip optional sep= line, and unwrap ="..." text cells.
 */

function formatCleanNumber(value) {
  if (value === null || value === undefined || value === '') return 0;
  const num = Number(value);
  return Number.isFinite(num) ? String(num) : value;
}

/**
 * Prevent Excel from turning barcodes into 2E+12 or dropping leading 0 on phone numbers.
 * parseCsv() unwraps ="..." automatically on re-import.
 */
function csvTextCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  if (!str) return '';
  if (/^(0\d+|\+\d+|\d{10,})$/.test(str)) {
    return `="${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeCsvField(value, delimiter = ';') {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.startsWith('="') && str.endsWith('"')) return str;
  if (str.includes('"') || str.includes('\r') || str.includes('\n') || str.includes(delimiter) || str.includes(',')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers, rows, delimiter = ';') {
  const lines = [headers.map(h => escapeCsvField(h, delimiter)).join(delimiter)];
  for (const row of rows) {
    lines.push(row.map(cell => escapeCsvField(cell, delimiter)).join(delimiter));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function detectDelimiter(firstLine) {
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      if (inQuotes && firstLine[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
    }
  }
  return semis >= commas ? ';' : ',';
}

function unwrapExcelText(cell) {
  const m = /^="([\s\S]*)"$/.exec(cell);
  return m ? m[1] : cell;
}

function parseCsvMatrix(rawText) {
  let text = String(rawText || '').replace(/^\uFEFF/, '');
  const sepMatch = /^sep=([;,])\r?\n/i.exec(text);
  let forcedDelimiter = null;
  if (sepMatch) {
    forcedDelimiter = sepMatch[1];
    text = text.slice(sepMatch[0].length);
  }

  const firstBreak = text.search(/\r?\n/);
  const firstLine = firstBreak === -1 ? text : text.slice(0, firstBreak);
  const delimiter = forcedDelimiter || detectDelimiter(firstLine);

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let inFormula = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          if (inFormula) {
            field += '"';
            inFormula = false;
          }
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === '"' && field === '=') {
      field += '"';
      inQuotes = true;
      inFormula = true;
    } else if (ch === delimiter) {
      row.push(unwrapExcelText(field.trim()));
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(unwrapExcelText(field.trim()));
      field = '';
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(unwrapExcelText(field.trim()));
  if (row.some(cell => cell !== '')) rows.push(row);
  return rows;
}

function normalizeHeader(h) {
  return String(h || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[.]/g, '')
    .trim()
    .replace(/[\s/-]+/g, '_');
}

function parseCsv(rawText) {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length === 0) return { headers: [], rows: [] };

  const headers = matrix[0].map(normalizeHeader);
  const rows = [];
  for (let i = 1; i < matrix.length; i++) {
    const data = {};
    headers.forEach((key, idx) => {
      data[key] = matrix[i][idx] !== undefined ? matrix[i][idx] : '';
    });
    rows.push({ rowNum: i + 1, data });
  }
  return { headers, rows };
}

function parseNumber(val, fallback = null) {
  if (val === null || val === undefined) return fallback;
  let str = String(val).trim().replace(/^rp\.?\s*/i, '').replace(/\s+/g, '');
  if (str === '') return fallback;
  if (str.includes(',') && !str.includes('.')) {
    str = str.replace(',', '.');
  } else if (str.includes('.') && str.includes(',')) {
    str = str.replace(/\./g, '').replace(',', '.');
  }
  const num = Number(str);
  return Number.isFinite(num) ? num : NaN;
}

function parseBool(val, fallback = true) {
  if (val === null || val === undefined || String(val).trim() === '') return fallback;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'yes', 'ya', 'aktif', 'active', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'tidak', 'nonaktif', 'inactive', 'off'].includes(s)) return false;
  return fallback;
}

function pickField(obj, keys) {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== '') return obj[k];
  }
  return '';
}

module.exports = {
  formatCleanNumber,
  csvTextCell,
  escapeCsvField,
  buildCsv,
  parseCsv,
  parseNumber,
  parseBool,
  pickField,
};
