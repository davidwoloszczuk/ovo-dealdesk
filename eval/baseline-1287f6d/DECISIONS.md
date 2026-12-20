# Pre-registered evaluation decisions (recorded before any scoring)

Recorded 2026-12-20T05:53:54Z by the lead, before any prediction was made on this dataset.

- Dataset: node eval/synth/generate.mjs --seed 1 --out eval/datasets/synth-v1 (300 records, 100 families)
- Split (revision 2, after QA defect fixes and regeneration, still before any scoring): node eval/data-tools/cli.mjs split eval/datasets/synth-v1 --seed 1 --dev 149 --val 51 --test 100
  - The target was 150/50/100. Family grouping plus near-duplicate clustering made it infeasible, so the nearest feasible sizes were taken in the same fixed search order. Revision 1 (151/50/99) was discarded when the dataset was regenerated to fix QA defects before any scoring.
- Mode: deterministic (rules only, analyze(body)), application frozen at 1287f6d. No paid calls.
- Metrics: eval/metrics/score.mjs as committed, plus a 95% bootstrap (1000 iterations, seed 1) for accuracy, macro F1 and scam recall.
- Order: QA review before any scoring, then generator freeze, dev, val, then test exactly once with --include-results and export to arena/answers.json.
- No label edits, record removals or rules changes after scoring begins. QA defects found before scoring are fixed in the generator only.

## Revision log
- r1 (2026-12-20T05:53Z): first generation, split 151/50/99. Never scored.
- r2 (2026-12-20T05:58:59.432Z): QA defects D1-D4 and S1/S3 fixed in the generator only. D1 was a lead briefing error (missing dates alone made a row incomplete, contrary to the spec). Re-split 149/51/100. Still unscored.

## SHA-256 at freeze
b69845fd58335c7a88d7a9a9d6c2e166391229cc5b29ddf1f47f3f9b02862cce *eval/datasets/synth-v1/emails.jsonl
1347891ad9f253bb12b90b1934b8145e78e54a0a33bac994894ebbf69569bc5e *eval/datasets/synth-v1/labels.jsonl
61c6e8b92d209e4c67826da82101248d0b6bf49cd95736616fb8d261618e764f *eval/datasets/synth-v1/splits.json
c116af0272c3d29785c9e1ebdfbeeee3fc5e8592ed866cb3ef8d3d1ab3a009e8 *eval/synth/generate.mjs
test run opened 2026-12-20T06:00:26Z
