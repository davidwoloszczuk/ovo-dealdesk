# DealDesk internal scoring format (v1)

The answer and export format is the Product Owner's provisional `eval/schema.json` (see `eval/README.md`). This file describes the internal scoring pipeline. `eval/adapter/` converts between the two.

These are internal quality measurements on synthetic data. They are **not** official competition scores, and no Arena schema is assumed. Plain Node ESM, no dependencies. Paid model calls happen only with `allowPaid: true` (CLI flag `--allow-paid`) and always go through the server's budget ledger.

## Layout and ownership
| Path | Owner | Board task |
|---|---|---|
| `eval/internal-schema.json`, `eval/INTERNAL.md`, `eval/fixtures/` | lead | integration |
| `eval/data-tools/` | data | eval-data |
| `eval/runner/`, `eval/metrics/` | logic | eval-engine |
| `tests/evaluation/` | frontend (QA) | eval-qa |

A dataset is a folder containing `emails.jsonl` (EmailRecord), `labels.jsonl` (LabelRecord) and `splits.json` (Splits); the types are in `internal-schema.json`. `eval/fixtures/tiny/` is the shared 12-record fixture: build and test against it. Generated datasets go in `eval/datasets/` and results in `eval/results/`, both git-ignored.

## Leakage rules (tested by QA)
1. The runner reads only `emails.jsonl` and `splits.json`. It never opens `labels.jsonl`.
2. Only `body` is passed to `analyze` or `analyzeWithModel`. No id, subject, family or label goes into a prompt.
3. Labels are joined to predictions by `id` only inside `eval/metrics/score.mjs`.
4. Splits are made by `family`, and near-duplicate clusters are kept in one split.

## Module interfaces (v1, binding)
### `eval/data-tools/` (data)
- `ingest.mjs`
  - `readJsonl(path) → {records, errors:[{line, message}]}`. Never throws on bad lines.
  - `importAdaption(path, {format:'jsonl'|'json'|'csv', mapping}) → {emails, labels, errors}`. `mapping` maps our field names to source columns, e.g. `{id:'row_id', body:'email_text', category:'label', ...}`. Rows that fail validation go to `errors` and are not imported.
  - `writeDataset(dir, {emails, labels, splits?})`
- `validate.mjs`
  - `validateEmail(o)` and `validateLabel(o)` return `{ok, errors:[string]}`.
  - `validateDataset(dir) → {ok, errors, counts:{emails, labels, dev, val, test}}`. It checks the schema, unique ids, 1:1 email↔label ids, each id in exactly one split, and no label fields inside emails.
- `dedupe.mjs`
  - `normalize(text)` lowercases, collapses whitespace and replaces digits with `0`.
  - `findDuplicates(emails, {threshold:0.8}) → [{a, b, similarity, kind:'exact'|'near'}]`, using 5-gram character shingles and Jaccard similarity.
- `split.mjs`: `splitDataset(emails, {sizes:{dev,val,test}, seed}) → Splits`. It is deterministic for a given seed, groups by `family` (or by id when there is none), keeps near-duplicate clusters together, and errors if the sizes don't fit.
- `cli.mjs`: `import <file> <outDir> --format jsonl --mapping map.json` | `validate <dir>` | `dedupe <dir>` | `split <dir> --seed 1 --dev 150 --val 50 --test 100`

### `eval/runner/` (logic)
- `run.mjs`: `runEvaluation({datasetDir, split, mode, allowPaid=false, analyzeModel, limit}) → {predictions:[Prediction], meta:{mode, split, records, prompt_version, model, cost_usd, started_at, finished_at}}`
  - `deterministic`: `analyze(body)` only. Free.
  - `model`: `analyzeModel(body)` for every record. The default is `analyzeWithModel` from `server.mjs`. It throws unless `allowPaid` is true or an `analyzeModel` stub is injected.
  - `hybrid`: rules first, and the model only when the rules' category is `incomplete` or `unclear`. Same paid guard.
  - A record that fails gives a Prediction with `error` set, `category: null` and `source: 'none'`. The run continues.
  - `cost_usd` per record comes from the server's ledger delta when the model ran, and is 0 for rules.
