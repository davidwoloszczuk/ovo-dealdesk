# DealDesk: submission (OVO Hack 48)

| | |
|---|---|
| Project | DealDesk |
| Track | Reply in 5 minutes |
| Developer | David Woloszczuk-Mrugala |
| Repository | github.com/davidwoloszczuk/ovo-dealdesk (public) |

Demo video: [PO INPUT: link]

## Inspiration
Creators who are starting to land sponsorships get a steady flow of brand emails: real offers, vague outreach, newsletters and scams dressed up as deals. Reading each one carefully takes time, and missing a perpetual-rights clause or a "small processing fee" is expensive.

## What it does
DealDesk is a local review desk for brand emails:
- **Classifies** each email as opportunity, review terms, incomplete, suspicious, promotion or unclear, and recommends an action.
- **Extracts** the amount, deliverables, timing, rights or restrictions, and verification flags. Every value is an exact quote, and clicking it highlights the words in the email.
- **Flags suspected risks**: upfront fees, gift-card or crypto payment, perpetual rights, exclusivity, conflicting amounts, and instructions embedded in the email aimed at an AI.
- **Separates money directions**: incoming pay versus fees the creator would pay, reimbursements and conditional bonuses.
- **Drafts an editable reply** that asks about missing or risky terms. Scams and promotions get no draft. Nothing is ever sent.
- **Optional AI analysis** runs only on an explicit click, through a server-side budget ledger.

## How we built it
- **Stack:** plain Node.js 22 and a single HTML page, with no dependencies. A local server (`server.mjs`) serves the page and calls the Anthropic Messages API.
- **Rules engine (`analysis.js`):** deterministic extraction with negation handling ("no exclusivity"), money direction, and evidence offsets. `analyze(body)` returns `{status, fields, draft}` plus category, action, missing, risks and evidence.
- **Model path:** Claude Haiku 4.5 (`claude-haiku-4-5`). The email is sent as untrusted data, and the model's answer is checked by `validateModelResult`:
  - Each quote must appear in the email.
  - Money direction is re-checked.
  - Drafts that commit to terms, or unsafe actions, are replaced.
  - Rule-detected scam flags take precedence over the model.
- **Cost control:**
  - A usage ledger (`.usage.json`) with a worst-case cost reserved before each call and reconciled after.
  - Reservations for concurrent requests.
  - A $0.25 working allocation and a $5 hard cap.
  - AI is disabled if the ledger is invalid, and the ledger file is left untouched for recovery.
  - Results are cached in memory per email, model and prompt version.
- **Evaluation (`eval/`):**
  - Data tools: import (including CSV), validation, near-duplicate detection, and a seeded split that keeps paraphrase families together.
  - A runner with rules-only, model and hybrid modes. Paid modes are refused unless explicitly allowed.
  - Metrics: accuracy, macro F1, scam recall, extraction accuracy, evidence validity, unsupported-commitment rate, and bootstrap confidence intervals.
  - An adapter to the provisional `eval/schema.json` answer format.
- **Team process:** ChatGPT/Codex set the architecture, the directives and independent reviews. A lead Claude Code agent plus up to three Claude Code teammates with separate file ownership, coordinated through a local SQLite task board (`board.mjs`). The lead reviews each handoff before approving it. For final integration, after Claude Code reached its usage limit, Grok Bot took over as engineering lead (see AI tools used).

## Challenges
- **Money direction:** "$3,000 deal, send a $40 shipping fee" contains two amounts going opposite ways.
- **Negation:** "no exclusivity" and "Exclusivity: none" must not be flagged.
- **Prompt injection:** emails that tell an AI assistant to accept terms.
- **Grounding the model:** rejecting answers whose quotes are not in the email, without losing useful output.
- **Safe spending under concurrency:** worst-case reservations, timeouts, and recovering from a corrupted ledger.
- **Data:** there is no starter dataset, so evaluation uses synthetic data: a template-generated set of 300 emails, and a small Adaption pilot.

## Accomplishments
- 316 automated tests pass: rules, contract, server budget and ledger handling, adapter, synthetic generator, and evaluation tests written by a separate QA agent.
- 69 of 69 browser checks pass with mocked responses: AI only on click, cache, stale responses, every error state, and the 390 px mobile layout.
- A frozen baseline on a held-out synthetic split (n = 100), reported with confidence intervals and its failure patterns. See the README for the baseline, the repeat benchmark and the independent challenge set, each labelled for what it is.
- One live model request verified earlier in development: grounded output, embedded instruction caught, draft withheld, 3.8 s, $0.002427.
- The independent QA tests found real evaluation defects, which were fixed before integration.

