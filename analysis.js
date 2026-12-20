export function analyze(body) {
  const quote = re => body.match(re)?.[0] ?? null
  const fee = quote(/\$\s?\d[\d,]*(?:\.\d+)?(?:[kK]\b)?/)
  const risk = quote(/gift cards?|processing fee|password|verification code|wire transfer|pay upfront/i)
  const rights = quote(/perpetual|in perpetuity|exclusive|exclusivity|paid usage/i)
  const work = quote(/(?:\d+|one|two|three)\s+(?:instagram |youtube |sponsored )?(?:reels?|shorts?|tiktoks?|videos?|posts?|stories)\b/i)
  const deadline = quote(/(?:by|before|due)\s+(?:[A-Z][a-z]+\s+\d{1,2}\b|\d{1,2}\/\d{1,2}\b)/i)
  const promo = quote(/unsubscribe|shop now|coupon code/i)
  const status = risk ? 'Verify sender' : promo && !work ? 'Promotion' :
    rights ? 'Review terms' : work || fee ? 'Opportunity' : 'Needs context'
  const missing = [!fee && 'the available budget', !work && 'the deliverables',
    !deadline && 'the target posting date'].filter(Boolean)
  const draft = risk || status==='Promotion' ? '' :
    ['Thanks for reaching out!'+(work ? ' We’d be happy to discuss '+work+'.' : ''),
     missing.length ? 'Could you confirm '+missing.join(', ')+'?' : 'Could you share the creative brief?',
     rights ? 'Before agreeing, could we price licensing and exclusivity separately and confirm their duration?' :
     'What usage rights would you need?'].join(' ')
  return {status,fields:{'Amount mentioned':fee,Deliverables:work,Timing:deadline,'Rights or restrictions':rights,'Verification flag':risk},draft}
}
