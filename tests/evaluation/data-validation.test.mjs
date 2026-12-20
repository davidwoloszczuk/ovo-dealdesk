import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { load, tmpDir, writeJsonl, FIXTURE, readFixtureEmails, readFixtureLabels, readFixtureSplits } from './_helpers.mjs'

const okEmail = { id: 'x1', body: 'Hello there' }
const okLabel = { id: 'x1', category: 'unclear', is_scam: false, compensation: null, deliverables: [] }

test('validateEmail accepts a minimal record and the whole tiny fixture', async () => {
  const { validateEmail } = await load('eval/data-tools/validate.mjs')
  assert.equal(validateEmail(okEmail).ok, true)
  for (const e of readFixtureEmails()) assert.equal(validateEmail(e).ok, true, e.id)
})

test('validateEmail rejects malformed emails', async () => {
  const { validateEmail } = await load('eval/data-tools/validate.mjs')
  const bad = {
    'missing body': { id: 'x1' },
    'empty body': { id: 'x1', body: '' },
    'over-long body': { id: 'x1', body: 'a'.repeat(20001) },
    'missing id': { body: 'hi' },
    'bad id characters': { id: 'has space', body: 'hi' },
    'non-string body': { id: 'x1', body: 42 },
    'label field category': { id: 'x1', body: 'hi', category: 'opportunity' },
    'label field is_scam': { id: 'x1', body: 'hi', is_scam: true },
    'label field compensation': { id: 'x1', body: 'hi', compensation: 100 },
    'label field deliverables': { id: 'x1', body: 'hi', deliverables: [] },
    'unknown field': { id: 'x1', body: 'hi', extra: 1 },
    'null': null,
    'string': 'nope',
  }
  for (const [name, rec] of Object.entries(bad)) {
    const r = validateEmail(rec)
    assert.equal(r.ok, false, name)
    assert.ok(Array.isArray(r.errors) && r.errors.length > 0, name + ' should list errors')
  }
  assert.equal(validateEmail({ id: 'x1', body: 'a'.repeat(20000) }).ok, true, '20000 chars is the allowed maximum')
})

test('validateLabel accepts good labels and rejects malformed ones', async () => {
  const { validateLabel } = await load('eval/data-tools/validate.mjs')
  for (const l of readFixtureLabels()) assert.equal(validateLabel(l).ok, true, l.id)
  const bad = {
    'unknown category': { ...okLabel, category: 'great-deal' },
    'negative compensation': { ...okLabel, compensation: -1 },
    'string compensation': { ...okLabel, compensation: '100' },
    'missing is_scam': { id: 'x1', category: 'unclear', compensation: null, deliverables: [] },
    'non-boolean is_scam': { ...okLabel, is_scam: 'yes' },
    'unknown deliverable type': { ...okLabel, deliverables: [{ count: 1, type: 'podcast' }] },
    'zero count': { ...okLabel, deliverables: [{ count: 0, type: 'reel' }] },
    'fractional count': { ...okLabel, deliverables: [{ count: 1.5, type: 'reel' }] },
    'deliverables not array': { ...okLabel, deliverables: 'two reels' },
    'extra field body': { ...okLabel, body: 'leaked text' },
  }
  for (const [name, rec] of Object.entries(bad)) assert.equal(validateLabel(rec).ok, false, name)
})

test('readJsonl never throws on bad lines and reports their line numbers', async () => {
  const { readJsonl } = await load('eval/data-tools/ingest.mjs')
  const f = path.join(tmpDir(), 'x.jsonl')
  fs.writeFileSync(f, ['{"id":"a","body":"one"}', '{not json', '{"id":"b","body":"two"}', '', '[1,2', '{"id":"c","body":"three"}'].join('\n'))
  const out = readJsonl(f)
  assert.deepEqual(out.records.map(r => r.id), ['a', 'b', 'c'])
  assert.deepEqual(out.errors.map(e => e.line).sort((a, b) => a - b), [2, 5])
  for (const e of out.errors) assert.equal(typeof e.message, 'string')
})

test('validateDataset passes the tiny fixture with documented counts', async () => {
  const { validateDataset } = await load('eval/data-tools/validate.mjs')
  const r = await validateDataset(FIXTURE)
  assert.equal(r.ok, true, JSON.stringify(r.errors))
  assert.deepEqual(r.counts, { emails: 12, labels: 12, dev: 6, val: 2, test: 4 })
})

function mutatedDataset({ emails, labels, splits }) {
  const dir = tmpDir()
  writeJsonl(path.join(dir, 'emails.jsonl'), emails ?? readFixtureEmails())
  writeJsonl(path.join(dir, 'labels.jsonl'), labels ?? readFixtureLabels())
  fs.writeFileSync(path.join(dir, 'splits.json'), JSON.stringify(splits ?? readFixtureSplits()))
  return dir
}

test('validateDataset rejects each documented structural fault', async () => {
  const { validateDataset } = await load('eval/data-tools/validate.mjs')
  const E = readFixtureEmails(), L = readFixtureLabels(), S = readFixtureSplits()
  const faults = {
    'duplicate email id': { emails: [...E, { ...E[0] }] },
    'duplicate label id': { labels: [...L, { ...L[0] }] },
    'email without label': { labels: L.slice(1) },
    'label without email': { emails: E.slice(1) },
    'label fields inside email': { emails: [{ ...E[0], category: 'opportunity' }, ...E.slice(1)] },
    'id in two splits': { splits: { ...S, val: [...S.val, 't01'] } },
    'id in no split': { splits: { ...S, dev: S.dev.filter(id => id !== 't01') } },
    'split names unknown id': { splits: { ...S, test: [...S.test, 'ghost'] } },
    'unknown category': { labels: [{ ...L[0], category: 'bogus' }, ...L.slice(1)] },
    'negative compensation': { labels: [{ ...L[0], compensation: -5 }, ...L.slice(1)] },
    'missing body': { emails: [{ id: 't01' }, ...E.slice(1)] },
  }
  for (const [name, change] of Object.entries(faults)) {
    const r = await validateDataset(mutatedDataset(change))
    assert.equal(r.ok, false, name)
    assert.ok(r.errors.length > 0, name)
  }
})

test('importAdaption maps columns and routes invalid rows to errors', async () => {
  const { importAdaption } = await load('eval/data-tools/ingest.mjs')
  const f = path.join(tmpDir(), 'src.jsonl')
  writeJsonl(f, [
    { row_id: 'r1', email_text: 'Pay $500 for 1 reel', label: 'opportunity', scam: false, pay: 500, items: [{ count: 1, type: 'reel' }] },
    { row_id: 'r2', email_text: '', label: 'opportunity', scam: false, pay: null, items: [] },
    { row_id: 'r3', email_text: 'ok', label: 'not-a-category', scam: false, pay: null, items: [] },
    { row_id: 'r4', email_text: 'ok', label: 'unclear', scam: false, pay: -10, items: [] },
  ])
  const mapping = { id: 'row_id', body: 'email_text', category: 'label', is_scam: 'scam', compensation: 'pay', deliverables: 'items' }
  const out = await importAdaption(f, { format: 'jsonl', mapping })
  assert.deepEqual(out.emails.map(e => e.id), ['r1'])
  assert.deepEqual(out.labels.map(l => l.id), ['r1'])
  assert.ok(out.errors.length >= 3, 'three bad rows must be reported')
  assert.equal('category' in out.emails[0], false, 'label fields must not leak into emails')
})
