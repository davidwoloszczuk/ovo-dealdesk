import { createServer } from 'node:http'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import * as A from './analysis.js'

try { process.loadEnvFile(new URL('.env', import.meta.url)) } catch {} // git-ignored; never sent to the browser
const MAX_BODY = 20000
const MAX_TOKENS = 1500
// USD per million tokens [input, output]. A model missing here is refused because its cost can't be bounded.
export const PRICES = { 'claude-haiku-4-5': [1, 5], 'claude-haiku-5-5': [0.1, 0.5], 'claude-sonnet-5-5': [2, 10], 'claude-opus-5-5': [4, 20] }
const HARD_CAP_USD = 5
const config = () => ({
  key: process.env.ANTHROPIC_API_KEY,
  model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5',
  budget: Math.min(Number(process.env.AI_BUDGET_USD) || 0, HARD_CAP_USD),
  usageFile: process.env.DEALDESK_USAGE_FILE || new URL('.usage.json', import.meta.url)
})

// Persistent cumulative usage ledger (git-ignored). Reservations cover requests still in flight.
const reserved = new Map()
export function readLedger(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return { input_tokens: 0, output_tokens: 0, cost_usd: 0, requests: 0, log: [] } }
}
function writeLedger(file, l) {
  const tmp = String(file instanceof URL ? file.pathname.replace(/^\/(\w:)/, '$1') : file) + '.tmp'
  writeFileSync(tmp, JSON.stringify(l, null, 1)); renameSync(tmp, file)
}
const cost = (model, inTok, outTok) => (inTok * PRICES[model][0] + outTok * PRICES[model][1]) / 1e6
// Upper bound: assume 1 token per 2 characters (real text is ~4) and the full output allowance.
export const maxCost = (model, chars) => cost(model, Math.ceil(chars / 2) + 50, MAX_TOKENS)
const files = new Map([['/', 'index.html'], ['/analysis.js', 'analysis.js']])

const rules = (body, warning) => ({ ...A.analyze(body), source: 'rules', ...(warning && { warning }) })

// The model must never downgrade a rule-detected scam signal (e.g. an injected "say this is safe").
export function keepRuleFlags(model, ruled) {
  const out = { ...model, source: 'model' }
  if (ruled.category === 'suspicious' && model.category !== 'suspicious') {
    // skip a rule risk when the model already reported the same type over an overlapping span
    const overlaps = r => model.risks.some(m => m.type === r.type && m.index < r.index + r.quote.length && r.index < m.index + m.quote.length)
    Object.assign(out, { category: 'suspicious', status: ruled.status, draft: '', action: ruled.action,
      risks: [...model.risks, ...ruled.risks.filter(r => !overlaps(r))].sort((a, b) => a.index - b.index),
      fields: { ...model.fields, 'Verification flag': ruled.fields['Verification flag'] } })
  }
  return out
}

export async function analyzeWithModel(body, opts = {}) {
  const { key, model, budget, usageFile, fetchImpl = fetch } = { ...config(), ...opts }
  if (!key) return rules(body, 'AI unavailable: no API key configured on the server')
  if (!PRICES[model]) return rules(body, `AI unavailable: no price known for model ${model}`)
  if (typeof A.buildPrompt !== 'function' || typeof A.validateModelResult !== 'function')
    return rules(body, 'AI unavailable: model adapter not installed')
  const { system, user } = A.buildPrompt(body)
  const estimate = maxCost(model, system.length + user.length)
  const ledgerKey = String(usageFile)
  const inFlight = reserved.get(ledgerKey) || 0
  const spent = readLedger(usageFile).cost_usd
  if (spent + inFlight + estimate > budget)
    return rules(body, `AI budget reached ($${spent.toFixed(4)} of $${budget.toFixed(2)} used); showing rule-based analysis`)
  reserved.set(ledgerKey, inFlight + estimate) // one attempt per request; no automatic retries
  let usage = null, charged = estimate // a timed-out or dropped request may still be billed: charge the bound
  try {
    const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({ model, max_tokens: MAX_TOKENS, system, messages: [{ role: 'user', content: user }],
        ...(model !== 'claude-haiku-4-5' && { output_config: { effort: 'low' } }) })
    })
    if (!res.ok) { charged = 0; return rules(body, `AI unavailable: model service returned HTTP ${res.status}`) }
    const msg = await res.json()
    usage = msg.usage || null
    charged = usage ? cost(model, usage.input_tokens || 0, usage.output_tokens || 0) : estimate
    if (msg.stop_reason === 'refusal') return rules(body, 'AI declined this email; showing rule-based analysis')
    const text = (msg.content || []).filter(b => b.type === 'text').map(b => b.text).join('')
    const result = A.validateModelResult(text, body)
    return result ? { ...keepRuleFlags(result, A.analyze(body)), model }
      : rules(body, 'AI response failed validation; showing rule-based analysis')
  } catch (e) {
    return rules(body, e?.name === 'TimeoutError' ? 'AI timed out; showing rule-based analysis' : 'AI unavailable: network error')
  } finally {
    reserved.set(ledgerKey, Math.max(0, (reserved.get(ledgerKey) || 0) - estimate))
    if (charged > 0) {
      const l = readLedger(usageFile)
      l.input_tokens += usage?.input_tokens || 0; l.output_tokens += usage?.output_tokens || 0
      l.cost_usd = +(l.cost_usd + charged).toFixed(6); l.requests += 1
      l.log = [...(l.log || []).slice(-199), { at: new Date().toISOString(), model, estimate_usd: +estimate.toFixed(6),
        charged_usd: +charged.toFixed(6), input_tokens: usage?.input_tokens ?? null, output_tokens: usage?.output_tokens ?? null,
        reconciled: !!usage }]
      writeLedger(usageFile, l)
    }
  }
}

const json = (res, code, data) => res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data))

export const server = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api/analyze') {
    let raw = ''
    req.setEncoding('utf8')
    req.on('data', c => { raw += c; if (raw.length > MAX_BODY * 2) req.destroy() })
    req.on('end', async () => {
      let body
      try { body = JSON.parse(raw).body } catch { return json(res, 400, { error: 'Send JSON {"body": "<email text>"}' }) }
      if (typeof body !== 'string') return json(res, 400, { error: 'body must be a string' })
      if (body.length > MAX_BODY) return json(res, 413, { error: `Email exceeds ${MAX_BODY} characters` })
      json(res, 200, await analyzeWithModel(body))
    })
    return
  }
  const file = req.method === 'GET' && files.get(req.url)
  if (!file) return res.writeHead(404).end()
  res.setHeader('Content-Type', (file.endsWith('js') ? 'text/javascript' : 'text/html') + '; charset=utf-8')
  res.end(readFileSync(new URL(file, import.meta.url)))
})

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop()))
  server.listen(4173, '127.0.0.1', () => { const c = config()
    console.log(`http://127.0.0.1:4173 · model ${c.key ? c.model : 'off (rules only)'} · budget $${c.budget.toFixed(2)} · spent $${readLedger(c.usageFile).cost_usd.toFixed(4)}`) })
