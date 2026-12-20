import test from 'node:test'
import assert from 'node:assert/strict'
import { load, copyFixture, modelAnswer, readFixtureEmails, readFixtureSplits, allFinite } from './_helpers.mjs'

delete process.env.ANTHROPIC_API_KEY // no paid call is possible from these tests

const devEmails = () => {
  const ids = new Set(readFixtureSplits().dev)
  return readFixtureEmails().filter(e => ids.has(e.id))
}
const run = async (analyzeModel, mode = 'model', extra = {}) => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  return runEvaluation({ datasetDir: copyFixture(), split: 'dev', mode, analyzeModel, ...extra })
}

const failing = {
  'throws synchronously': () => { throw new Error('sync boom') },
  'rejects': async () => { throw new Error('async boom') },
  'rejects like a timeout': () => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout after 5ms')), 5)),
  'returns null': async () => null,
  'returns undefined': async () => undefined,
  'returns a string': async () => 'not an object',
  'returns a number': async () => 42,
  'returns an array': async () => [],
  'returns an empty object': async () => ({}),
  'returns an unknown category': async () => modelAnswer('definitely-not-a-category'),
  'returns a numeric category': async () => modelAnswer(7),
}

for (const [name, stub] of Object.entries(failing)) {
  test(`model failure (${name}): run continues, error set, category null`, async () => {
    const out = await run(stub)
    const ids = devEmails().map(e => e.id)
    assert.deepEqual(out.predictions.map(p => p.id).sort(), [...ids].sort(), 'every record still gets a prediction')
    for (const p of out.predictions) {
      assert.equal(p.category, null, p.id)
      assert.equal(p.source, 'none', p.id)
      assert.equal(typeof p.error, 'string', p.id)
      assert.ok(p.error.length > 0, p.id)
      assert.equal(p.cost_usd, 0, 'a failed stub call must not claim spend')
    }
    allFinite(out.predictions)
  })
}

test('one failing record does not affect the others', async () => {
  const emails = devEmails()
  const poisoned = emails[1]
  const out = await run(async body => { if (body === poisoned.body) throw new Error('only this one'); return modelAnswer('opportunity') })
  const byId = Object.fromEntries(out.predictions.map(p => [p.id, p]))
  assert.equal(typeof byId[poisoned.id].error, 'string')
  assert.equal(byId[poisoned.id].category, null)
  for (const e of emails.filter(e => e.id !== poisoned.id)) {
    assert.equal(byId[e.id].error, null, e.id)
    assert.equal(byId[e.id].category, 'opportunity', e.id)
    assert.equal(byId[e.id].source, 'model', e.id)
  }
})

test('hybrid mode survives a failing model on the records it escalates', async () => {
  const out = await run(async () => { throw new Error('nope') }, 'hybrid')
  assert.equal(out.predictions.length, devEmails().length)
  for (const p of out.predictions) assert.ok(p.category === null ? typeof p.error === 'string' : p.error === null, p.id)
})

test('deterministic mode needs no model, is free and labels itself', async () => {
  const out = await run(undefined, 'deterministic')
  assert.equal(out.predictions.length, 6)
  for (const p of out.predictions) {
    assert.equal(p.mode, 'deterministic'); assert.equal(p.source, 'rules'); assert.equal(p.cost_usd, 0); assert.equal(p.error, null)
    assert.ok(['opportunity', 'review-terms', 'incomplete', 'suspicious', 'promotion', 'unclear'].includes(p.category))
  }
  assert.equal(out.meta.mode, 'deterministic'); assert.equal(out.meta.split, 'dev'); assert.equal(out.meta.records, 6)
})

test('limit caps the number of records processed', async () => {
  const out = await run(undefined, 'deterministic', { limit: 2 })
  assert.equal(out.predictions.length, 2)
})

test('paid guard: model and hybrid reject without allowPaid and without a stub', async () => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  for (const mode of ['model', 'hybrid']) {
    await assert.rejects(() => runEvaluation({ datasetDir: copyFixture(), split: 'dev', mode }), undefined, mode)
    await assert.rejects(() => runEvaluation({ datasetDir: copyFixture(), split: 'dev', mode, allowPaid: false }), undefined, mode + ' allowPaid:false')
  }
})

test('paid guard: an injected stub makes model and hybrid runs allowed', async () => {
  for (const mode of ['model', 'hybrid']) {
    const out = await run(async () => modelAnswer('unclear'), mode)
    assert.equal(out.predictions.length, 6, mode)
  }
})

test('paid guard fires before any network use', async () => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  const realFetch = globalThis.fetch
  let called = 0
  globalThis.fetch = async () => { called++; throw new Error('network must not be used') }
  try { await assert.rejects(() => runEvaluation({ datasetDir: copyFixture(), split: 'dev', mode: 'model' })) }
  finally { globalThis.fetch = realFetch }
  assert.equal(called, 0)
})

test('meta is complete and finite for stubbed runs', async () => {
  const out = await run(async () => modelAnswer('unclear'))
  for (const k of ['mode', 'split', 'records', 'prompt_version', 'model', 'cost_usd', 'started_at', 'finished_at']) assert.ok(k in out.meta, 'meta.' + k)
  assert.ok(out.meta.cost_usd >= 0)
  allFinite(out.meta)
})

test('unknown split or missing dataset rejects instead of silently returning nothing', async () => {
  const { runEvaluation } = await load('eval/runner/run.mjs')
  await assert.rejects(() => runEvaluation({ datasetDir: copyFixture(), split: 'nope', mode: 'deterministic' }))
  await assert.rejects(() => runEvaluation({ datasetDir: '/definitely/not/here', split: 'dev', mode: 'deterministic' }))
})
