// Hand-written validation matching eval/internal-schema.json (v1). No dependencies.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const CATEGORIES = ['opportunity', 'review-terms', 'incomplete', 'suspicious', 'promotion', 'unclear'];
export const DELIVERABLE_TYPES = ['reel', 'tiktok', 'video', 'short', 'post', 'story', 'stream', 'integration', 'other'];
const ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const EMAIL_KEYS = ['id', 'subject', 'body', 'family'];
const LABEL_KEYS = ['id', 'category', 'is_scam', 'compensation', 'deliverables'];

const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const result = (errors) => ({ ok: errors.length === 0, errors });

export function validateEmail(o) {
  const e = [];
  if (!isObj(o)) return result(['record must be an object']);
  for (const k of Object.keys(o)) if (!EMAIL_KEYS.includes(k)) e.push(`unexpected field: ${k}`);
  if (typeof o.id !== 'string') e.push('id is required and must be a string');
  else if (!ID_RE.test(o.id)) e.push('id does not match ^[A-Za-z0-9._-]{1,64}$');
  if (typeof o.body !== 'string') e.push('body is required and must be a string');
  else if (o.body.length < 1 || o.body.length > 20000) e.push('body length must be 1..20000');
  if ('subject' in o) {
    if (typeof o.subject !== 'string') e.push('subject must be a string');
    else if (o.subject.length > 300) e.push('subject longer than 300');
  }
  if ('family' in o && typeof o.family !== 'string') e.push('family must be a string');
  return result(e);
}

export function validateLabel(o) {
  const e = [];
  if (!isObj(o)) return result(['record must be an object']);
  for (const k of Object.keys(o)) if (!LABEL_KEYS.includes(k)) e.push(`unexpected field: ${k}`);
  for (const k of LABEL_KEYS) if (!(k in o)) e.push(`missing required field: ${k}`);
  if ('id' in o) {
    if (typeof o.id !== 'string') e.push('id must be a string');
    else if (!ID_RE.test(o.id)) e.push('id does not match ^[A-Za-z0-9._-]{1,64}$');
  }
  if ('category' in o && !CATEGORIES.includes(o.category)) e.push(`category must be one of ${CATEGORIES.join('|')}`);
  if ('is_scam' in o && typeof o.is_scam !== 'boolean') e.push('is_scam must be a boolean');
  if ('compensation' in o && o.compensation !== null &&
      !(typeof o.compensation === 'number' && Number.isFinite(o.compensation) && o.compensation >= 0)) {
    e.push('compensation must be a finite number >= 0 or null');
  }
  if ('deliverables' in o) {
    if (!Array.isArray(o.deliverables)) e.push('deliverables must be an array');
    else o.deliverables.forEach((d, i) => {
      if (!isObj(d)) return e.push(`deliverables[${i}] must be an object`);
      for (const k of Object.keys(d)) if (k !== 'count' && k !== 'type') e.push(`deliverables[${i}] unexpected field: ${k}`);
      if (!('count' in d) || !('type' in d)) e.push(`deliverables[${i}] requires count and type`);
      if ('count' in d && !(Number.isInteger(d.count) && d.count >= 1)) e.push(`deliverables[${i}].count must be an integer >= 1`);
      if ('type' in d && !DELIVERABLE_TYPES.includes(d.type)) e.push(`deliverables[${i}].type must be one of ${DELIVERABLE_TYPES.join('|')}`);
    });
  }
  return result(e);
}

export function validateSplits(s) {
  const e = [];
  if (!isObj(s)) return result(['splits must be an object']);
  for (const k of Object.keys(s)) if (!['dev', 'val', 'test'].includes(k)) e.push(`unexpected splits field: ${k}`);
  for (const k of ['dev', 'val', 'test']) {
    if (!Array.isArray(s[k])) e.push(`splits.${k} must be an array`);
    else if (!s[k].every((x) => typeof x === 'string')) e.push(`splits.${k} must contain only strings`);
  }
  return result(e);
}

// Tolerant JSONL reader used by validateDataset (ingest.mjs has the public one).
function readLines(path, errors, name) {
  if (!existsSync(path)) { errors.push(`${name} is missing`); return []; }
  const out = [];
  readFileSync(path, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try { out.push({ line: i + 1, rec: JSON.parse(line) }); }
    catch (err) { errors.push(`${name} line ${i + 1}: invalid JSON (${err.message})`); }
  });
  return out;
}

export function validateDataset(dir) {
  const errors = [];
  const emails = readLines(join(dir, 'emails.jsonl'), errors, 'emails.jsonl');
  const labels = readLines(join(dir, 'labels.jsonl'), errors, 'labels.jsonl');
  const counts = { emails: emails.length, labels: labels.length, dev: 0, val: 0, test: 0 };

  const emailIds = new Set(), labelIds = new Set();
  for (const { line, rec } of emails) {
    const v = validateEmail(rec);
    v.errors.forEach((m) => errors.push(`emails.jsonl line ${line}: ${m}`));
    if (isObj(rec)) {
      for (const k of Object.keys(rec)) if (['category', 'is_scam', 'compensation', 'deliverables'].includes(k)) {
        errors.push(`emails.jsonl line ${line}: label field leaked into email: ${k}`);
      }
      if (typeof rec.id === 'string') {
        if (emailIds.has(rec.id)) errors.push(`emails.jsonl: duplicate id ${rec.id}`);
        emailIds.add(rec.id);
      }
    }
  }
  for (const { line, rec } of labels) {
    validateLabel(rec).errors.forEach((m) => errors.push(`labels.jsonl line ${line}: ${m}`));
    if (isObj(rec) && typeof rec.id === 'string') {
      if (labelIds.has(rec.id)) errors.push(`labels.jsonl: duplicate id ${rec.id}`);
      labelIds.add(rec.id);
    }
  }
  for (const id of emailIds) if (!labelIds.has(id)) errors.push(`email ${id} has no label`);
  for (const id of labelIds) if (!emailIds.has(id)) errors.push(`label ${id} has no email`);

  const sp = join(dir, 'splits.json');
  if (!existsSync(sp)) errors.push('splits.json is missing');
  else {
    let splits;
    try { splits = JSON.parse(readFileSync(sp, 'utf8').replace(/^\uFEFF/, '')); }
    catch (err) { errors.push(`splits.json: invalid JSON (${err.message})`); }
    if (splits !== undefined) {
      const sv = validateSplits(splits);
      sv.errors.forEach((m) => errors.push(`splits.json: ${m}`));
      if (sv.ok) {
        const seen = new Map();
        for (const k of ['dev', 'val', 'test']) {
          counts[k] = splits[k].length;
          for (const id of splits[k]) {
            if (seen.has(id)) errors.push(`id ${id} is in both ${seen.get(id)} and ${k}`);
            else seen.set(id, k);
            if (!emailIds.has(id)) errors.push(`splits.${k} references unknown id ${id}`);
          }
        }
        for (const id of emailIds) if (!seen.has(id)) errors.push(`id ${id} is in no split`);
      }
    }
  }
  return { ok: errors.length === 0, errors, counts };
}
