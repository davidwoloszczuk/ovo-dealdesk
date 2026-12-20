# ovo-dealdesk
Creator deal triage for OVO Hack 48

## Run
Use Node.js 22.5 or later (tested on 22.17), since the board uses `node:sqlite`. There are no dependencies. Run `node server.mjs` from the project folder and open http://127.0.0.1:4173, or use Terminal → Run Task → DealDesk inbox in VS Code. Run `node --test` for the checks; they never make paid calls.

Without any configuration the app runs on local rules only, which is instant, offline and free.

## AI configuration (optional)
Create a `.env` file in the project folder. Git ignores it, and the key is only ever read on the server:
```
ANTHROPIC_API_KEY=your-key
ANTHROPIC_MODEL=claude-haiku-4-5
AI_BUDGET_USD=0.25
```
- `ANTHROPIC_MODEL` defaults to `claude-haiku-4-5`. Supported: `claude-haiku-4-5`, `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`. Any other model is refused, because its cost can't be bounded.
- `AI_BUDGET_USD` is the total allowed spend. The code never allows more than $5, whatever this says. Spending is recorded in `.usage.json`, which git ignores. If that file is corrupted, AI turns off until you repair or move it; it is never reset automatically.
- AI never runs on its own. Typing runs only the local rules. The model is called only when you press **Analyze with AI**, and identical requests are answered from an in-memory cache. The label shows Local analysis, AI analysis, AI processing…, AI unavailable or Budget unavailable.

## Try it
Open Juniper Studio and select the amount to see where it comes from in the email. Compare Halo Run's missing budget with Peak Collective's withheld reply. Edit drafts before copying; editing the email text regenerates the draft. Data lives only in the tab. Use synthetic examples only.

## Current scope
Track 1 prototype. The rules give an instant, offline result. **Analyze with AI** asks Claude on the server and validates the answer against the email text. Every quote must appear exactly in the email, money direction is re-checked, drafts that commit the creator to anything are replaced, and the model can't overrule a scam signal the rules found. The rules can still miss scams or misread amounts. There is no inbox connection and nothing is ever sent. ChatGPT/Codex generated the baseline and coordination code, and Claude Code agents built the current version. The examples are fictional.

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

## Evaluation and integration status
Competition support confirmed there is no starter dataset or kit. Evaluation will use synthetic data generated with Adaption AI, after the Product Owner approves a cost estimate. Internal metrics are not official competition scores, and no Arena submission schema is assumed.

**Ready now**
- One entry point: `analyzeWithModel(body)` in `server.mjs` returns a validated contract object, or the rules fallback with a `warning`. Answers are produced by the application itself.
- Every quote the app returns appears exactly in its email, and the category comes from a fixed list (contract above).
- Spending is capped by `AI_BUDGET_USD` (never more than $5). Each request's maximum cost is reserved before sending and settled against the reported usage afterwards. The ledger is `.usage.json`, which git ignores.

**Still open**
1. A Product Owner-approved Adaption generation estimate, before any credits are used.
2. Approval of the synthetic evaluation pipeline design.
3. Paid model evaluation: about $0.0025 per email on Claude Haiku 4.5, measured once, and only with approval.
4. Official submission requirements beyond the existing deliverables, which are still unconfirmed.

## Development
Run `node board.mjs` to view the local queue. Read CLAUDE.md for claims and handoffs. All workers must use the same checkout. SQLite state is ignored by Git. The board coordinates claims, not filesystem permissions. Grok and Perplexity advice must be relayed manually.
