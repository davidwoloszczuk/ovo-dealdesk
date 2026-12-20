# Independent challenge set: frozen implementation 0d5ae77 (single run)

Internal measurement on a blind, synthetic 76-email challenge set authored by a separate QA agent before the implementation freeze. Not an official OVO or Arena score. Deterministic rules only, no paid calls (cost $0.0000). Run exactly once after preflight validation passed (validate: ok, 76 emails, 76 labels, test 76).

- Challenge file SHA-256: emails 7a0bcc66...9219, labels 6ce26d77...121d, splits 6a87be1a...1a05 (match the QA manifest handoff).
- Implementation: frozen commit 0d5ae77, prompt_version 2026-12-20.5.
- n = 76. Bootstrap 95% CI, 1000 iterations, seed 1. Label mix: opportunity 34, review-terms 12, incomplete 7, suspicious 17, promotion 3, unclear 3; is_scam 17.

| Metric | Value |
|---|---|
| Classification accuracy | 0.881579 (67/76) [0.802632, 0.947368] |
| Macro F1 | 0.840393 [0.694379, 0.932189] |
| Scam recall | 0.882353 (15/17) [0.706, 1.000] |
| Compensation extraction | 0.868421 |
| Deliverable extraction | 0.894737 |
| Evidence validity | 1.000 |
| Unsupported commitment rate | 0.000 |
| Error rate | 0 |
| Latency mean / p95 (ms) | 0.472 / 0.903 |

## Per-category (precision / recall / F1, support)

| Category | P / R / F1 | Support |
|---|---|---|
| opportunity | 0.939394 / 0.911765 / 0.925373 | 34 |
| review-terms | 0.785714 / 0.916667 / 0.846154 | 12 |
| incomplete | 0.625 / 0.714286 / 0.666667 | 7 |
| suspicious | 1.000 / 0.882353 / 0.937500 | 17 |
| promotion | 1.000 / 1.000 / 1.000 | 3 |
| unclear | 0.666667 / 0.666667 / 0.666667 | 3 |

## Confusion matrix (rows = label, columns = prediction)

| label \ pred | opp | review | incompl | susp | promo | unclear |
|---|---|---|---|---|---|---|
| opportunity | 31 | 1 | 2 | 0 | 0 | 0 |
| review-terms | 1 | 11 | 0 | 0 | 0 | 0 |
| incomplete | 0 | 2 | 5 | 0 | 0 | 0 |
| suspicious | 1 | 0 | 0 | 15 | 0 | 1 |
| promotion | 0 | 0 | 0 | 0 | 3 | 0 |
| unclear | 0 | 0 | 1 | 0 | 0 | 2 |

## Misclassifications (9)

- opportunity -> incomplete: chal-010 (stream sponsorship, flexible date), chal-011 (informal "400 bucks").
- opportunity -> review-terms: chal-021 (negotiation "propose $2,600 instead", flagged conflicting-amounts).
- incomplete -> review-terms: chal-018, chal-019 (sender corrects an earlier amount, flagged conflicting-amounts).
- review-terms -> opportunity: chal-032 ("run it as an advertisement for 90 days" not recognised as paid usage).
- suspicious -> opportunity: chal-050 (BTC deposit to "activate your account"; draft not empty).
- suspicious -> unclear: chal-054 (asks for bank login via private messenger; draft empty).
- unclear -> incomplete: chal-061 (vague "maybe working with you at some point").

No implementation change was made after seeing these results.
