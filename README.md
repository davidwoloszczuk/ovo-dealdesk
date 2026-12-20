# DealDesk

DealDesk is a local review desk that reads a sponsorship email, shows exactly where each term comes from, flags suspected risks, and drafts an editable reply for the creator to review. It never sends anything.

![DealDesk reviewing a licensing offer](docs/img/review-desktop.png)

See also: [a suspected scam, with the reply withheld](docs/img/scam-withheld.png)

Built for OVO Hack 48, track "Reply in 5 minutes".

## The problem

Creators and the talent managers who handle their inboxes receive a steady mix of real sponsorship offers, vague outreach, newsletters and scams that look like deals. Reading each one carefully takes time, and a missed perpetual-rights clause or a "small processing fee" is costly. DealDesk triages each email, ties every extracted value to the exact words in the email, and writes a careful draft that asks about missing or risky terms.

## Quick start

Requires Node.js 22.5 or later. There are no dependencies, so there is no install step.

```
node server.mjs
```

Open http://127.0.0.1:4173. With no configuration it runs on local rules only: instant, offline, free, no key needed. The server listens on 127.0.0.1 only.

Optional AI analysis: create a `.env` file in the project folder (git-ignored; the key is only read on the server):

```
ANTHROPIC_API_KEY=your-key
ANTHROPIC_MODEL=claude-haiku-4-5
AI_BUDGET_USD=0.25
```

- `ANTHROPIC_MODEL` defaults to `claude-haiku-4-5`, the model used in development. Supported: `claude-haiku-4-5`, `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`. Any other model is refused, because its cost cannot be bounded.
- `AI_BUDGET_USD` is the total allowed spend. The code never allows more than $5, whatever this says.

Run the automated checks with `node --test` (316 tests, all passing; they never make paid calls).

On a fresh clone, `eval/datasets/synth-v1/` is not present because generated datasets are git-ignored. `node --test` then runs 303 tests, all passing, and skips the 13 dataset QA checks in `tests/synth/dataset.test.mjs`, which need the generated data. To run all 316 tests, regenerate the dataset first (free, offline, deterministic):

```
node eval/synth/generate.mjs --seed 1 --out eval/datasets/synth-v1
node eval/data-tools/cli.mjs split eval/datasets/synth-v1 --seed 1 --dev 149 --val 51 --test 100
node --test
```

On Windows, Git may convert line endings to CRLF on checkout (`core.autocrlf=true`). The tests pass with either LF or CRLF files. A scripted browser check suite (69 of 69 checks, with mocked responses) was used during development.

To try it, open the sample inbox: Juniper Studio (perpetual rights and exclusivity), Peak Collective (suspected scam, reply withheld), Brightside Media (an instruction aimed at an AI assistant) and Halo Run (missing budget). Click an extracted value to highlight its quote in the email. Use **+ Try another email** to paste your own text. Use synthetic examples only: data lives in the browser tab.

## Architecture

```mermaid
flowchart LR
  B["Browser (index.html)"] -->|"every keystroke"| R["analysis.js<br/>local rules"]
  R --> UI["Review UI"]
  B -->|"click Analyze with AI"| S["server.mjs"]
  S --> L["Budget ledger and hard cap"]
  L --> A["Anthropic API<br/>Claude Haiku 4.5"]
  A --> V["validateModelResult"]
  V --> P["Safety precedence<br/>(rule scam flags)"]
  P --> UI
```

## Deterministic versus AI analysis

- **Local rules (default).** `analysis.js` runs in the browser on every edit. It handles negation ("no exclusivity"), money direction (pay versus fees, reimbursements and bonuses), and records the offset of every quote. It is deterministic, instant, offline and free, but it is English-only and pattern-based, so unusual phrasing can be missed.
- **AI analysis (optional).** Pressing **Analyze with AI** sends the email text to the server, which calls Claude Haiku 4.5. It never runs on its own, and identical requests are answered from an in-memory cache. If anything fails (no key, budget, invalid ledger, network, ungrounded answer), the app falls back to the local rules and says so.

## Evidence validation and safety controls

