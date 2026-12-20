import { createServer } from 'node:http'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as A from './analysis.js'

try { process.loadEnvFile(new URL('.env', import.meta.url)) } catch {} // git-ignored; never sent to the browser
const MAX_BODY = 20000
const MAX_TOKENS = 1500
// Tokens the API adds around system/messages (role markers, framing). Deliberately generous.
const REQUEST_OVERHEAD_TOKENS = 200
// USD per million tokens [input, output]. A model missing here is refused because its cost can't be bounded.
export const PRICES = { 'claude-haiku-4-5': [1, 5], 'claude-haiku-5-5': [0.1, 0.5], 'claude-sonnet-5-5': [2, 10], 'claude-opus-5-5': [4, 20] }
const HARD_CAP_USD = 5
const config = () => ({
  key: process.env.ANTHROPIC_API_KEY,
  model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5',
  budget: Math.min(Math.max(Number(process.env.AI_BUDGET_USD) || 0, 0), HARD_CAP_USD),
  usageFile: process.env.DEALDESK_USAGE_FILE || new URL('.usage.json', import.meta.url)
})
const promptVersion = () => A.PROMPT_VERSION ?? 'unversioned'

// ---- Persistent cumulative usage ledger (git-ignored) ----
const blank = () => ({ input_tokens: 0, output_tokens: 0, cost_usd: 0, requests: 0, log: [] })
const count = v => Number.isInteger(v) && v >= 0
export const validLedger = l => !!l && typeof l === 'object' && !Array.isArray(l) &&
  count(l.input_tokens) && count(l.output_tokens) && count(l.requests) &&
  typeof l.cost_usd === 'number' && Number.isFinite(l.cost_usd) && l.cost_usd >= 0 && Array.isArray(l.log)
function writeLedger(file, l) {
  const path = file instanceof URL ? fileURLToPath(file) : String(file) // decodes %20 etc. on every platform
  writeFileSync(path + '.tmp', JSON.stringify(l, null, 1)); renameSync(path + '.tmp', path)
}
// A missing ledger is created on disk before any paid call; an unreadable or invalid one disables paid
// inference and is never overwritten, so its contents stay available for recovery.
export function loadLedger(file) {
  let raw
  try { raw = readFileSync(file, 'utf8') } catch (e) {
    if (e.code !== 'ENOENT') return { ok: false, reason: `usage ledger cannot be read (${e.code})` }
    try { writeLedger(file, blank()); return { ok: true, ledger: blank() } }
    catch (e2) { return { ok: false, reason: `usage ledger cannot be created (${e2.code || e2.message})` } }
  }
  let l
  try { l = JSON.parse(raw) } catch { return { ok: false, reason: 'usage ledger is not valid JSON' } }
  return validLedger(l) ? { ok: true, ledger: l } : { ok: false, reason: 'usage ledger has missing, invalid or negative values' }
}
export const readLedger = file => loadLedger(file).ledger ?? null

// ---- Cost bounds ----
const cost = (model, inTok, outTok) => (inTok * PRICES[model][0] + outTok * PRICES[model][1]) / 1e6
// Guaranteed upper bound: every input token covers at least one UTF-8 byte, so input tokens <= bytes,
// plus fixed request overhead; output can never exceed max_tokens.
export const maxCost = (model, bytes) => cost(model, bytes + REQUEST_OVERHEAD_TOKENS, MAX_TOKENS)
export function requestBound(model, body) {
  const { system, user } = A.buildPrompt(body)
  return maxCost(model, Buffer.byteLength(system, 'utf8') + Buffer.byteLength(user, 'utf8'))
}

const reserved = new Map() // ledger file -> USD reserved by requests still in flight
const files = new Map([['/', 'index.html'], ['/analysis.js', 'analysis.js']])
const rules = (body, warning, ai_status) => ({ ...A.analyze(body), source: 'rules', ...(warning && { warning, ai_status }) })

