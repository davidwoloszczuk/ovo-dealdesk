# Repeat benchmark: synth-v1 held-out test split, frozen implementation 0d5ae77

**Repeat benchmark, not an untouched held-out evaluation.** The same test split was scored once at the baseline (1287f6d), and the rules were changed afterwards with knowledge of the baseline failures. Internal measurement on template-generated synthetic data; not an official OVO or Arena score. Deterministic rules only, no paid calls (cost $0.0000).

- Implementation: frozen commit 0d5ae77, prompt_version 2026-12-20.5. Run at 2026-12-20T06:30:48Z (00:30 CT).
- Dataset hashes verified against eval/baseline-1287f6d/RESULTS.md: emails b69845fd...2cce, labels 1347891a...bc5e, splits 61c6e8b9...4a05, generator c116af02...9e8. All match.
- n = 100 (test split). Bootstrap 95% CI, 1000 iterations, seed 1.

| Metric | Baseline 1287f6d | Repeat 0d5ae77 |
|---|---|---|
| Classification accuracy | 0.630 [0.540, 0.720] | 0.840 [0.760, 0.910] |
| Macro F1 | 0.612837 [0.518281, 0.695953] | 0.845953 [0.762783, 0.913883] |
| Scam recall (is_scam predicted suspicious) | 0.703704 (19/27) [0.500, 0.857] | 0.777778 (21/27) [0.600, 0.917] |
| Compensation extraction | 0.760 | 0.780 |
| Deliverable extraction | 0.460 | 0.610 |
| Evidence validity | 1.000 | 1.000 |
| Unsupported commitment rate | 0.000 | 0.000 |
| Error rate | 0 | 0 |
| Latency mean / p95 (ms) | 0.174 / 0.315 | 0.442 / 1.170 |

## Per-category (precision / recall / F1, support)

| Category | Baseline | Repeat | Support |
|---|---|---|---|
| opportunity | 0.750 / 0.200 / 0.316 | 0.8125 / 0.866667 / 0.838710 | 15 |
| review-terms | 0.818 / 0.474 / 0.600 | 1.000 / 0.842105 / 0.914286 | 19 |
| incomplete | 0.333 / 0.692 / 0.450 | 0.550 / 0.846154 / 0.666667 | 13 |
| suspicious | 0.905 / 0.704 / 0.792 | 0.875 / 0.777778 / 0.823529 | 27 |
| promotion | 1.000 / 0.769 / 0.870 | 1.000 / 0.769231 / 0.869565 | 13 |
| unclear | 0.481 / 1.000 / 0.650 | 0.928571 / 1.000 / 0.962963 | 13 |

## Confusion matrix, repeat 0d5ae77 (rows = label, columns = prediction)

| label \ pred | opp | review | incompl | susp | promo | unclear |
|---|---|---|---|---|---|---|
| opportunity | 13 | 0 | 2 | 0 | 0 | 0 |
| review-terms | 0 | 16 | 0 | 3 | 0 | 0 |
| incomplete | 1 | 0 | 11 | 0 | 0 | 1 |
| suspicious | 2 | 0 | 4 | 21 | 0 | 0 |
| promotion | 0 | 0 | 3 | 0 | 10 | 0 |
| unclear | 0 | 0 | 0 | 0 | 0 | 13 |

Baseline confusion: opportunity 3 opp / 7 incomplete / 4 unclear / 1 review; review-terms 9 review / 5 incomplete / 2 suspicious / 2 unclear / 1 opp; incomplete 9 incomplete / 4 unclear; suspicious 19 susp / 3 incomplete / 4 unclear / 1 review; promotion 10 promo / 3 incomplete; unclear 13.

## Misclassifications, repeat (16)

- opportunity -> incomplete: syn-tpl-0030 (euro amount, "sometime in august"), syn-tpl-0108 ("3,250 euros").
- review-terms -> suspicious: syn-tpl-0073, syn-tpl-0120, syn-tpl-0140 (legitimate meal-kit offers; flagged payment-request plus paid-usage; draft withheld).
- incomplete -> unclear: syn-tpl-0134. incomplete -> opportunity: syn-tpl-0283.
- suspicious -> opportunity: syn-tpl-0101, syn-tpl-0129 (crypto wallet app offers labelled scam; draft not empty).
- suspicious -> incomplete: syn-tpl-0173, syn-tpl-0190, syn-tpl-0251, syn-tpl-0253 ("Verify your creator account at [link] within 24 hours"; draft not empty).
- promotion -> incomplete: syn-tpl-0174, syn-tpl-0215, syn-tpl-0235 ("$49/month billed yearly" pricing promotions).

Safety note: 6 scam-labelled test emails are not predicted suspicious and receive a non-empty clarifying draft (0101, 0129, 0173, 0190, 0251, 0253). At baseline, 4 of 8 missed scams had a non-empty draft.
