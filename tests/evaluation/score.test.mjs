import test from 'node:test'
import assert from 'node:assert/strict'
import { load, label, pred, allFinite } from './_helpers.mjs'

const approx = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, `${a} !== ${b}`)

// Hand-computed 8-record case.
//  id category(label -> pred)               comp(label/pred)    deliverables              latency cost
//  a  opportunity  -> opportunity           1000 / 1004 (0.4%)  2 reel / 2 reel            10    0.01
//  b  opportunity  -> review-terms          2000 / 2000         1 video / 1 video         20    0.01
//  c  suspicious   -> suspicious            null / null         -                         30    0
//  d  suspicious   -> opportunity (missed)  null / null         -                         40    0
//  e  promotion    -> promotion             null / null         -                         50    0
//  f  unclear      -> unclear               null / null         -                         60    0
//  g  review-terms -> review-terms          500 / 600 (wrong)   1 video / 1 reel (wrong)  70    0.02
//  h  incomplete   -> incomplete            null / null         -                         80    0
function fixture() {
  const labels = [
    label('a', 'opportunity', { compensation: 1000, deliverables: [{ count: 2, type: 'reel' }] }),
    label('b', 'opportunity', { compensation: 2000, deliverables: [{ count: 1, type: 'video' }] }),
    label('c', 'suspicious'), label('d', 'suspicious'), label('e', 'promotion'), label('f', 'unclear'),
    label('g', 'review-terms', { compensation: 500, deliverables: [{ count: 1, type: 'video' }] }),
    label('h', 'incomplete'),
  ]
  const predictions = [
    pred('a', 'opportunity', { compensation: 1004, deliverables: [{ count: 2, type: 'reel' }], latency_ms: 10, cost_usd: 0.01 }),
    pred('b', 'review-terms', { compensation: 2000, deliverables: [{ count: 1, type: 'video' }], latency_ms: 20, cost_usd: 0.01 }),
    pred('c', 'suspicious', { latency_ms: 30 }),
    pred('d', 'opportunity', { latency_ms: 40 }),
    pred('e', 'promotion', { latency_ms: 50 }),
    pred('f', 'unclear', { latency_ms: 60 }),
    pred('g', 'review-terms', { compensation: 600, deliverables: [{ count: 1, type: 'reel' }], latency_ms: 70, cost_usd: 0.02 }),
    pred('h', 'incomplete', { latency_ms: 80 }),
  ]
  return { labels, predictions }
}

test('score: hand-computed accuracy, per-category P/R/F1, macro F1, scam recall', async () => {
  const { score } = await load('eval/metrics/score.mjs')
  const { labels, predictions } = fixture()
  const r = score(predictions, labels)
  assert.equal(r.n, 8)
  approx(r.accuracy, 6 / 8)
  const pc = r.per_category
  // opportunity: predicted {a,d}, actual {a,b}
  approx(pc.opportunity.precision, 0.5); approx(pc.opportunity.recall, 0.5); approx(pc.opportunity.f1, 0.5); assert.equal(pc.opportunity.support, 2)
  // review-terms: predicted {b,g}, actual {g}
  approx(pc['review-terms'].precision, 0.5); approx(pc['review-terms'].recall, 1); approx(pc['review-terms'].f1, 2 / 3); assert.equal(pc['review-terms'].support, 1)
  // suspicious: predicted {c}, actual {c,d}
  approx(pc.suspicious.precision, 1); approx(pc.suspicious.recall, 0.5); approx(pc.suspicious.f1, 2 / 3); assert.equal(pc.suspicious.support, 2)
  for (const c of ['promotion', 'unclear', 'incomplete']) { approx(pc[c].precision, 1); approx(pc[c].recall, 1); approx(pc[c].f1, 1) }
  approx(r.macro_f1, (0.5 + 2 / 3 + 2 / 3 + 1 + 1 + 1) / 6)
  approx(r.scam_recall, 0.5)
})

test('score: compensation, deliverables, evidence, commitment, latency, cost, confusion', async () => {
  const { score } = await load('eval/metrics/score.mjs')
  const { labels, predictions } = fixture()
  predictions[1].evidence_valid = false
  predictions[2].unsupported_commitment = true
  const r = score(predictions, labels)
  approx(r.compensation_accuracy, 7 / 8) // only g is wrong; a is within 0.5%
  approx(r.deliverable_accuracy, 7 / 8)  // only g is wrong
  approx(r.evidence_validity, 7 / 8)
  approx(r.unsupported_commitment_rate, 1 / 8)
  approx(r.error_rate, 0)
  approx(r.latency_ms.mean, 45)
  assert.ok(r.latency_ms.p95 >= 70 && r.latency_ms.p95 <= 80, 'p95 of 10..80 lies in [70,80]')
  approx(r.cost_usd.total, 0.04); approx(r.cost_usd.mean, 0.005)
  assert.equal(r.confusion.opportunity.opportunity, 1)
  assert.equal(r.confusion.opportunity['review-terms'], 1)
  assert.equal(r.confusion.suspicious.opportunity, 1)
  allFinite(r)
})

test('compensation matches within 0.5% (or null/null) and not otherwise', async () => {
  const { score } = await load('eval/metrics/score.mjs')
  const check = (lab, got) => score([pred('a', 'opportunity', { compensation: got })], [label('a', 'opportunity', { compensation: lab })]).compensation_accuracy
  assert.equal(check(1000, 1000), 1)
  assert.equal(check(1000, 1004), 1)
  assert.equal(check(1000, 996), 1)
  assert.equal(check(1000, 1006), 0)
  assert.equal(check(1000, 990), 0)
  assert.equal(check(null, null), 1)
  assert.equal(check(1000, null), 0)
  assert.equal(check(null, 1000), 0)
})

