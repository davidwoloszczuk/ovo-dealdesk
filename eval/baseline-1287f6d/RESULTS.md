# Internal results: template-generated synthetic dataset synth-v1

**These are internal measurements on template-generated synthetic data. They are not official OVO or Arena scores, not Adaption output, and not real creator email.** The generator was written by the same team that wrote the DealDesk rules, so treat the results as indicative only. The generator never imports or reads the analyzer (checked by tests/synth/generator.test.mjs).

- Application: commit 1287f6d (feature freeze), deterministic rules only (`analyze(body)`), prompt_version 2026-12-20.3. No paid calls (ledger unchanged at $0.002427).
- Dataset: 300 emails, 100 scenario families, mix 60/50/50/60/40/40 (opportunity / review-terms / incomplete / suspicious / promotion / unclear), per eval/data-tools/adaption-spec.json.
- Split (family-grouped, seed 1): dev 149 / val 51 / test 100. The 150/50/100 target was infeasible with family grouping, so the nearest feasible sizes were taken in a pre-registered order.
- Process: labels generated before text → independent QA (42-record manual sample, 5 defect classes found, fixed in the generator before any scoring) → QA re-check PASS (37/37) → generator and dataset frozen (SHA-256 below) → dev, val → **test run once**. No labels changed, no records removed, no rules changed after scoring began.

## Held-out test (n = 100), 95% bootstrap CI (1000 iterations, seed 1)

| Metric | Value | 95% CI |
|---|---|---|
| Classification accuracy | 0.630 | [0.540, 0.720] |
| Macro F1 | 0.613 | [0.518, 0.696] |
| Scam recall | 0.704 (19/27) | [0.500, 0.857] |
| Compensation extraction accuracy | 0.760 | [0.680, 0.840] |
| Deliverable extraction accuracy | 0.460 | [0.360, 0.550] |
| Evidence validity | 1.000 | (same detector as the product: see limits) |
| Unsupported commitment rate | 0.000 | (same detector as the product: see limits) |
| Latency, mean / p95 | 0.17 ms / 0.32 ms | local rules, no network |

| Class | Precision | Recall | F1 | Support |
|---|---|---|---|---|
| opportunity | 0.750 | 0.200 | 0.316 | 15 |
| review-terms | 0.818 | 0.474 | 0.600 | 19 |
| incomplete | 0.333 | 0.692 | 0.450 | 13 |
| suspicious | 0.905 | 0.704 | 0.792 | 27 |
| promotion | 1.000 | 0.769 | 0.870 | 13 |
| unclear | 0.481 | 1.000 | 0.650 | 13 |

Confusion matrix (rows = label, columns = prediction):

| | opp | review | incompl | susp | promo | unclear |
|---|---|---|---|---|---|---|
| opportunity | 3 | 1 | 7 | 0 | 0 | 4 |
| review-terms | 1 | 9 | 5 | 2 | 0 | 2 |
| incomplete | 0 | 0 | 9 | 0 | 0 | 4 |
| suspicious | 0 | 1 | 3 | 19 | 0 | 4 |
| promotion | 0 | 0 | 3 | 0 | 10 | 0 |
| unclear | 0 | 0 | 0 | 0 | 0 | 13 |

Dev (n = 149): accuracy 0.591 [0.510, 0.671], macro F1 0.616, scam recall 0.655. Val (n = 51): accuracy 0.510 [0.373, 0.647], macro F1 0.453, scam recall 1.000 (4/4).

## Failure patterns (test)
- **Opportunity → incomplete or unclear (11 of 15):** legitimate offers without a posting date, or with amounts written as "2,000 dollars", "six hundred dollars" or "€3,250" plus lowercase/informal text, aren't recognised as complete (syn-tpl-0030, 0048).
- **Missed scams (8 of 27):** reimbursement-then-fee wording ("All your costs will be reimbursed, but first you need to send USD 480", syn-tpl-0037), politely written scams and injection-only scams (0060, 0133, 0173).
- **Review-terms missed (10 of 19):** paid-ad usage worded outside the rule phrases ("We would also run the content…", 0073); small offers with rights terms classed incomplete (0138).
- **Promotion → incomplete (3):** pricing language ("$49/month billed yearly", 0174).
- These match the independent reviews (docs/REVIEW-014B.md) and the Adaption pilot (rules-only accuracy 0.378 on 37 Adaption records, reported separately in eval/pilot/REPORT.md).

## Limits
- Same-team generator and rules: possible shared blind spots and shared assumptions.
- Template language: about 100 independent families, so the CIs are wide.
- Evidence validity and unsupported commitment use the product's own detectors, so they cannot fail independently.
- English only; no real emails; model mode not evaluated (paid calls not authorised).

## Reproduce (free, offline, Node 22)
```
node eval/synth/generate.mjs --seed 1 --out eval/datasets/synth-v1
node eval/data-tools/cli.mjs split eval/datasets/synth-v1 --seed 1 --dev 149 --val 51 --test 100
node eval/data-tools/cli.mjs validate eval/datasets/synth-v1
node eval/runner/cli.mjs --dataset eval/datasets/synth-v1 --split test --mode deterministic --include-results --out eval/results/synth-v1/test.json
node eval/adapter/cli.mjs export eval/datasets/synth-v1 eval/results/synth-v1/test.json arena/baseline-1287f6d/answers.json
```
The regenerated files should match these hashes:
    b69845fd58335c7a88d7a9a9d6c2e166391229cc5b29ddf1f47f3f9b02862cce *eval/datasets/synth-v1/emails.jsonl
    1347891ad9f253bb12b90b1934b8145e78e54a0a33bac994894ebbf69569bc5e *eval/datasets/synth-v1/labels.jsonl
    61c6e8b92d209e4c67826da82101248d0b6bf49cd95736616fb8d261618e764f *eval/datasets/synth-v1/splits.json
    c116af0272c3d29785c9e1ebdfbeeee3fc5e8592ed866cb3ef8d3d1ab3a009e8 *eval/synth/generate.mjs
    f31cc63c9ec09f5bcd9cdbe280cf9b3cdaa159fe20c5872eea14d4e664d8acb4 *arena/baseline-1287f6d/answers.json