- `cli.mjs`: `--dataset <dir> --split dev|val|test --mode deterministic|model|hybrid [--allow-paid] [--limit N] --out <file.json>`

### `eval/metrics/` (logic)
- `normalize.mjs`
  - `parseAmount(quote) → number|null` handles `$3,000`, `$3k`, `USD 900` and `2,500 USD`.
  - `parseDeliverables(quotes) → [{count, type}]`.
- `score.mjs`: `score(predictions, labels) → {n, accuracy, per_category:{[cat]:{precision, recall, f1, support}}, macro_f1, scam_recall, compensation_accuracy, deliverable_accuracy, evidence_validity, unsupported_commitment_rate, error_rate, latency_ms:{mean, p95}, cost_usd:{total, mean}, confusion}`
  - A missing or errored prediction counts as wrong.
  - Compensation matches when the values are equal within 0.5%, or both are null.
  - Deliverables match when the multisets of `{count, type}` are equal.
- `compare.mjs`: `compareModes(reports) → rows` gives one row per mode with the metric deltas from `deterministic`.
- `bootstrap(predictions, labels, metric, {iterations:1000, seed}) → {low, high}` for a 95% confidence interval.

## Usage (free, rules only)
```
node eval/runner/cli.mjs --dataset eval/fixtures/tiny --split dev --mode deterministic --out eval/results/dev.json
node eval/metrics/cli.mjs eval/fixtures/tiny eval/results/dev.json --bootstrap
```
The metrics CLI scores only labels in the run's split (`meta.split`). Prepare a dataset with `node eval/data-tools/cli.mjs import|validate|dedupe|split`. The Adaption generation request and column mapping are ready in `eval/data-tools/adaption-spec.json` and `adaption-mapping.json`. Nothing has been generated yet; that waits for Product Owner approval of the estimate.

## Reading results
- A ratio with nothing to divide by is `null` ("not applicable"), never 0. For example, `scam_recall` is null on a split with no scams.
- In model and hybrid runs, `meta.model_fallbacks` and `meta.fallback_ids` list records where the model wasn't used (budget, ledger, outage), so those records were scored on the rules answer.
- Known limits:
  - A `--limit` run still scores the whole split, so records that weren't run count as wrong. Never report limited runs.
  - Injected stubs have no runner timeout; the real model path uses the server's 30-second timeout.
  - The 12-record fixture is for wiring checks only. Its scores say nothing about quality.

## Protocol
Tune on `dev`, choose on `val`, and run `test` once per frozen `PROMPT_VERSION`. Labels come from the generation spec, not from our model.

## Adapter to the export format (lead)
`eval/schema.json` and `eval/README.md` are the Product Owner's provisional export format: upstream files `eval/data/{split}.jsonl` and `eval/labels/{split}.jsonl`, with verbatim label quotes. `eval/adapter/` connects that format to the internal scoring format:
```
node eval/adapter/cli.mjs convert eval/data eval/labels eval/datasets/v1         # upstream -> internal (quotes checked against body, then parsed)
node eval/runner/cli.mjs --dataset eval/datasets/v1 --split test --mode deterministic --include-results --out eval/results/test.json
node eval/adapter/cli.mjs export eval/datasets/v1 eval/results/test.json arena/answers.json
```
`export` writes nothing if any check fails: wrong split, a missing, duplicate or extra id, a quote that doesn't match `body.slice(index, index + quote.length)`, a field value not in the body, or a schema violation (including a draft on a suspicious or promotion email). `eval/fixtures/tiny-upstream/` is the 12-record fixture in upstream form. The answers file is a participant-defined provisional format, not an official Arena submission.
