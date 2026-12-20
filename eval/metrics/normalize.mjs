// Normalizers shared by the runner (predictions) and the scorer. Pure functions, no I/O.
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const TYPES = [['reel', /reels?\b/i], ['tiktok', /tiktoks?\b/i], ['short', /shorts?\b/i], ['video', /videos?\b/i],
  ['post', /posts?\b/i], ['story', /stor(?:y|ies)\b/i], ['stream', /(?:live)?streams?\b/i], ['integration', /integrations?\b/i]]

// "$3,000", "$3k", "USD 900", "2,500 USD", "€1.5k" -> number; null when there is no amount.
export function parseAmount(quote) {
  if (typeof quote !== 'string') return null
  const m = quote.match(/(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*([kK])?\b/)
  if (!m) return null
  const n = parseFloat(m[1].replace(/,/g, ''))
  return m[2] ? n * 1000 : n
}

// ["two TikToks", "1 YouTube video"] -> [{count:2,type:'tiktok'}, {count:1,type:'video'}]
export function parseDeliverables(quotes) {
  const out = []
  for (const q of Array.isArray(quotes) ? quotes : []) {
    if (typeof q !== 'string') continue
    const m = q.match(/^\s*(\d+|[a-z]+)\b/i)
    const count = m ? (/^\d+$/.test(m[1]) ? parseInt(m[1], 10) : WORDS[m[1].toLowerCase()]) : undefined
    if (!count || count < 1) continue
    out.push({ count, type: TYPES.find(([, re]) => re.test(q))?.[0] ?? 'other' })
  }
  return out
}

export const sameDeliverables = (a, b) => {
  const key = list => list.map(d => `${d.type}:${d.count}`).sort().join('|')
  return key(a ?? []) === key(b ?? [])
}
export const sameCompensation = (a, b) =>
  (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= 0.005 * Math.max(Math.abs(a), Math.abs(b)))

// Shared with validateModelResult so evaluation and production use the same detector.
export { hasUnsupportedCommitment as unsupportedCommitment } from '../../analysis.js'