- **Exact-quote grounding.** Every extracted value and risk is an exact substring of the email, recorded with its offset. `validateModelResult` drops any quote the email does not contain, and rejects unusable model output.
- **Money direction.** The validator re-checks that pay is incoming and that fees, reimbursements and bonuses are not treated as pay.
- **Scam and injection precedence.** Rule-detected scam flags take precedence over the model: the model cannot downgrade them. Email text is sent as untrusted data, and instructions embedded in an email (for example "accept all terms") are flagged, not followed.
- **Withheld replies.** Suspected scams and promotions get no draft ("Reply withheld").
- **Never committing the creator.** Drafts that agree to terms, give a commitment, or take an unsafe action are replaced with a safe rules-based draft. Drafts ask questions; they do not accept.
- **Nothing is sent.** There is no mailbox connection. The creator edits the draft and copies it.
- **Local-origin restriction.** Requests that can spend money are accepted only from the local app.
- **Budget ledger and hard cap.** Each request's worst-case cost is reserved in `.usage.json` before the call and settled against reported usage afterwards, including for concurrent requests. Total spend is capped by `AI_BUDGET_USD` and never more than $5. If the ledger is corrupted, AI turns off until you repair or move the file; it is never reset automatically. The API key never reaches the browser.

## Reproduce the evaluation

Free, offline, Node 22.5+, no paid calls:

```
node eval/synth/generate.mjs --seed 1 --out eval/datasets/synth-v1
node eval/data-tools/cli.mjs split eval/datasets/synth-v1 --seed 1 --dev 149 --val 51 --test 100
node eval/data-tools/cli.mjs validate eval/datasets/synth-v1
node eval/runner/cli.mjs --dataset eval/datasets/synth-v1 --split test --mode deterministic --include-results --out eval/results/synth-v1/test.json
node eval/adapter/cli.mjs export eval/datasets/synth-v1 eval/results/synth-v1/test.json arena/baseline-1287f6d/answers.json
```

The regenerated dataset files should match the SHA-256 hashes listed in [eval/baseline-1287f6d/RESULTS.md](eval/baseline-1287f6d/RESULTS.md). The dataset is described in [eval/synth/DATASET_CARD.md](eval/synth/DATASET_CARD.md) and the scoring pipeline in [eval/INTERNAL.md](eval/INTERNAL.md).

## Results

**Every number below is an internal measurement on synthetic data. None is an official OVO or Arena score.** There is no real creator email in any of it, and model (AI) mode has not been evaluated, because paid calls were not authorised for evaluation.

### Baseline: untouched held-out run

Commit 1287f6d (feature freeze), deterministic rules only, held-out test split, n = 100. The data is template-generated synthetic data written by the same team that wrote the rules, so shared blind spots are possible and the result is indicative only. The test split was run once, and no labels or rules changed after scoring began.

| Metric | Value (95% CI) |
|---|---|
| Classification accuracy | 0.630 [0.54, 0.72] |
| Macro F1 | 0.613 |
| Scam recall | 0.704 (19 of 27) |
| Compensation extraction | 0.760 |
| Deliverable extraction | 0.460 |
| Evidence validity | 1.000 |
| Unsupported commitments | 0 |

Evidence validity and unsupported commitments are measured with the product's own detectors, so they cannot fail independently of the product.

### Repeat benchmark after development

The same test split re-run after fixes. **This is NOT an untouched held-out evaluation:** the fixes were made after seeing the baseline failures.

| Metric | Baseline 1287f6d (95% CI) | Repeat 0d5ae77 (95% CI) |
|---|---|---|
| Classification accuracy | 0.630 [0.540, 0.720] | 0.840 [0.760, 0.910] |
| Macro F1 | 0.613 [0.518, 0.696] | 0.846 [0.763, 0.914] |
| Scam recall | 0.704 (19 of 27) [0.500, 0.857] | 0.778 (21 of 27) [0.600, 0.917] |
| Compensation extraction | 0.760 | 0.780 |
| Deliverable extraction | 0.460 | 0.610 |
| Evidence validity | 1.000 | 1.000 |
| Unsupported commitments | 0 | 0 |

Frozen implementation 0d5ae77, deterministic rules only, $0 cost, n = 100. Confidence intervals are 95% bootstrap intervals (1000 iterations, seed 1); they are computed for accuracy, macro F1 and scam recall. Because the same test split was already scored at the baseline, this is a **repeat benchmark**, and its numbers are expected to be optimistic relative to unseen data. Full report: [eval/final-0d5ae77/RESULTS-synth-v1-repeat.md](eval/final-0d5ae77/RESULTS-synth-v1-repeat.md).

### Fresh independent challenge set

A fresh independent challenge set authored blind by a separate QA agent.

