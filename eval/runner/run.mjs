// Runs the analyzer over a split. Reads only emails and split files, never reference answers.
// Only `body` is ever passed to an analyzer.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyze, PROMPT_VERSION } from '../../analysis.js'
import { parseAmount, parseDeliverables, unsupportedCommitment } from '../metrics/normalize.mjs'

export function readJsonl(path) {
  const records = [], errors = []
  readFileSync(path, 'utf8').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return
    try { const o = JSON.parse(line); o && typeof o === 'object' && !Array.isArray(o) ? records.push(o) : errors.push({ line: i + 1, message: 'not an object' }) }
    catch (e) { errors.push({ line: i + 1, message: e.message }) }
  })
  return { records, errors }
}

const exact = (body, items) => (items || []).every(x => typeof x?.quote === 'string' && body.slice(x.index, x.index + x.quote.length) === x.quote)

// Result of analyze/analyzeWithModel -> Prediction (internal-schema.json). No reference fields involved.
export function toPrediction(id, mode, body, r, latency_ms, cost_usd) {
  const dq = (r.evidence || []).filter(e => e.field === 'Deliverables').map(e => e.quote)
  const amount = r.fields?.['Amount mentioned'] ?? null
  return { id, mode, source: r.source === 'model' ? 'model' : 'rules', category: r.category ?? null,
    compensation: parseAmount(amount), compensation_quote: amount,
    deliverables: parseDeliverables(dq.length ? dq : (r.fields?.Deliverables ? [r.fields.Deliverables] : [])),
    evidence_valid: exact(body, r.evidence) && exact(body, r.risks),
    unsupported_commitment: unsupportedCommitment(r.draft, body),
    latency_ms, cost_usd, error: null }
}

async function defaultModel(usageFile) {
  const server = await import('../../server.mjs')
  const file = usageFile ?? process.env.DEALDESK_USAGE_FILE ?? fileURLToPath(new URL('../../.usage.json', import.meta.url))
  const spent = () => { try { return server.readLedger(file)?.cost_usd ?? 0 } catch { return 0 } }
  return async body => {
    const before = spent()
    const result = await server.analyzeWithModel(body, usageFile ? { usageFile } : {})
    return { ...result, cost_usd: Math.max(0, spent() - before) }
  }
}

const CATEGORIES = ['opportunity', 'review-terms', 'incomplete', 'suspicious', 'promotion', 'unclear']
function invalidReason(r) {
  if (r === null || typeof r !== 'object' || Array.isArray(r)) return 'not an object'
  if (!CATEGORIES.includes(r.category)) return 'category is not one of the schema categories'
  if (r.fields != null && (typeof r.fields !== 'object' || Array.isArray(r.fields))) return 'fields is not an object'
  return null
}

export async function runEvaluation({ datasetDir, split, mode, allowPaid = false, analyzeModel, limit, usageFile, includeResults = false } = {}) {
  if (!['deterministic', 'model', 'hybrid'].includes(mode)) throw new Error(`unknown mode: ${mode}`)
  if (!['dev', 'val', 'test'].includes(split)) throw new Error(`unknown split: ${split}`)
  if (mode !== 'deterministic' && !analyzeModel && !allowPaid)
    throw new Error('paid model calls are disabled: pass allowPaid: true (--allow-paid) or inject an analyzeModel stub')
  const started_at = new Date().toISOString()
  const { records, errors } = readJsonl(join(datasetDir, 'emails.jsonl'))
  const ids = JSON.parse(readFileSync(join(datasetDir, 'splits.json'), 'utf8'))[split] ?? []
  const byId = new Map(records.map(r => [r.id, r]))
  const chosen = ids.slice(0, limit > 0 ? limit : undefined)
  const model = mode === 'deterministic' ? null : (analyzeModel ?? await defaultModel(usageFile))
  const predictions = [], fallbacks = [], results = []
  for (const id of chosen) {
    const body = byId.get(id)?.body
    const t0 = performance.now()
    try {
      if (typeof body !== 'string') throw new Error('email record missing or has no body')
      let r = analyze(body), cost = 0
      if (mode === 'model' || (mode === 'hybrid' && ['incomplete', 'unclear'].includes(r.category))) {
        r = await model(body)
        const bad = invalidReason(r)
        if (bad) throw new Error('invalid model result: ' + bad)
        cost = typeof r?.cost_usd === 'number' ? r.cost_usd : 0
        if (r?.source !== 'model') fallbacks.push({ id, status: r?.ai_status ?? 'unknown' }) // rules output stays rules, but is counted
      }
      predictions.push(toPrediction(id, mode, body, r, Math.round((performance.now() - t0) * 1000) / 1000, cost))
      if (includeResults) results.push({ id, result: r }) // analyzer output as returned; error records are omitted
    } catch (e) {
      predictions.push({ id, mode, source: 'none', category: null, compensation: null, deliverables: [], evidence_valid: false,
        unsupported_commitment: false, latency_ms: Math.round((performance.now() - t0) * 1000) / 1000, cost_usd: 0, error: String(e?.message ?? e) })
    }
  }
  return { predictions, ...(includeResults && { results }), meta: { mode, split, records: predictions.length, prompt_version: PROMPT_VERSION,
    model: mode === 'deterministic' ? null : (analyzeModel ? 'injected' : (process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5')),
    cost_usd: predictions.reduce((a, p) => a + p.cost_usd, 0), model_fallbacks: { count: fallbacks.length, by_status: fallbacks.reduce((o, f) => (o[f.status] = (o[f.status] || 0) + 1, o), {}) },
    fallback_ids: fallbacks.map(f => f.id), read_errors: errors, started_at, finished_at: new Date().toISOString() } }
}
