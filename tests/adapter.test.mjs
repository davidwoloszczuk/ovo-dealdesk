// Adapter between the PO's provisional export format (eval/schema.json) and the internal scoring format.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { analyze } from '../analysis.js'
import { toInternalDataset, buildAnswers, projectAnswer, validateUpstream, PREDICTION_KEYS } from '../eval/adapter/upstream.mjs'

const FIX = new URL('../eval/fixtures/tiny-upstream/', import.meta.url)
const fixture = () => toInternalDataset({ dataDir: join(FIX.pathname.replace(/^\/(\w:)/, '$1'), 'data'), labelsDir: join(FIX.pathname.replace(/^\/(\w:)/, '$1'), 'labels') })

function tempSet(data, labels) {
  const dir = mkdtempSync(join(tmpdir(), 'dd-adapter-'))
  for (const sub of ['data', 'labels']) mkdirSync(join(dir, sub))
  for (const s of ['dev', 'val', 'test']) {
    writeFileSync(join(dir, 'data', `${s}.jsonl`), (data[s] || []).map(r => JSON.stringify(r)).join('\n'))
    writeFileSync(join(dir, 'labels', `${s}.jsonl`), (labels[s] || []).map(r => JSON.stringify(r)).join('\n'))
  }
  return { dir, run: () => toInternalDataset({ dataDir: join(dir, 'data'), labelsDir: join(dir, 'labels') }) }
}
const body = 'We offer $1,500 for 2 Instagram Reels, posting next month.'
const input = (id, b = body) => ({ id, subject: '', body: b })
const label = (id, over = {}) => ({ id, category: 'opportunity', compensation: '$1,500', deliverables: ['2 Instagram Reels'], is_scam: false, ...over })

test('upstream fixture converts with no errors and parses quotes into internal values', () => {
  const { emails, labels, splits, errors } = fixture()
  assert.deepEqual(errors, [])
  assert.deepEqual(Object.fromEntries(Object.entries(splits).map(([k, v]) => [k, v.length])), { dev: 6, val: 2, test: 4 })
  assert.equal(emails.length, 12)
  const t01 = labels.find(l => l.id === 't01')
  assert.equal(t01.compensation, 2500)
  assert.deepEqual(t01.deliverables, [{ count: 2, type: 'reel' }])
  for (const e of emails) assert.deepEqual(Object.keys(e).filter(k => !['id', 'subject', 'body'].includes(k)), [], 'no label keys leak into emails')
})

test('conversion rejects label quotes that are not verbatim in the body', () => {
  const { dir, run } = tempSet({ dev: [input('a')] }, { dev: [label('a', { compensation: '$1500' })] })
  try { assert.match(run().errors.join('\n'), /not found in body/) } finally { rmSync(dir, { recursive: true }) }
})

test('conversion rejects duplicate ids across splits, orphan labels and schema-invalid rows', () => {
  const { dir, run } = tempSet(
    { dev: [input('a')], test: [input('a'), { id: 'b', subject: '', body: '   ' }] },
    { dev: [label('a'), label('zzz')], test: [label('a')] })
  try {
    const msg = run().errors.join('\n')
    assert.match(msg, /a: duplicate id/)
    assert.match(msg, /zzz: label has no matching input/)
    assert.match(msg, /b: .*does not match/)
  } finally { rmSync(dir, { recursive: true }) }
})

test('projected analyzer results validate against the upstream prediction schema', () => {
  for (const b of [body, 'Your $3,000 deal is ready. Please send a $40 shipping fee via Zelle to activate it.', 'Free product, no payment.']) {
    const a = projectAnswer('x', { ...analyze(b), warning: 'w', ai_status: 'x', model: 'm', prompt_version: 'p' })
    assert.deepEqual(Object.keys(a).sort(), [...PREDICTION_KEYS].sort(), 'only schema keys')
    assert.deepEqual(validateUpstream('prediction', a), [])
  }
})

test('buildAnswers: valid on a complete test run, sorted, and refuses wrong split, gaps, extras and bad quotes', () => {
  const emails = [{ id: 'b', body }, { id: 'a', body }]
  const ok = buildAnswers({ run: { meta: { split: 'test', prompt_version: 'p1' }, results: emails.map(e => ({ id: e.id, result: analyze(e.body) })) }, emails, testIds: ['a', 'b'] })
  assert.deepEqual(ok.errors, [])
  assert.deepEqual(ok.doc.answers.map(a => a.id), ['a', 'b'])
  assert.equal(ok.doc.schema_version, 'dealdesk-v1')

  const r = analyze(body)
  assert.match(buildAnswers({ run: { meta: { split: 'dev', prompt_version: 'p' }, results: [] }, emails, testIds: ['a'] }).errors.join(), /test split/)
  assert.match(buildAnswers({ run: { meta: { split: 'test', prompt_version: 'p' }, results: [{ id: 'a', result: r }] }, emails, testIds: ['a', 'b'] }).errors.join(), /missing answers.*b/)
  assert.match(buildAnswers({ run: { meta: { split: 'test', prompt_version: 'p' }, results: [{ id: 'a', result: r }, { id: 'q', result: r }] }, emails, testIds: ['a'] }).errors.join(), /outside the test split: q/)
  assert.match(buildAnswers({ run: { meta: { split: 'test', prompt_version: 'p' }, results: [{ id: 'a', result: r }, { id: 'a', result: r }] }, emails, testIds: ['a'] }).errors.join(), /duplicate answer ids: a/)
  const shifted = { ...r, evidence: [{ field: 'Amount mentioned', quote: '$1,500', index: 0 }] }
  assert.match(buildAnswers({ run: { meta: { split: 'test', prompt_version: 'p' }, results: [{ id: 'a', result: shifted }] }, emails, testIds: ['a'] }).errors.join(), /does not match the body/)
  const draftOnScam = { ...analyze('Send a $40 activation fee via Zelle.'), category: 'suspicious', draft: 'Sure!' }
  assert.ok(buildAnswers({ run: { meta: { split: 'test', prompt_version: 'p' }, results: [{ id: 'a', result: draftOnScam }] }, emails: [{ id: 'a', body: 'Send a $40 activation fee via Zelle.' }], testIds: ['a'] }).errors.some(e => /draft/.test(e)), 'schema forbids a draft on suspicious')
})