// Current availability of paid inference, without spending anything.
export function aiStatus(opts = {}) {
  const { key, model, budget, usageFile } = { ...config(), ...opts }
  const base = { model, prompt_version: promptVersion() }
  if (!key) return { ai: 'no-key', ...base }
  if (!PRICES[model] || typeof A.buildPrompt !== 'function') return { ai: 'unavailable', ...base }
  const l = loadLedger(usageFile)
  if (!l.ok) return { ai: 'ledger-invalid', reason: l.reason, ...base }
  const left = budget - l.ledger.cost_usd - (reserved.get(String(usageFile)) || 0)
  return { ai: left >= requestBound(model, '') ? 'enabled' : 'budget', ...base }
}

// The model must never downgrade a rule-detected scam signal, and never report an outgoing fee as pay.
export function keepRuleFlags(model, ruled) {
  const out = { ...model, source: 'model' }
  const amt = out.fields?.['Amount mentioned']
  if (amt && ruled.risks.some(r => r.type === 'payment-request' && (r.quote.includes(amt) || amt.includes(r.quote))))
    out.fields = { ...out.fields, 'Amount mentioned': ruled.fields['Amount mentioned'] }
  if (ruled.category === 'suspicious' && model.category !== 'suspicious') {
    // skip a rule risk when the model already reported the same type over an overlapping span
    const overlaps = r => model.risks.some(m => m.type === r.type && m.index < r.index + r.quote.length && r.index < m.index + m.quote.length)
    Object.assign(out, { category: 'suspicious', status: ruled.status, draft: '', action: ruled.action,
      risks: [...model.risks, ...ruled.risks.filter(r => !overlaps(r))].sort((a, b) => a.index - b.index),
      fields: { ...out.fields, 'Verification flag': ruled.fields['Verification flag'] } })
  }
  // On any rule-detected scam signal, the verification action and the withheld draft always win.
  if (ruled.category === 'suspicious') Object.assign(out, { action: ruled.action, draft: '' })
  return out
}

export async function analyzeWithModel(body, opts = {}) {
  const { key, model, budget, usageFile, fetchImpl = fetch } = { ...config(), ...opts }
  if (!key) return rules(body, 'AI unavailable: no API key configured on the server', 'no-key')
  if (!PRICES[model]) return rules(body, `AI unavailable: no price known for model ${model}`, 'unavailable')
  if (typeof A.buildPrompt !== 'function' || typeof A.validateModelResult !== 'function')
    return rules(body, 'AI unavailable: model adapter not installed', 'unavailable')
  const ledger = loadLedger(usageFile)
  if (!ledger.ok) {
    console.error(`DealDesk: paid inference disabled: ${ledger.reason}. The file was left untouched; repair or move it to re-enable AI.`)
    return rules(body, `AI disabled: ${ledger.reason}. The ledger was left untouched for recovery; showing rule-based analysis`, 'ledger-invalid')
  }
  const { system, user } = A.buildPrompt(body)
  const estimate = requestBound(model, body)
  const ledgerKey = String(usageFile)
  const inFlight = reserved.get(ledgerKey) || 0
  const spent = ledger.ledger.cost_usd
  if (spent + inFlight + estimate > budget)
    return rules(body, `AI budget reached ($${spent.toFixed(4)} of $${budget.toFixed(2)} used); showing rule-based analysis`, 'budget')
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
    if (!res.ok) { charged = 0; return rules(body, `AI unavailable: model service returned HTTP ${res.status}`, 'unavailable') }
    const msg = await res.json()
    usage = msg.usage || null
    charged = usage ? cost(model, usage.input_tokens || 0, usage.output_tokens || 0) : estimate
    if (msg.stop_reason === 'refusal') return rules(body, 'AI declined this email; showing rule-based analysis', 'unavailable')
    const text = (msg.content || []).filter(b => b.type === 'text').map(b => b.text).join('')
    const result = A.validateModelResult(text, body)
    return result ? { ...keepRuleFlags(result, A.analyze(body)), model, prompt_version: promptVersion(), ai_status: 'ok' }
      : rules(body, 'AI response failed validation; showing rule-based analysis', 'unavailable')
  } catch (e) {
    return rules(body, e?.name === 'TimeoutError' ? 'AI timed out; showing rule-based analysis' : 'AI unavailable: network error', 'unavailable')
  } finally {
    reserved.set(ledgerKey, Math.max(0, (reserved.get(ledgerKey) || 0) - estimate))
    if (charged > 0) {
      const now = loadLedger(usageFile)
      if (!now.ok) console.error(`DealDesk: could not record $${charged.toFixed(6)}: ${now.reason}. Ledger left untouched.`)
      else {
        const l = now.ledger
        l.input_tokens += usage?.input_tokens || 0; l.output_tokens += usage?.output_tokens || 0
        l.cost_usd = +(l.cost_usd + charged).toFixed(6); l.requests += 1
        l.log = [...l.log.slice(-199), { at: new Date().toISOString(), model, estimate_usd: +estimate.toFixed(6),
          charged_usd: +charged.toFixed(6), input_tokens: usage?.input_tokens ?? null, output_tokens: usage?.output_tokens ?? null,
          reconciled: !!usage }]
        // Never let a failed ledger write crash the server after the money was spent.
        try { writeLedger(usageFile, l) }
        catch (e) { console.error(`DealDesk: could not record ${charged.toFixed(6)} in the usage ledger (${e.code || e.message}).`) }
      }
    }
  }
}

