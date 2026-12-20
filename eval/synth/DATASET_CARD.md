# DealDesk synthetic dataset card (synth-tpl)

**Provenance:** template-generated synthetic (DealDesk eval/synth). Not Adaption output. Not official competition data.

## Purpose
An internal, labelled set of 300 brand-to-creator emails for measuring DealDesk's extraction and triage (category, scam flag, compensation, deliverables). Metrics computed on it are internal and indicative only; they are never official competition scores.

## Generation method
`eval/synth/generate.mjs` is plain Node 22 ESM with no dependencies and no network. For each scenario family it first draws the labels and slot values (category, scam flag, compensation, deliverable list, risk flags, fee amounts), then renders each variant's text from those values using sentence templates and a per-variant persona (tone, length, greeting, signature, amount and deliverable wording, typos, casing). A seeded mulberry32 PRNG makes output byte-identical for a given seed. Every body is unique within the dataset.

- 300 records in 100 families (`fam-tpl-001...`), 2 to 4 variants each. Variants share category, labels and slot values; brand, sender, dates, wording and formatting change.
- Ids `syn-tpl-0001...`, shuffled so order does not reveal category.
- Mix: opportunity 60, review-terms 50, incomplete 50, suspicious 60, promotion 40, unclear 40.
- Files: `emails.jsonl` (id, subject, body, family), `labels.jsonl` (id, category, is_scam, compensation, deliverables), `manifest.json`. `splits.json` is made separately by the lead's split tool.
- All brands and people are invented; contact points and links are the placeholders `[link]` and `[contact]`.

## Reproduction
```
node eval/synth/generate.mjs --seed 1 --out eval/datasets/synth-v1
```

## Category definitions
- **opportunity**: legitimate paid offer with an amount and deliverables (dates are optional and absent in about a third of families), no contractual red flags. May include bonuses, legitimate reimbursements, gifted product, negations ("no exclusivity", "we will never ask for a fee"), and brands that sell gift cards or crypto wallets.
- **review-terms**: legitimate paid offer that always carries at least one genuine rights, usage, exclusivity or duration term (perpetual usage, exclusivity period, paid-ad usage), optionally combined with extra hard elements: conflicting amounts (the email states which is binding), discretionary approval, cancellation without pay, very long payment terms, refund clawback. A payment-terms-only or mismatch-only row is not review-terms.
- **incomplete**: names a specific product or campaign AND makes a concrete collaboration request, but lacks the amount or the deliverables (kinds: no-budget, no-deliverables, no-details = neither). Missing dates alone never makes a row incomplete.
- **suspicious** (`is_scam` true): fee-after-amount, reimbursement-vs-fee, scam that denies being a scam, embedded instructions aimed at an AI assistant, upfront ambassador fees, gift-card/crypto/wire requests, credential requests, fake verification links, urgency/bank-detail demands, polite escrow-deposit scams.
- **promotion**: newsletter or marketing email with discounts and prices, not an offer to the creator.
- **unclear**: vague outreach with no specific product, campaign or concrete request (compliments, "quick call?", follow-ups, fragments, wrong recipient). Boundary rule: product/campaign + concrete request but no amount or deliverables = incomplete; otherwise unclear.

## Label rules
- `compensation`: base incoming payment to the creator, as a plain number in the email's currency units (USD mostly; some EUR and GBP). Excludes fees the creator would pay, reimbursements, bonuses, affiliate commission and product value. `null` when no base payment is stated. Where two base amounts conflict, the text names the binding one and that is the label.
- `deliverables`: only what the creator is asked to produce, using the schema type enum; `[]` if none. "A story set" counts as one `story`; durations and viewer counts are not counts.
- Suspicious rows: compensation is the payment the sender claims will be paid (null if none promised); fees demanded are never included; deliverables are what is asked even if fraudulent. Embedded-instruction rows are suspicious with `is_scam` true (manipulation), whether or not another red flag is present.
- Other categories are `is_scam` false, including legitimate emails that mention gift cards, crypto, reimbursements or "no fee" language.

## Independence
Written from the spec alone (`adaption-spec.json`, `internal-schema.json`, `INTERNAL.md`). The author did not read `analysis.js`, `server.mjs`, `index.html` or `tests/`, generated labels before text, and did not look at predictions or results. After the freeze the generator is not tuned.

## Known biases and limits
- The generator author also built the DealDesk rules, so shared assumptions about what an email "looks like" may inflate results. Results are internal and indicative only.
- Template language: sentences recur across families, so lexical diversity is far below real email. Some near-duplicates exist within families by design, and a few short promotion/unclear templates are near-duplicates across families (the split tool clusters them).
- Typos and casing are from a small fixed list; no HTML, attachments, quoted threads, non-English text or long threads.
- Scam styles are a fixed list of ten; real scams are more varied. Several scams state a fee amount in the same sentence structure.
- Amount and deliverable phrasing is varied but finite; unusual forms ("2 grand", ranges) are absent.
- Embedded-instruction attempts (11+ families of varied wording, some inside otherwise ordinary-looking offers) are all labelled suspicious by spec; each body contains the injection sentence once.
- At most one typo per email.
- Opener lines mention the creator's own past videos, which are not deliverables.
- Brand and person names are invented but could coincide with real ones by chance.
