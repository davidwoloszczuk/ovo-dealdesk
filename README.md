# ovo-dealdesk
Creator deal triage for OVO Hack 48

## Run in VS Code
Use Node.js 24. Open the project folder, then run `node server.mjs` in the terminal and visit http://127.0.0.1:4173. Alternatively use Terminal → Run Task → DealDesk inbox. No dependencies or keys required. Run `node --test` for checks.

Open Juniper Studio and select the amount to inspect its source. Compare Halo Run's missing budget with Peak Collective's withheld reply. Edit drafts before copying. Editing the incoming text regenerates the draft. Data lives only in the tab. Use synthetic examples only.

## Current scope
Track 1 prototype. The rules give an instant, offline result. If `ANTHROPIC_API_KEY` is set in a git-ignored `.env`, the server also asks Claude (default `claude-opus-5-5`, change it with `DEALDESK_MODEL`) and validates the answer against the email text. Every quote must appear exactly in the email, and the model can't overrule a scam signal the rules found. The rules can still miss scams or misread amounts. There is no inbox connection and nothing is ever sent. ChatGPT/Codex generated this baseline and coordination code. The examples are fictional. Official kit ingestion, model evaluation and agent-generated arena/answers.json remain pending the kit README.

## Shared contract (lead-owned, v1)
`analyze(body)` in `analysis.js` is synchronous, browser-safe and never throws. A non-string body is treated as `''`.

```
{ status:   'Opportunity'|'Review terms'|'Verify sender'|'Promotion'|'Needs context',  // existing labels
  fields:   { 'Amount mentioned', Deliverables, Timing, 'Rights or restrictions', 'Verification flag' }
            // each: exact substring of body, or null
  draft:    string,            // '' when a reply must be withheld (suspicious, promotion, empty input)
  category: 'opportunity'|'review-terms'|'incomplete'|'suspicious'|'promotion'|'unclear',
  action:   string,            // one recommended next step for the creator
  missing:  string[],          // subset of ['budget','deliverables','deadline','usage rights']
  risks:    [{type, quote, index}], // all risks are suspected, never confirmed; quote is exact substring
  evidence: [{field, quote, index}], // every match found, body.slice(index, index+quote.length)===quote
  source:   'rules'|'model',
  warning?: string }           // set when the model path failed and rules were used
```

Contract v1.1 additions, all optional and backward compatible:
- `analysis.js` exports `PROMPT_VERSION`, a string that changes whenever the prompt or the validator changes.
- `POST /api/analyze` results may carry `ai_status: 'ok'|'no-key'|'budget'|'ledger-invalid'|'unavailable'`, plus `model` and `prompt_version` when the model answered.
- `GET /api/status` returns `{ai, model, prompt_version}`. `ai` is one of `'enabled'|'no-key'|'budget'|'ledger-invalid'|'unavailable'`. It never returns the key or the email text.
- The browser calls the model only when you press **Analyze with AI**. Typing runs only the local rules. Results are cached in memory only, keyed by email text, model and prompt version.

Model path: `analysis.js` also exports `buildPrompt(body)` returning `{system, user}` and `validateModelResult(raw, body)` returning a contract object with `source:'model'`, or `null` when the model output is unusable. Quotes the email doesn't contain are dropped. `server.mjs` exposes `POST /api/analyze` with JSON `{body}`. It calls the model only when `ANTHROPIC_API_KEY` is set on the server, and otherwise returns `analyze(body)` plus a `warning`. Email text is data only. No mail is ever sent.

## Integration readiness (official starter kit not yet received)
Nothing below assumes the official Arena schema. `arena/answers.json` won't be created until the kit's README defines it.

**Ready now**
- One entry point: `analyzeWithModel(body)` in `server.mjs` returns a validated contract object, or the rules fallback with a `warning`. Answers are produced by the application itself.
- Every quote the app returns appears exactly in its email, and the category comes from a fixed list (contract above).
- Spending is capped by `AI_BUDGET_USD` (never more than $5). Each request's maximum cost is reserved before sending and settled against the reported usage afterwards. The ledger is `.usage.json`, which git ignores.

**Needed from the kit before integration**
1. Input format: file location, encoding, and record fields (ID, subject, body, sender, thread?).
2. Output format: path, JSON shape, required identifiers, field names and types.
3. The allowed labels, and how they map to our 6 categories. No mapping will be guessed.
4. Whether extracted fields, evidence or drafts are scored, or only labels.
5. Number of records. This decides the cost: at about $0.0025 per email on Claude Haiku 4.5, 1,000 emails cost about $2.50. A bulk run needs Product Owner approval.
6. Whether a local scoring script or reference labels exist. Accuracy won't be reported without them.
7. Submission rules: whether a deterministic or offline run is required, and whether a model is allowed.

**Integration steps once the kit arrives:** read the kit README → write an adapter under `integration/` (the board's `integration` task) mapping kit records to `analyzeWithModel` → validate each answer against the official schema → write `arena/answers.json` → run the kit's own checks.

## Development
Run `node board.mjs` to view the local queue. Read CLAUDE.md for claims and handoffs. All workers must use the same checkout. SQLite state is ignored by Git. The board coordinates claims, not filesystem permissions. Grok and Perplexity advice must be relayed manually.
