import { analyze, validateModelResult } from '../../analysis.js'
export { analyze, validateModelResult }
export const types = r => r.risks.map(x => x.type)
export const amountOf = r => r.fields['Amount mentioned']
export const ev = (r, field) => r.evidence.filter(e => e.field === field).map(e => e.quote)
export function parseAmt(q) {
  if (q == null) return null
  const m = String(q).match(/(\d[\d,\s]*(?:\.\d+)?)\s*([kKmM])?/)
  if (!m) return null
  const n = parseFloat(m[1].replace(/[,\s]/g, ''))
  return n * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1)
}
// every evidence and risk quote equals body.slice(index, index+len)
export function quotesExact(r, body) {
  return [...r.evidence, ...r.risks].every(x => body.slice(x.index, x.index + x.quote.length) === x.quote)
}
export const money = body => [...body.matchAll(/[$€£]\s?\d[\d,.\s]*[kKmM]?/g)].map(m => m[0].trim())
export const modelJson = (o, extra = {}) => JSON.stringify({
  category: 'opportunity', status: 'Opportunity',
  fields: { 'Amount mentioned': null, Deliverables: null, Timing: null, 'Rights or restrictions': null, 'Verification flag': null },
  missing: [], risks: [], evidence: [], action: 'Review the details before replying.', draft: '', ...o, ...extra })
