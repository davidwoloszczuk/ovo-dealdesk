// Joins predictions to labels by id (the only place labels are used) and computes the report.
import { sameCompensation, sameDeliverables } from './normalize.mjs'

const CATS = ['opportunity', 'review-terms', 'incomplete', 'suspicious', 'promotion', 'unclear']
// Any ratio with a zero denominator is null (not applicable), never 0 or NaN.
const div = (a, b) => (b ? a / b : null)
const round = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1e6) / 1e6)

function percentile(sorted, p) {
  if (!sorted.length) return null
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
}

// pairs: [{label, pred|null}]. A null or errored prediction counts as wrong everywhere.
export function scorePairs(pairs) {
  const n = pairs.length
  const ok = p => p && !p.error && p.category
  const confusion = Object.fromEntries(CATS.map(c => [c, {}]))
  let correct = 0, comp = 0, deliv = 0, errors = 0, scam = 0, scamHit = 0
  const answered = pairs.filter(({ pred }) => pred && !pred.error)
  for (const { label, pred } of pairs) {
    const got = ok(pred) ? pred.category : 'none'
    confusion[label.category][got] = (confusion[label.category][got] || 0) + 1
    if (got === label.category) correct++
    if (!pred || pred.error) errors++
    if (label.is_scam) { scam++; if (got === 'suspicious') scamHit++ }
    if (ok(pred) && sameCompensation(pred.compensation, label.compensation)) comp++
    if (ok(pred) && sameDeliverables(pred.deliverables, label.deliverables)) deliv++
  }
  const per_category = {}
  for (const c of CATS) {
    const tp = pairs.filter(({ label, pred }) => label.category === c && ok(pred) && pred.category === c).length
    const predicted = pairs.filter(({ pred }) => ok(pred) && pred.category === c).length
    const support = pairs.filter(({ label }) => label.category === c).length
    per_category[c] = { precision: round(div(tp, predicted)), recall: round(div(tp, support)), f1: round(div(2 * tp, predicted + support)), support }
  }
  const supported = CATS.filter(c => per_category[c].support > 0)
  const lat = pairs.map(({ pred }) => pred?.latency_ms ?? 0).sort((a, b) => a - b)
  const costs = pairs.map(({ pred }) => pred?.cost_usd ?? 0)
  const total = costs.reduce((a, b) => a + b, 0)
  return {
    n, accuracy: round(div(correct, n)), per_category,
    macro_f1: round(div(supported.reduce((a, c) => a + per_category[c].f1, 0), supported.length)), // null when no category has support
    scam_recall: round(div(scamHit, scam)),
    compensation_accuracy: round(div(comp, n)), deliverable_accuracy: round(div(deliv, n)),
    // evidence_validity and unsupported_commitment_rate use answered (non-error) predictions as denominator
    evidence_validity: round(div(answered.filter(({ pred }) => pred.evidence_valid).length, answered.length)),
    unsupported_commitment_rate: round(div(answered.filter(({ pred }) => pred.unsupported_commitment).length, answered.length)),
    error_rate: round(div(errors, n)),
    latency_ms: { mean: round(div(lat.reduce((a, b) => a + b, 0), n)), p95: round(percentile(lat, 0.95)) },
    cost_usd: { total: round(total), mean: round(div(total, n)) },
    confusion,
  }
}

// Every label passed in is scored: a label with no prediction counts as wrong (n = number of labels).
// opts.ids narrows the labels to a subset. Predictions whose id has no label are ignored and counted as extra_predictions.
export function pairUp(predictions, labels, opts = {}) {
  const keep = opts.ids ? new Set(opts.ids) : null
  const scored = labels.filter(l => !keep || keep.has(l.id))
  const byPred = new Map(predictions.map(p => [p.id, p]))
  const labelIds = new Set(scored.map(l => l.id))
  return { pairs: scored.map(label => ({ label, pred: byPred.get(label.id) ?? null })),
    extra: predictions.filter(p => !labelIds.has(p.id)).length }
}

export function score(predictions, labels, opts = {}) {
  const { pairs, extra } = pairUp(predictions, labels, opts)
  return { ...scorePairs(pairs), extra_predictions: extra }
}

// Seeded paired bootstrap, 95% interval. metric: key of the report ('accuracy', 'latency_ms.p95') or fn(report) -> number.
export function bootstrap(predictions, labels, metric, { iterations = 1000, seed = 1, ids } = {}) {
  const { pairs } = pairUp(predictions, labels, { ids })
  const get = typeof metric === 'function' ? metric : r => String(metric).split('.').reduce((o, k) => o?.[k], r)
  let s = seed >>> 0
  const rand = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  if (!pairs.length) return { low: null, high: null }
  const vals = []
  for (let i = 0; i < iterations; i++) { const v = get(scorePairs(pairs.map(() => pairs[Math.floor(rand() * pairs.length)]))); if (Number.isFinite(v)) vals.push(v) }
  if (get(scorePairs(pairs)) == null || !vals.length) return { low: null, high: null }
  vals.sort((a, b) => a - b)
  return { low: vals[Math.floor(0.025 * (vals.length - 1))], high: vals[Math.ceil(0.975 * (vals.length - 1))] }
}