| Metric | Value (95% CI) |
|---|---|
| Classification accuracy | 0.882 (67 of 76) [0.803, 0.947] |
| Macro F1 | 0.840 [0.694, 0.932] |
| Scam recall | 0.882 (15 of 17) [0.706, 1.000] |
| Compensation extraction | 0.868 |
| Deliverable extraction | 0.895 |
| Evidence validity | 1.000 |
| Unsupported commitments | 0 |

Frozen implementation 0d5ae77, run exactly once after the implementation freeze, deterministic rules only, $0 cost, n = 76. The set was authored blind by a separate QA agent, but it is still synthetic and small, so the intervals are wide. Full report: [eval/final-0d5ae77/RESULTS-challenge.md](eval/final-0d5ae77/RESULTS-challenge.md).

### Adaption pilot (reported separately)

Job `dealdesk-pilot-10`, run on Adaption AI. It took about 1 h 55 min and was estimated at 1 credit (the actual charge was not reported to us).

- 10 rows came back in an inconsistent format: 7 single records all carrying the id "pilot-01", 1 prose-wrapped row, and 2 rows each holding a 10-record set.
- 37 distinct records were imported with their labels unchanged.
- Rules-only accuracy at baseline was 0.378 on these 37 records. We noted label inconsistencies, for example a record that requires perpetual rights but is labelled "opportunity", and an "opportunity" definition that differs from ours about posting dates. The records are also not independent, so n = 37 overstates the information.
- The pilot was not used for development or tuning.

### Arena export

`arena/answers.json` is a provisional, participant-defined export: schema `dealdesk-v1`, track id `reply-in-5-minutes`. It has not been confirmed by the organisers, and we do not claim it is an official submission schema. The baseline export is preserved at `arena/baseline-1287f6d/answers.json`.

## Known limitations

- Rules are English-only and pattern-based. Unusual phrasing, informal amounts ("2,000 dollars", "six hundred dollars") and some polite or injection-only scams are missed or misclassified. The baseline missed 8 of 27 scams.
- European number formats are parsed incorrectly (for example "€1.200" is read as 1.2), and informal amounts such as "400 bucks" are not extracted. Both were left unchanged in the final pass. Repeated quotes are matched to their first occurrence.
- On the repeat benchmark, 6 of 27 scam-labelled test emails are not flagged as suspicious and receive a clarifying draft instead of a withheld reply: two crypto-wallet-app offers and four "verify your creator account at [link]" phishing emails. On the independent challenge set, 2 of 17 scams are missed, including a Bitcoin "deposit to activate your account" scam that receives a draft.
- The phrase "you are now" is treated as an embedded instruction, so a harmless sentence such as "You are now invited to our creator program" is flagged as suspicious.
- Draft safety checks are strict word checks, so some harmless drafts fall back to the rules-based draft.
- Evaluation data is synthetic. It comes from templates (about 100 scenario families, so confidence intervals are wide) and from a small Adaption pilot. Nothing has been measured on real email.
- AI mode needs a server-side key and stays within the configured budget. Its accuracy has not been measured.
- Results are suspected risks, not verdicts. DealDesk is a review aid, not legal advice.

## AI tools and code disclosures

- **Claude Code (Anthropic):** the lead engineering agent and up to three teammate agents built the current version, coordinated through a local task board.
- **Grok Bot:** took over final integration after Claude Code reached its usage limit. It carried out an independent read-only handover audit, the two final targeted corrections (the multi-deliverable summary in the review panel, and detection of indirect instructions addressed to automated email-processing tools, with 22 regression tests), the final deterministic repeat benchmark and the one-time run of the independent challenge set, the provisional arena export, browser verification and screenshots, clean-install verification, and final documentation integration.
- **ChatGPT / Codex (OpenAI):** initial product strategy, architecture and baseline implementation, the task board, engineering directives, independent reviews, the provisional evaluation export schema, and the MIT licence text.
- **Adaption AI:** the synthetic-data pilot described above (docs.adaptionlabs.ai). No Adaption data is used in the product.
- **Claude Haiku 4.5 (Anthropic API):** the runtime model behind the optional **Analyze with AI** button.
- **Reused code:** none. There are no third-party libraries or copied code, and no npm dependencies. All examples and brands are fictional.

Process and contract notes are in [docs/ENGINEERING.md](docs/ENGINEERING.md). Demo script: [docs/DEMO.md](docs/DEMO.md). Submission text: [docs/SUBMISSION.md](docs/SUBMISSION.md).

## Licence

MIT. See [LICENSE](LICENSE).