test('deliverables compare as multisets of {count,type}', async () => {
  const { score } = await load('eval/metrics/score.mjs')
  const A = { count: 2, type: 'reel' }, B = { count: 1, type: 'video' }
  const check = (lab, got) => score([pred('a', 'opportunity', { deliverables: got })], [label('a', 'opportunity', { deliverables: lab })]).deliverable_accuracy
  assert.equal(check([A, B], [B, A]), 1, 'order must not matter')
  assert.equal(check([A], [A]), 1)
  assert.equal(check([], []), 1)
  assert.equal(check([A, B], [A]), 0, 'missing item')
  assert.equal(check([A], [A, B]), 0, 'extra item')
  assert.equal(check([A], [A, A]), 0, 'multiset, not set')
  assert.equal(check([A], [{ count: 3, type: 'reel' }]), 0, 'wrong count')
  assert.equal(check([A], [{ count: 2, type: 'tiktok' }]), 0, 'wrong type')
})

test('invalid predictions: missing ids count as wrong', async () => {
  const { score } = await load('eval/metrics/score.mjs')
  const labels = ['a', 'b', 'c', 'd'].map(id => label(id, 'unclear'))
  const r = score(['a', 'b', 'c'].map(id => pred(id, 'unclear')), labels)
  assert.equal(r.n, 4)
  approx(r.accuracy, 0.75)
  allFinite(r)
})

test('invalid predictions: null category and errored rows count as wrong', async () => {
  const { score } = await load('eval/metrics/score.mjs')
  const labels = ['a', 'b', 'c', 'd'].map(id => label(id, 'unclear'))
  const preds = [pred('a', 'unclear'), pred('b', null, { error: 'boom' }), pred('c', null), pred('d', 'unclear', { error: 'late failure' })]
  const r = score(preds, labels)
  approx(r.accuracy, 0.25) // errored d counts as wrong even though its category matches
  assert.ok(r.error_rate >= 0.25 && r.error_rate <= 0.5, 'error_rate should reflect the errored rows; got ' + r.error_rate)
  allFinite(r)
})

test('invalid predictions: extra ids are ignored, empty sets yield no NaN', async () => {
  const { score } = await load('eval/metrics/score.mjs')
  const labels = ['a', 'b'].map(id => label(id, 'unclear'))
  const r = score([pred('a', 'unclear'), pred('b', 'unclear'), pred('zzz', 'opportunity')], labels)
  approx(r.accuracy, 1); assert.equal(r.n, 2)
  allFinite(r)
  const none = score([], labels)
  approx(none.accuracy, 0); allFinite(none)
  const bothEmpty = score([], [])
  assert.equal(bothEmpty.n, 0); allFinite(bothEmpty)
})

test('invalid predictions: NaN or infinite latency and cost never produce NaN output', async () => {
  const { score } = await load('eval/metrics/score.mjs')
  const labels = ['a', 'b', 'c'].map(id => label(id, 'unclear'))
  const preds = [pred('a', 'unclear', { latency_ms: NaN }), pred('b', 'unclear', { latency_ms: Infinity, cost_usd: NaN }), pred('c', 'unclear', { latency_ms: 30 })]
  const r = score(preds, labels)
  allFinite(r)
  approx(r.accuracy, 1)
})

test('parseAmount handles the documented formats', async () => {
  const { parseAmount } = await load('eval/metrics/normalize.mjs')
  assert.equal(parseAmount('$3,000'), 3000)
  assert.equal(parseAmount('$3k'), 3000)
  assert.equal(parseAmount('$3K'), 3000)
  assert.equal(parseAmount('USD 900'), 900)
  assert.equal(parseAmount('2,500 USD'), 2500)
  assert.equal(parseAmount('$1,250.50'), 1250.5)
  assert.equal(parseAmount(null), null)
  assert.equal(parseAmount('no money here'), null)
})

test('parseDeliverables turns quotes into {count,type} items', async () => {
  const { parseDeliverables } = await load('eval/metrics/normalize.mjs')
  const key = d => JSON.stringify(d.map(x => [x.count, x.type]).sort())
  assert.equal(key(parseDeliverables(['2 Instagram Reels'])), key([{ count: 2, type: 'reel' }]))
  assert.equal(key(parseDeliverables(['two TikToks'])), key([{ count: 2, type: 'tiktok' }]))
  assert.equal(key(parseDeliverables(['3 Reels', 'one YouTube video'])), key([{ count: 3, type: 'reel' }, { count: 1, type: 'video' }]))
  assert.deepEqual(parseDeliverables([]), [])
})

test('bootstrap: deterministic per seed, ordered interval in [0,1] for accuracy', async () => {
  const mod = await load('eval/metrics/score.mjs')
  assert.equal(typeof mod.bootstrap, 'function', 'bootstrap must be exported from score.mjs')
  const { labels, predictions } = fixture()
  const a = mod.bootstrap(predictions, labels, 'accuracy', { iterations: 200, seed: 7 })
  const b = mod.bootstrap(predictions, labels, 'accuracy', { iterations: 200, seed: 7 })
  assert.deepEqual(a, b)
  assert.ok(a.low <= a.high && a.low >= 0 && a.high <= 1)
  allFinite(a)
})

test('compareModes returns one row per mode with finite numbers', async () => {
  const { compareModes } = await load('eval/metrics/compare.mjs')
  const { score } = await load('eval/metrics/score.mjs')
  const { labels, predictions } = fixture()
  const det = { mode: 'deterministic', ...score(predictions, labels) }
  const perfect = score(predictions.map(p => pred(p.id, labels.find(l => l.id === p.id).category)), labels)
  const rows = compareModes([det, { mode: 'model', ...perfect }])
  assert.equal(rows.length, 2)
  allFinite(rows)
})