## Lessons learned
- Treat model output like user input: validate every quote and every number.
- Default to free, deterministic behavior, and make paid behavior explicit and bounded.
- Separate file ownership plus independent tests caught bugs that self-review missed.
- Keep internal metrics clearly labeled, so they're never mistaken for official scores.

## Future improvements
- Fix the failure patterns the baseline exposed (informal amounts, undated offers, reimbursement-then-fee scams).
- Evaluate AI mode on the synthetic set once paid evaluation is approved.
- Optional mailbox integration, read-only, with explicit consent.
- Multi-currency and European number formats (for example "€1.200").

## Ownership: decisions the developer made
- **Draft-only, no sending.** DealDesk never connects to a mailbox and never sends mail; the creator edits and copies a draft.
- **Click-only AI with a hard budget cap.** The model runs only when the user clicks, spending is bounded by a server-side ledger and a $5 ceiling, and paid evaluation or credit use needs explicit approval.
- **Rules-first safety precedence.** Local rules always run, and rule-detected scam flags take precedence over the model.
- **Synthetic-only data.** No real creator email is used anywhere; evaluation data is synthetic.
- **Evaluation integrity rules.** Internal metrics are never presented as official scores, no Arena schema is invented, reference labels stay out of inference prompts, the baseline test split was run once and frozen, and post-fix numbers are labelled as a repeat benchmark rather than held-out.

## AI tools used
- **ChatGPT / Codex** (OpenAI): initial product strategy, system architecture and the initial application implementation; the SQLite agent coordination system (`board.mjs`); the engineering directives that steered the build; independent code reviews and regression testing; the evaluation export schema (`eval/schema.json`); visual design review; and the MIT License.
- **Claude Code** (Anthropic): the lead engineering agent (Claude Opus 5.5) and teammate agents (Claude Sonnet). It carried out the directives: rules-engine hardening, UI review flow, server and budget ledger, the internal evaluation pipeline and adapter, automated and browser tests, and task-board coordination of parallel agents.
- **Anthropic Messages API, Claude Haiku 4.5:** the optional in-product analysis, run only when the user clicks **Analyze with AI**.
- **Grok Bot:** took over final integration after Claude Code reached its usage limit. It carried out an independent read-only handover audit; the two final targeted corrections, namely the multi-deliverable summary in the review panel and detection of indirect instructions addressed to automated email-processing tools, with 22 regression tests; the final deterministic repeat benchmark and the one-time run of the independent challenge set; the provisional arena export; browser verification and screenshots; clean-install verification; and final documentation integration.
- **Adaption AI** (adaptionlabs.ai): a 10-record pilot job (`dealdesk-pilot-10`, estimated 1 credit; the actual charge was not reported to us) returned 37 usable records in an inconsistent format. They are reported separately in the README and were not used for development or tuning. No Adaption data is used in the product.

## Reused code disclosure
- MIT License (`LICENSE`).
- No third-party libraries or copied code. The project has no npm dependencies. All code was written in this repository with AI assistance as listed above.
- The browser verification scripts drive Chrome through its built-in DevTools protocol and are not part of the submission.
- The repository's first commit is 2026-12-19 20:00 (UTC-6); all code in it was written during the event.

## Known limitations
- Rules are English-only and pattern-based. Unusual phrasing can be missed or misread, and the baseline missed 8 of 27 scams. Repeated quotes are matched to their first occurrence.
- European number formats are parsed incorrectly (for example "€1.200" is read as 1.2), and informal amounts such as "400 bucks" are not extracted.
- On the repeat benchmark, 6 of 27 scam-labelled test emails are not flagged as suspicious and still receive a clarifying draft; on the independent challenge set, 2 of 17 scams are missed, including one that receives a draft.
- The phrase "you are now" is treated as an embedded instruction, so "You are now invited to our creator program" is flagged as suspicious.
- Draft safety checks are strict word checks, so some harmless drafts fall back to the rules-based draft.
- All evaluation is on synthetic data, and the template generator was written by the same team as the rules. Every metric is an internal measurement, not an official OVO or Arena score. AI mode has not been evaluated.
- `arena/answers.json` and `eval/schema.json` use a participant-defined format (schema `dealdesk-v1`, track id `reply-in-5-minutes`). The organisers have not confirmed it, and no official schema is claimed.
- AI analysis needs a server-side API key and stays within the configured budget.
