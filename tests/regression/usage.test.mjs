// Rights and usage: paid usage vocabulary, exclusivity, perpetual, organic-only, negation, drafts.
import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, types, quotesExact } from './helpers.mjs'

const PAID = {
  paidAds: 'We offer $1,500 for one Reel and may run it in paid ads for 30 days.',
  paidSocial: 'Fee $2,000 for one TikTok; the brand will use it as paid social on its own channels for 2 months.',
  advertisingUsage: 'We pay $1,200 for a video. Advertising usage is included for 60 days.',
  runAsAds: 'Offer: $1,000, one Reel. We would like to run the Reel as ads for six weeks.',
  boosted: 'Offer is $900 for one post, and we will boost the post with ad spend for two weeks.',
  whitelisting: 'We will pay $1,800 for a Reel plus whitelisting through your handle for a month.',
  allowlisting: 'We will pay $1,800 for a Reel and need allowlisting of your handle for a month.',
  partnership: 'Budget $2,100 for one Reel; we also run it as a partnership ad on Instagram for 45 days.',
  spark: 'Offer $1,700 for a TikTok. We would like to run it as a Spark Ad for 30 days.',
}
for (const [name, body] of Object.entries(PAID)) {
  test(`paid usage recognised: ${name}`, () => {
    const r = analyze(body)
    assert.ok(types(r).includes('paid-usage'), JSON.stringify(types(r)))
    assert.equal(r.category, 'review-terms')
    assert.ok(quotesExact(r, body))
  })
}

test('perpetual rights still flagged', () => {
  const r = analyze('We pay $2,000 for one video, with perpetual rights in all media.')
  assert.ok(types(r).includes('perpetual-rights'))
  assert.equal(r.category, 'review-terms')
})
test('category exclusivity still flagged', () => {
  const r = analyze('We pay $2,000 for one video. Category exclusivity applies for 90 days.')
  assert.ok(types(r).includes('exclusivity'))
  assert.equal(r.category, 'review-terms')
})
test('perpetual and exclusivity and paid usage together', () => {
  const body = 'Fee $4,000 for one video. Exclusivity for a year, perpetual rights, and the brand may use it in paid ads.'
  const r = analyze(body)
  for (const t of ['exclusivity', 'perpetual-rights', 'paid-usage']) assert.ok(types(r).includes(t), t)
  assert.equal(r.category, 'review-terms')
  assert.ok(quotesExact(r, body))
})

test('organic-only is a stated usage term, not missing and not a risk', () => {
  const r = analyze('Offer is $1,300 for one Reel by May 4. Usage is organic only for 30 days.')
  assert.ok(!r.missing.includes('usage rights'), JSON.stringify(r.missing))
  assert.ok(!types(r).some(t => ['paid-usage', 'perpetual-rights', 'exclusivity'].includes(t)))
  assert.equal(r.category, 'opportunity')
})
test('organic only wording variants', () => {
  for (const t of ['Organic use only, 60 days.', 'Organic posting only for 3 months.', 'Content stays organic only, 30 days.']) {
    const r = analyze(`We will pay $1,000 for one TikTok by June 2. ${t}`)
    assert.ok(!r.missing.includes('usage rights'), t)
    assert.ok(!types(r).includes('paid-usage'), t)
  }
})

test('negations are respected', () => {
  for (const t of ['This is non-exclusive.', 'No exclusivity is required.', 'We do not require perpetual rights.', 'There is no paid usage or whitelisting.', 'No ads usage.']) {
    const r = analyze(`We pay $1,500 for one Reel by April 9. ${t}`)
    assert.ok(!types(r).some(x => ['exclusivity', 'perpetual-rights', 'paid-usage'].includes(x)), `${t} -> ${types(r)}`)
    assert.notEqual(r.category, 'review-terms', t)
  }
})

test('draft never asks for a duration the email states', () => {
  const body = 'We pay $2,000 for one Reel. We would run it in paid ads for 45 days.'
  const r = analyze(body)
  assert.ok(r.draft.length > 0)
  assert.doesNotMatch(r.draft, /how long/i)
})
test('draft asks for duration when the email omits it', () => {
  const r = analyze('We pay $2,000 for one Reel and want to run it in paid ads.')
  assert.match(r.draft, /how long/i)
})
test('draft does not invent rights terms or amounts', () => {
  const body = 'We pay $2,000 for one Reel with paid ads usage for 45 days.'
  const r = analyze(body)
  for (const m of r.draft.matchAll(/\$\d[\d,]*/g)) assert.ok(body.includes(m[0]), m[0])
  assert.doesNotMatch(r.draft, /perpetual|worldwide|exclusiv/i)
})

test('missing deadline alone does not make a complete offer incomplete', () => {
  const r = analyze('We will pay $1,100 for two Reels. Organic only for 30 days. Whenever works for you.')
  assert.equal(r.category, 'opportunity')
  assert.ok(r.missing.includes('deadline'))
  assert.ok(!r.missing.includes('budget') && !r.missing.includes('deliverables'))
})
test('missing budget or deliverables still incomplete', () => {
  assert.equal(analyze('Could you make 2 Reels for us? Deadline is May 5.').category, 'incomplete')
  assert.equal(analyze('We can pay $900. Deadline is May 5.').category, 'incomplete')
})
