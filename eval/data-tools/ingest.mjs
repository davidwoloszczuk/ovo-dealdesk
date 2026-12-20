// Ingestion helpers: tolerant JSONL, Adaption-style export import (jsonl/json/csv), dataset writer.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { validateEmail, validateLabel } from './validate.mjs';

export function readJsonl(path) {
  const records = [], errors = [];
  let text;
  try { text = readFileSync(path, 'utf8'); }
  catch (err) { return { records, errors: [{ line: 0, message: `cannot read file: ${err.message}` }] }; }
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try { records.push(JSON.parse(line)); }
    catch (err) { errors.push({ line: i + 1, message: err.message }); }
  });
  return { records, errors };
}

// RFC-4180 CSV parser: quoted fields, "" escapes, newlines inside quotes, BOM, CRLF.
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', inQ = false, i = 0, any = false;
  while (i < text.length) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQ = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"' && field === '') { inQ = true; any = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; any = true; i++; continue; }
    if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      i++;
      if (any || field !== '') { row.push(field); rows.push(row); }
      row = []; field = ''; any = false; continue;
    }
    field += c; any = true; i++;
  }
  if (inQ) throw new Error('unterminated quoted field');
  if (any || field !== '') { row.push(field); rows.push(row); }
  return rows;
}

const isBlank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') { if (v === 1) return true; if (v === 0) return false; }
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (['true', '1', 'yes'].includes(s)) return true;
    if (['false', '0', 'no'].includes(s)) return false;
  }
  throw new Error(`is_scam: cannot interpret ${JSON.stringify(v)} as boolean (use true/false/1/0/yes/no)`);
}

function toComp(v) {
  if (isBlank(v)) return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (/^null$/i.test(s)) return null;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) throw new Error(`compensation: not numeric: ${JSON.stringify(v)}`);
  return Number(s);
}

function toDeliverables(v) {
  if (Array.isArray(v)) return v;
  if (isBlank(v)) return [];
  if (typeof v === 'string') {
    let p;
    try { p = JSON.parse(v); } catch { throw new Error('deliverables: not valid JSON'); }
    if (!Array.isArray(p)) throw new Error('deliverables: JSON is not an array');
    return p;
  }
  throw new Error('deliverables: must be an array or JSON string');
}

const FIELDS = ['id', 'subject', 'body', 'family', 'category', 'is_scam', 'compensation', 'deliverables'];

function rowsFrom(path, format) {
  if (format === 'parquet') throw new Error('parquet is not supported; export Adaption data as csv, json or jsonl');
  if (!['jsonl', 'json', 'csv'].includes(format)) throw new Error(`unsupported format: ${format}`);
  const text = readFileSync(path, 'utf8');
  if (format === 'jsonl') {
    const { records, errors } = readJsonl(path);
    return { rows: records.map((r, i) => ({ row: r, ref: `record ${i + 1}` })), pre: errors.map((e) => ({ line: e.line, message: e.message })) };
  }
  if (format === 'json') {
    let p;
    try { p = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (err) { throw new Error(`invalid JSON: ${err.message}`); }
    if (!Array.isArray(p)) throw new Error('JSON file must contain a top-level array of rows');
    return { rows: p.map((r, i) => ({ row: r, ref: `row ${i + 1}` })), pre: [] };
  }
  const table = parseCsv(text);
  if (!table.length) return { rows: [], pre: [] };
  const header = table[0].map((h) => h.trim());
  const rows = table.slice(1).map((cells, i) => {
    const o = {};
    header.forEach((h, k) => { o[h] = cells[k] ?? ''; });
    return { row: o, ref: `row ${i + 2}`, cells: cells.length };
  });
  return { rows, pre: [], header };
}

export function importAdaption(path, { format, mapping } = {}) {
  if (!mapping || typeof mapping !== 'object') throw new Error('mapping is required (our field name -> source column)');
  for (const k of Object.keys(mapping)) if (!FIELDS.includes(k)) throw new Error(`mapping has unknown field: ${k}`);
  const { rows, pre, header } = rowsFrom(path, format);
  const emails = [], labels = [], errors = [...pre];
  const get = (row, f) => { const col = mapping[f]; return col === undefined ? undefined : row[col]; };
  if (header) {
    for (const f of Object.values(mapping)) if (!header.includes(f)) throw new Error(`mapped column not in CSV header: ${f}`);
  }
  const seen = new Set();
  rows.forEach(({ row, ref, cells }, idx) => {
    const line = idx + 1;
    try {
      if (row === null || typeof row !== 'object' || Array.isArray(row)) throw new Error('row is not an object');
      if (header && cells !== header.length) throw new Error(`expected ${header.length} columns, got ${cells}`);
      const email = { id: get(row, 'id'), body: get(row, 'body') };
      if (typeof email.id === 'number') email.id = String(email.id);
      for (const f of ['subject', 'family']) { const v = get(row, f); if (!isBlank(v)) email[f] = String(v); }
      const label = {
        id: email.id,
        category: get(row, 'category'),
        is_scam: toBool(get(row, 'is_scam')),
        compensation: toComp(get(row, 'compensation')),
        deliverables: toDeliverables(get(row, 'deliverables')),
      };
      const msgs = [...validateEmail(email).errors.map((m) => `email: ${m}`), ...validateLabel(label).errors.map((m) => `label: ${m}`)];
      if (msgs.length) throw new Error(msgs.join('; '));
      if (seen.has(email.id)) throw new Error(`duplicate id ${email.id}`);
      seen.add(email.id);
      emails.push(email); labels.push(label);
    } catch (err) {
      errors.push({ line, message: `${ref}: ${err.message}` });
    }
  });
  return { emails, labels, errors };
}

export function writeDataset(dir, { emails, labels, splits } = {}) {
  mkdirSync(dir, { recursive: true });
  const jl = (a) => a.map((r) => JSON.stringify(r)).join('\n') + (a.length ? '\n' : '');
  if (emails) writeFileSync(join(dir, 'emails.jsonl'), jl(emails));
  if (labels) writeFileSync(join(dir, 'labels.jsonl'), jl(labels));
  if (splits) writeFileSync(join(dir, 'splits.json'), JSON.stringify(splits, null, 2) + '\n');
}
