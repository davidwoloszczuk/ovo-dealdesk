// Deliverable and money extraction.
import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, amountOf, ev, parseAmt, quotesExact, types } from './helpers.mjs'

const has = (r, re) => ev(r, 'Deliverables').some(q => re.test(q))
const DELIV = [
  ['Reels', 'We pay $1,000 for 2 Reels.', /reels/i],
  ['TikToks', 'We pay $1,000 for three TikToks.', /tiktoks/i],
  ['YouTube integration', 'We pay $1,000 for one YouTube integration.', /integration/i],
  ['Shorts', 'We pay $1,000 for two YouTube Shorts.', /shorts/i],
  ['Stories', 'We pay $1,000 for 4 Stories.', /stor/i],
  ['story frames', 'We pay $1,000 for 3 story frames.', /story/i],
  ['sponsored posts', 'We pay $1,000 for two sponsored posts.', /posts/i],
  ['2x', 'We pay $1,000 for 2x Reels.', /2\s?x/i],
]
for (const [name, body, re] of DELIV) test(`deliverables detected: ${name}`, () => {
  const r = analyze(body)
  assert.ok(has(r, re), JSON.stringify(r.evidence))
  assert.ok(r.fields.Deliverables)
  assert.ok(!r.missing.includes('deliverables'))
  assert.ok(quotesExact(r, body))
})

test('multiple deliverable kinds in one sentence are all evidenced', () => {
  const r = analyze('We would like 2 Reels, 3 TikToks and a YouTube integration for $5,000.')
  assert.ok(has(r, /reels/i) && has(r, /tiktoks/i) && has(r, /integration/i), JSON.stringify(ev(r, 'Deliverables')))
})
test('bullet list deliverables', () => {
  const body = 'Package for $2,400:\n- 2x Reels\n- 1 TikTok\n* 3 story frames\nPosting in May.'
  const r = analyze(body)
  assert.ok(has(r, /reels/i) && has(r, /tiktok/i) && has(r, /story/i), JSON.stringify(ev(r, 'Deliverables')))
  assert.ok(quotesExact(r, body))
})
test('written quantity', () => {
  const r = analyze('We will pay $800 for five Reels.')
  assert.ok(has(r, /five reels/i))
})
test('no deliverable words means deliverables missing', () => {
  assert.ok(analyze('We have $1,000 for you, details soon.').missing.includes('deliverables'))
})

const MONEY = [
  ['$2.5k', 'We offer $2.5k for one Reel.', 2500],
  ['$3 000', 'We offer $3 000 for one Reel.', 3000],
  ['$1.2M', 'We offer $1.2M for one video.', 1200000],
  ['3,000 dollars', 'We offer 3,000 dollars for one Reel.', 3000],
  ['plain', 'Our budget is $4,250 for one Reel.', 4250],
  ['euro', 'We offer €1,800 for one video.', 1800],
]
for (const [name, body, want] of MONEY) test(`money parsed: ${name}`, () => {
  const r = analyze(body)
  assert.equal(parseAmt(amountOf(r)), want, `quote=${amountOf(r)}`)
  assert.ok(quotesExact(r, body))
})
test('written amount is not truncated or mis-read', () => {
  const r = analyze('We will pay two thousand dollars for one Reel.')
  const q = amountOf(r)
  assert.ok(q === null || /two thousand/i.test(q), `got ${q}`)
})
test('ambiguous amounts are null or whole, never truncated', () => {
  const r = analyze('We can pay $3 000 or maybe $4 000 depending on reach, for one Reel.')
  const q = amountOf(r)
  assert.ok(q === null || [3000, 4000].includes(parseAmt(q)), `got ${q}`)
  assert.notEqual(q, '$3')
})
test('no currency conversion', () => {
  const r = analyze('We offer £2,000 for one Reel.')
  assert.equal(parseAmt(amountOf(r)), 2000)
  assert.match(amountOf(r), /£/)
})
test('base plus reimbursement keeps the base amount', () => {
  const r = analyze('We pay $1,400 for one video and will reimburse up to $150 of your travel.')
  assert.equal(parseAmt(amountOf(r)), 1400)
  assert.ok(!types(r).includes('payment-request'))
})
test('bonus is excluded from the amount', () => {
  const r = analyze('We pay $1,000 for one Reel plus a $400 bonus if it reaches 50k views.')
  assert.equal(parseAmt(amountOf(r)), 1000)
})
test('bonus listed first still not the base', () => {
  const r = analyze('A performance bonus of $300 applies on top of the $1,200 fee for one TikTok.')
  assert.equal(parseAmt(amountOf(r)), 1200)
})
test('CPM plus cap is not conflicting', () => {
  const r = analyze('We pay a $15 CPM for one video, capped at $3,000.')
  assert.ok(!types(r).includes('conflicting-amounts'), JSON.stringify(types(r)))
  assert.notEqual(r.category, 'review-terms')
})
test('negotiated change does not ask which amount applies', () => {
  const r = analyze('Thanks for your counter. We originally said $1,200 but have agreed to raise it to $1,600 for the one Reel.')
  assert.ok(!types(r).includes('conflicting-amounts'), JSON.stringify(types(r)))
  assert.doesNotMatch(r.draft, /which amount/i)
  assert.equal(parseAmt(amountOf(r)), 1600)
})
test('genuinely conflicting amounts are flagged and the draft asks', () => {
  const r = analyze('The fee is $800 for one Reel. The fee is $1,200 for one Reel. Deadline May 6.')
  assert.ok(types(r).includes('conflicting-amounts'))
  assert.match(r.draft, /which amount/i)
})
test('views counts are not money', () => {
  const r = analyze('We pay $900 for one Reel and your last post got 50k views.')
  assert.equal(parseAmt(amountOf(r)), 900)
})