const json = (res, code, data) => res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data))

// Paid analysis is only for the page this server serves. A cross-site page cannot send JSON without a CORS
// preflight (which this server never approves), its Origin is refused, and a foreign Host (DNS rebinding) is
// refused. All checks run before any budget is reserved, so a rejected request costs nothing.
export function localRequestProblem(req, port) {
  const local = [`127.0.0.1:${port}`, `localhost:${port}`]
  if (!local.includes(String(req.headers.host || '').toLowerCase())) return 'unexpected Host header'
  const origin = req.headers.origin
  if (origin !== undefined && !local.map(h => `http://${h}`).includes(String(origin).toLowerCase())) return 'requests from other origins are not accepted'
  if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return 'Content-Type must be application/json'
  return null
}

export const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/api/status') return json(res, 200, aiStatus())
  if (req.method === 'POST' && req.url === '/api/analyze') {
    const problem = localRequestProblem(req, server.address()?.port)
    if (problem) { req.resume(); return json(res, 403, { error: problem }) }
    let raw = ''
    req.setEncoding('utf8')
    req.on('data', c => { raw += c; if (raw.length > MAX_BODY * 2) req.destroy() })
    req.on('end', async () => {
      let body
      try { body = JSON.parse(raw).body } catch { return json(res, 400, { error: 'Send JSON {"body": "<email text>"}' }) }
      if (typeof body !== 'string') return json(res, 400, { error: 'body must be a string' })
      if (body.length > MAX_BODY) return json(res, 413, { error: `Email exceeds ${MAX_BODY} characters` })
      let out
      try { out = await analyzeWithModel(body) }
      catch (e) { console.error('DealDesk: analysis failed:', e?.message); out = rules(body, 'AI unavailable: internal error; showing rule-based analysis', 'unavailable') }
      json(res, 200, out)
    })
    return
  }
  const file = req.method === 'GET' && files.get(req.url)
  if (!file) return res.writeHead(404).end()
  res.setHeader('Content-Type', (file.endsWith('js') ? 'text/javascript' : 'text/html') + '; charset=utf-8')
  res.end(readFileSync(new URL(file, import.meta.url)))
})

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop()))
  server.listen(Number(process.env.PORT) || 4173, '127.0.0.1', () => { const c = config(), s = aiStatus()
    const l = loadLedger(c.usageFile)
    console.log(`http://127.0.0.1:${server.address().port} · model ${c.key ? c.model : 'off (rules only)'} · AI ${s.ai} · budget $${c.budget.toFixed(2)} · spent ${l.ok ? '$' + l.ledger.cost_usd.toFixed(4) : 'UNKNOWN (' + l.reason + ')'}`) })
