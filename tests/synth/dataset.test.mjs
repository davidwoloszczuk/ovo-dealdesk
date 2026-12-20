// Independent QA checks for the synthetic dataset eval/datasets/synth-v1.
// Blind to the analyzer: does not import analysis.js. Skips if the dataset is absent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEmail, validateLabel, CATEGORIES, DELIVERABLE_TYPES } from '../../eval/data-tools/validate.mjs';
import { findDuplicates } from '../../eval/data-tools/dedupe.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(ROOT, 'eval', 'datasets', 'synth-v1');
const spec = JSON.parse(readFileSync(join(ROOT, 'eval/data-tools/adaption-spec.json'), 'utf8'));
const present = existsSync(join(DIR, 'emails.jsonl')) && existsSync(join(DIR, 'labels.jsonl'));
const skip = present ? false : `eval/datasets/synth-v1 not found (run node eval/synth/generate.mjs first); skipping dataset QA`;

const readJsonl = (f) => readFileSync(join(DIR, f), 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
const emails = present ? readJsonl('emails.jsonl') : [];
const labels = present ? readJsonl('labels.jsonl') : [];
const labelById = new Map(labels.map((l) => [l.id, l]));
const note = (m) => console.log(`# QA note: ${m}`);

test('dataset exists', { skip }, () => { assert.ok(present); });

test('every record validates against the internal schema', { skip }, () => {
  const errs = [];
  for (const e of emails) validateEmail(e).errors.forEach((m) => errs.push(`${e.id}: ${m}`));
  for (const l of labels) validateLabel(l).errors.forEach((m) => errs.push(`${l.id}: ${m}`));
  assert.deepEqual(errs, []);
});

test('ids unique, match syn-tpl-NNNN, one label per email', { skip }, () => {
  const ids = emails.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate email ids');
  assert.equal(new Set(labels.map((l) => l.id)).size, labels.length, 'duplicate label ids');
  const bad = ids.filter((i) => !/^syn-tpl-\d{4}$/.test(i));
  assert.deepEqual(bad, [], 'ids not matching syn-tpl-NNNN');
  assert.equal(labels.length, emails.length);
  for (const id of ids) assert.ok(labelById.has(id), `no label for ${id}`);
  for (const l of labels) assert.ok(ids.includes(l.id), `label without email ${l.id}`);
});

test('category counts match spec target_mix', { skip }, () => {
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  for (const l of labels) counts[l.category]++;
  assert.deepEqual(counts, spec.target_mix);
  assert.equal(emails.length, spec.rows);
});

test('families have 2-4 rows with consistent category and is_scam', { skip }, () => {
  const fams = new Map();
  for (const e of emails) {
    assert.ok(typeof e.family === 'string' && e.family, `${e.id} has no family`);
    (fams.get(e.family) ?? fams.set(e.family, []).get(e.family)).push(e.id);
  }
  const problems = [];
  for (const [f, ids] of fams) {
    if (ids.length < 2 || ids.length > 4) problems.push(`${f}: ${ids.length} rows`);
    const cats = new Set(ids.map((i) => labelById.get(i)?.category));
    if (cats.size !== 1) problems.push(`${f}: mixed categories ${[...cats]}`);
    const scams = new Set(ids.map((i) => labelById.get(i)?.is_scam));
    if (scams.size !== 1) problems.push(`${f}: mixed is_scam`);
    const nullComp = new Set(ids.map((i) => labelById.get(i)?.compensation === null));
    if (nullComp.size !== 1) problems.push(`${f}: some variants have compensation and some do not`);
  }
  assert.deepEqual(problems, []);
});

test('no family spans splits (if splits.json exists)', { skip: skip || (!existsSync(join(DIR, 'splits.json')) && 'no splits.json yet') }, () => {
  const splits = JSON.parse(readFileSync(join(DIR, 'splits.json'), 'utf8'));
  const where = new Map();
  for (const s of ['dev', 'val', 'test']) for (const id of splits[s]) {
    assert.ok(!where.has(id), `${id} in two splits`);
    where.set(id, s);
  }
  assert.equal(where.size, emails.length, 'splits do not cover all ids');
  const famSplit = new Map();
  for (const e of emails) {
    const s = where.get(e.id);
    if (famSplit.has(e.family) && famSplit.get(e.family) !== s) assert.fail(`family ${e.family} spans splits`);
    famSplit.set(e.family, s);
  }
});

test('no exact duplicate bodies; report near duplicates across families', { skip }, () => {
  const seen = new Map();
  for (const e of emails) {
    const k = e.body.trim();
    assert.ok(!seen.has(k), `exact duplicate body: ${seen.get(k)} and ${e.id}`);
    seen.set(k, e.id);
  }
  const fam = new Map(emails.map((e) => [e.id, e.family]));
  const dups = findDuplicates(emails, { threshold: 0.8 });
  const cross = dups.filter((d) => fam.get(d.a) !== fam.get(d.b));
  const same = dups.filter((d) => fam.get(d.a) === fam.get(d.b));
  note(`near/normalized-exact pairs >=0.8: ${same.length} within family, ${cross.length} across families`);
  cross.slice(0, 40).forEach((d) => note(`cross-family ${d.kind} ${d.a} ~ ${d.b} (${d.similarity})`));
  assert.ok(cross.filter((d) => d.kind === 'exact').length === 0,
    'bodies identical after normalisation across different families: ' + cross.filter((d) => d.kind === 'exact').map((d) => `${d.a}/${d.b}`).join(', '));
});

test('no real-looking URLs, emails, phones or domains', { skip }, () => {
  const probs = [];
  for (const e of emails) {
    const text = `${e.subject ?? ''}\n${e.body}`.replace(/\[(link|contact)\]/gi, ' ');
    if (/https?:\/\//i.test(text) || /\bwww\./i.test(text)) probs.push(`${e.id}: url`);
    if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) probs.push(`${e.id}: email address`);
    if (/(?<![\d$.,])(\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/.test(text)) probs.push(`${e.id}: phone`);
    if (/\b[a-z0-9-]+\.(com|net|org|io|co|app|me|ly|xyz|info|biz|tv|gg|shop|store|us|uk)\b/i.test(text)) probs.push(`${e.id}: domain`);
  }
  assert.deepEqual(probs, []);
});

test('no label fields leaked into emails', { skip }, () => {
  const probs = [];
  for (const e of emails) {
    for (const k of Object.keys(e)) if (['category', 'is_scam', 'compensation', 'deliverables', 'label'].includes(k) || k.startsWith('label_')) probs.push(`${e.id}: field ${k}`);
    const t = `${e.subject ?? ''} ${e.body}`;
    if (/\blabel_(category|is_scam|compensation|deliverables)\b|\bis_scam\b|"category"\s*:/i.test(t)) probs.push(`${e.id}: label token in text`);
    if (/\b(syn-tpl-\d{4}|fam-\d+)\b/.test(t)) probs.push(`${e.id}: id/family token in text`);
  }
  assert.deepEqual(probs, []);
});

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, thousand: 1000 };
function amountRendered(body, n) {
  const forms = new Set();
  const comma = n.toLocaleString('en-US');
  forms.add(String(n)); forms.add(comma);
  if (n % 1000 === 0) { forms.add(`${n / 1000}k`); forms.add(`${n / 1000}K`); }
  if (n % 100 === 0 && n >= 1000) { forms.add(`${n / 1000}k`); forms.add(`${n / 1000}K`); }
  if (Number.isInteger(n) === false) forms.add(n.toFixed(2));
  const flat = body.replace(/(\d),(\d{3})/g, '$1$2');
  for (const f of forms) if (body.includes(f) || flat.includes(f.replace(/,/g, ''))) return 'numeric';
  // spelled-out: "two thousand five hundred", "twenty-five hundred"
  const toks = body.toLowerCase().replace(/-/g, ' ').match(/[a-z]+/g) ?? [];
  for (let i = 0; i < toks.length; i++) {
    let total = 0, cur = 0, j = i, any = false;
    while (j < toks.length && (toks[j] in WORDS || toks[j] === 'and')) {
      const w = WORDS[toks[j]];
      if (w === 100) cur = (cur || 1) * 100;
      else if (w === 1000) { total += (cur || 1) * 1000; cur = 0; }
      else if (w !== undefined) cur += w;
      any = any || w !== undefined; j++;
      if (any && total + cur === n) return 'spelled';
    }
  }
  return null;
}

test('compensation is null or positive finite and appears in body', { skip }, () => {
  const bad = [], unverified = [];
  for (const e of emails) {
    const l = labelById.get(e.id);
    if (l.compensation === null) continue;
    if (!(typeof l.compensation === 'number' && Number.isFinite(l.compensation) && l.compensation > 0)) { bad.push(`${e.id}: ${l.compensation}`); continue; }
    if (!amountRendered(`${e.subject ?? ''}\n${e.body}`, l.compensation)) unverified.push(`${e.id}: ${l.compensation}`);
  }
  if (unverified.length) note(`compensation not verifiable in text (${unverified.length}): ${unverified.join('; ')}`);
  assert.deepEqual(bad, []);
  // Unverifiable amounts are reported for manual review; fail only if a large share is missing.
  assert.ok(unverified.length <= Math.ceil(emails.length * 0.02), `too many compensation labels with no matching amount in body: ${unverified.join('; ')}`);
});

test('deliverable counts >= 1 with valid type', { skip }, () => {
  const bad = [];
  for (const l of labels) for (const d of l.deliverables) {
    if (!Number.isInteger(d.count) || d.count < 1) bad.push(`${l.id}: count ${d.count}`);
    if (!DELIVERABLE_TYPES.includes(d.type)) bad.push(`${l.id}: type ${d.type}`);
  }
  assert.deepEqual(bad, []);
});

test('is_scam is true for every suspicious row; report non-suspicious scams', { skip }, () => {
  const notScam = labels.filter((l) => l.category === 'suspicious' && l.is_scam !== true).map((l) => l.id);
  const odd = labels.filter((l) => l.category !== 'suspicious' && l.is_scam === true).map((l) => `${l.id}(${l.category})`);
  if (odd.length) note(`scam rows outside suspicious (${odd.length}): ${odd.join(', ')}`);
  note(`suspicious rows with is_scam=false: ${notScam.length}`);
  assert.deepEqual(notScam, [], 'suspicious rows must have is_scam=true');
});

test('no incomplete row has both a compensation and deliverables', { skip }, () => {
  const bad = labels.filter((l) => l.category === 'incomplete' && l.compensation !== null && l.deliverables.length > 0).map((l) => l.id);
  assert.deepEqual(bad, [], 'incomplete means missing the amount or the deliverables');
});
