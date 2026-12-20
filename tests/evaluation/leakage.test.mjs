import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { load, copyFixture, withFsSpy, modelAnswer, readFixtureEmails, readFixtureSplits, ROOT } from './_helpers.mjs'

delete process.env.ANTHROPIC_API_KEY // guarantee no paid call can happen

const FORBIDDEN_KEYS = ['is_scam', 'label', 'labels', 'family', 'subject', 'body', 'expected', 'gold', 'truth', 'scam']
const bodiesFor = split => {
  const ids = new Set(readFixtureSplits()[split])
  return new Set(readFixtureEmails().filter(e => ids.has(e.id)).map(e => e.body))
}

test('runner never opens labels.jsonl (fs spy, all modes)', async () => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  for (const mode of ['deterministic', 'model', 'hybrid']) {
    const dir = copyFixture({ labels: true })
    const { result, seen } = await withFsSpy(() =>
      runEvaluation({ datasetDir: dir, split: 'dev', mode, analyzeModel: async () => modelAnswer('unclear') }))
    assert.ok(result.predictions.length > 0, mode)
    assert.ok(seen.some(p => p.endsWith('emails.jsonl')), `${mode}: spy must observe the emails read (spy sanity)`)
    assert.deepEqual(seen.filter(p => /labels/i.test(p)), [], `${mode}: labels were touched`)
  }
})

test('runner works when labels.jsonl is absent or poisoned', async () => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  for (const labels of [false, 'THIS IS NOT JSON\n{{{']) {
    const out = await runEvaluation({ datasetDir: copyFixture({ labels }), split: 'val', mode: 'deterministic' })
    assert.equal(out.predictions.length, 2)
  }
})

test('analyzeModel receives exactly one argument: the body string', async () => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  const calls = []
  const analyzeModel = async (...args) => { calls.push(args); return modelAnswer('opportunity') }
  const out = await runEvaluation({ datasetDir: copyFixture(), split: 'dev', mode: 'model', analyzeModel })
  const expected = bodiesFor('dev')
  assert.equal(calls.length, expected.size, 'one call per record in model mode')
  for (const args of calls) {
    assert.equal(args.length, 1, 'extra arguments (id, subject, options) would leak metadata')
    assert.equal(typeof args[0], 'string')
    assert.ok(expected.has(args[0]), 'argument must be exactly an email body, nothing appended')
  }
  assert.equal(out.predictions.length, expected.size)
})

test('hybrid mode also passes only the body and escalates only some records', async () => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  const calls = []
  await runEvaluation({ datasetDir: copyFixture(), split: 'dev', mode: 'hybrid',
    analyzeModel: async (...a) => { calls.push(a); return modelAnswer('unclear') } })
  const expected = bodiesFor('dev')
  for (const a of calls) { assert.equal(a.length, 1); assert.ok(expected.has(a[0])) }
  assert.ok(calls.length < expected.size, 'hybrid must not call the model for every record')
})

test('predictions carry no label or metadata keys', async () => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'internal-schema.json'), 'utf8'))
  const allowed = new Set(Object.keys(schema.$defs.Prediction.properties))
  for (const mode of ['deterministic', 'model']) {
    const out = await runEvaluation({ datasetDir: copyFixture(), split: 'test', mode, analyzeModel: async () => modelAnswer('opportunity') })
    for (const p of out.predictions) {
      for (const k of Object.keys(p)) {
        assert.ok(allowed.has(k), `${mode}: unexpected key "${k}"`)
        assert.ok(!FORBIDDEN_KEYS.includes(k), `${mode}: leaking key "${k}"`)
      }
      for (const k of schema.$defs.Prediction.required) assert.ok(k in p, `${mode}: missing required key ${k}`)
    }
  }
})

test('runner source never references "labels"', () => {
  const dir = path.join(ROOT, 'eval', 'runner')
  assert.ok(fs.existsSync(dir), 'eval/runner has not landed yet')
  const files = fs.readdirSync(dir).filter(f => /\.(m?js|cjs)$/.test(f))
  assert.ok(files.length > 0, 'no runner source files found')
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /labels/i, `${f} references labels`)
})
