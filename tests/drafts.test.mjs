import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, hasUnsupportedCommitment } from '../analysis.js'

const JUNIPER = 'We can offer $3,000 for two TikToks by January 12. We need perpetual worldwide advertising rights and six months of category exclusivity.'
const MERIDIAN = 'We can offer $2,400 for 2 Reels by January 15.'
const HALO = 'Could you create 3 Reels for our new running line? Our target is to post by March 8.'
const NORTHWIND = 'We can offer $1,500 for 2 Reels by May 3. After review the fee may be $4,000 for the same Reels.'

test('Juniper: complete terms, no duration question, no commitment', () => {
  const d = analyze(JUNIPER).draft
  assert.match(d, /perpetual usage rights/)
  assert.match(d, /exclusivity/)
  assert.doesNotMatch(d, /clarify perpetual and exclusivity/i)
  assert.doesNotMatch(d, /how long|duration/i)
  assert.equal(hasUnsupportedCommitment(d, JUNIPER), false)
})

test('Meridian: asks about usage rights without questioning the amount', () => {
  const d = analyze(MERIDIAN).draft
  assert.match(d, /usage rights/i)
  assert.doesNotMatch(d, /\$2,400|budget/i)
})

test('Halo: asks about budget, not the posting date', () => {
  const d = analyze(HALO).draft
  assert.match(d, /budget/i)
  assert.doesNotMatch(d, /posting date|deadline/i)
})

test('Northwind: conflicting amounts quoted exactly and ask which applies', () => {
  const r = analyze(NORTHWIND)
  assert.ok(r.risks.some(x => x.type === 'conflicting-amounts'))
  assert.match(r.draft, /\$1,500/)
  assert.match(r.draft, /\$4,000/)
  assert.match(r.draft, /which amount applies/i)
})

test('exclusivity with no stated duration asks how long it lasts', () => {
  assert.match(analyze('We want exclusivity in your niche. Budget $500 for 1 video by May 5.').draft, /how long/i)
})

test('suspicious, promotion and unclear drafts stay empty', () => {
  for (const b of ['Pay a $40 processing fee to release your $5,000 sponsorship.', 'Shop now! Use coupon code SAVE and unsubscribe anytime.', 'hello', ''])
    assert.equal(analyze(b).draft, '')
})

const BODIES = [
  JUNIPER, MERIDIAN, HALO, NORTHWIND,
  'Paid media usage plus exclusivity for our campaign, 3 posts.',
  'We love your channel. Rights in perpetuity for 1 video by June 1, budget $800.',
  'Whitelisting for 90 days on 2 Reels, $1,200, post by 3/15.',
  'Interested in 4 Stories next month? We would like exclusive rights.',
  'Our brand would like a collaboration. Please share your rates.',
  'Budget is $10k for three YouTube videos, due by Friday. Non-exclusive.',
  'We can offer $700 for one dedicated video and perpetual license, due 2026-02-01.',
  'We can offer 1,000 USD or $2,000 for 2 TikToks. Exclusivity for one year.',
]
test('varied synthetic bodies produce safe, tidy drafts', () => {
  for (const b of BODIES) {
    const { draft } = analyze(b)
    for (const m of draft.match(/[$€£]\s?[\d,.]+k?/gi) ?? []) assert.ok(b.includes(m), `amount ${m} not in: ${b}`)
    assert.doesNotMatch(draft, /\b(?:perpetual-rights|paid-usage|conflicting-amounts|payment-request)\b/)
    assert.doesNotMatch(draft, /  /)
    assert.equal(hasUnsupportedCommitment(draft, b), false, draft)
    assert.ok(draft.length < 420, draft)
  }
})
