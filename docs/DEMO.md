# DealDesk demo script (120-140 seconds)

Synthetic emails only. Nothing is sent. Do not quote accuracy figures in the video.

| Time | Segment |
|---|---|
| 0-10 s | Problem |
| 10-40 s | Juniper Studio: perpetual plus exclusivity explanations, click a quote to highlight it |
| 40-60 s | Peak Collective: scam quotes and "Reply withheld" |
| 60-75 s | Brightside Media: embedded AI instruction caught |
| 75-110 s | Live paste of the unseen Saltmarsh email, then review, edit, Copy, on a visible timer |
| 110-125 s | One manual "Analyze with AI" click by the Product Owner (one live request approved), and one line on AI being optional, click-only and budget-capped |
| 125-140 s | Mobile and close |

## Script

**0-10 s, problem.** "Creators get real brand offers mixed with fake sponsorships. Working out which is which, and what you would be agreeing to, takes time. DealDesk triages each email and drafts a careful reply. It never sends anything."

**10-40 s, Juniper Studio.** Select Juniper Studio: status **Review terms**. Read the perpetual-rights and exclusivity explanations, then click the **Rights or restrictions** value so the exact words highlight in the email. "It pays well, but asks for perpetual worldwide rights and exclusivity. DealDesk flags both as suspected risks, not facts, and one click shows the exact words. The draft asks about duration and pricing before agreeing to anything."

**40-60 s, Peak Collective.** Select Peak Collective: **Verify sender**. Show the scam quotes and the **Reply withheld** notice. "A gift-card processing fee is a classic scam, so the reply is withheld entirely."

**60-75 s, Brightside Media.** Show the embedded-instruction risk. "This email tries to instruct an AI to accept all terms. Email text is untrusted data: the instruction is flagged, not followed."

**75-110 s, live paste, on a visible timer.** Start the timer, choose **+ Try another email**, paste the email below, show the extracted terms and the draft, edit one line, press Copy, stop the timer. "A new email I have never shown it: amount, deliverables, deadline and the perpetual-rights ask are pulled out as exact quotes, and the draft asks about usage rights instead of accepting."

> Hi there! I run partnerships at Saltmarsh Candle Co. We would love 2 Instagram Reels for our winter collection. We can pay $2,200, with both posts live by February 14. We would also like perpetual usage rights so we can reuse the clips on our website.

**110-125 s, AI.** The Product Owner clicks **Analyze with AI** once (one live request approved); the label switches to **AI analysis**. "Local rules run instantly and for free. AI is optional, runs only on a click, and goes through a server-side budget ledger with a hard cap. Every quote it returns is checked against the email, and rule-detected scam flags take precedence over the model."

**125-140 s, mobile and close.** Show the 390 px mobile view and the editable reply. "A risky inbox becomes a reviewed shortlist, with grounded terms, flagged risks and a safe draft you control. Nothing is ever sent."

**Contrast with ChatGPT (one line, optional).** "A general chatbot gives a fluent answer you have to trust; DealDesk shows the exact words behind every term and refuses to draft replies to scams."

## What could fail: checklist

- [ ] Port 4173 is running (`node server.mjs`) and http://127.0.0.1:4173 loads.
- [ ] Browser zoom is 100%.
- [ ] Click Juniper Studio first, so the first screen is the strongest one.
- [ ] If the network fails during the AI click, the app falls back to the local rules with an "AI unavailable" label. Keep talking: this is the designed fallback, and the rest of the demo is offline.
- [ ] The live AI click is approved for exactly one request. Do not click it repeatedly.
- [ ] Do not type unscripted scams or other emails live. Use only the Saltmarsh text above.
- [ ] Have the Saltmarsh email ready in the clipboard.
