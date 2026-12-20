# Engineering notes

Internal process and contract notes, moved out of the README. Nothing here is needed to run DealDesk.

## Shared contract (lead-owned, v1)
`analyze(body)` in `analysis.js` is synchronous, browser-safe and never throws. A non-string body is treated as `''`.

```
{ status:   'Opportunity'|'Review terms'|'Verify sender'|'Promotion'|'Needs context',
  fields:   { 'Amount mentioned', Deliverables, Timing, 'Rights or restrictions', 'Verification flag' }
            // each: exact substring of body, or null
  draft:    string,            // '' when a reply must be withheld (suspicious, promotion, empty input)
  category: 'opportunity'|'review-terms'|'incomplete'|'suspicious'|'promotion'|'unclear',
  action:   string,            // one recommended next step for the creator
  missing:  string[],          // subset of ['budget','deliverables','deadline','usage rights']
  risks:    [{type, quote, index}], // all risks are suspected, never confirmed; quote is an exact substring
  evidence: [{field, quote, index}], // every match found, body.slice(index, index+quote.length)===quote
  source:   'rules'|'model',
  warning?: string }           // set when the model path failed and rules were used
```

Contract v1.1 additions, all optional and backward compatible:
- `analysis.js` exports `PROMPT_VERSION`, a string that changes whenever the prompt or the validator changes.
- `POST /api/analyze` results may carry `ai_status: 'ok'|'no-key'|'budget'|'ledger-invalid'|'unavailable'`, plus `model` and `prompt_version` when the model answered.
- `GET /api/status` returns `{ai, model, prompt_version}`. `ai` is one of `'enabled'|'no-key'|'budget'|'ledger-invalid'|'unavailable'`. It never returns the key or the email text.
- The browser calls the model only on **Analyze with AI**. Typing runs only the local rules. Results are cached in memory, keyed by email text, model and prompt version.

Model path: `analysis.js` exports `buildPrompt(body)` returning `{system, user}` and `validateModelResult(raw, body)` returning a contract object with `source:'model'`, or `null` when the output is unusable. `server.mjs` exposes `POST /api/analyze` with JSON `{body}`. Email text is data only. No mail is ever sent.

## Team process
- One lead and at most three Claude Code teammates share one checkout, with separate file ownership. Shared files stay with the lead.
- A local SQLite task board (`board.mjs`, Node 22.5+ `node:sqlite`) coordinates claims and handoffs. The board coordinates claims, not filesystem permissions, and its state is git-ignored.
- Protocol, run from the repository root: `node board.mjs` (view), `claim <agent> <task>`, `release <agent> <task>`, `submit <agent> <task> "<handoff>"`, `approve lead <task>`. Work happens only in a claimed area. The lead reviews the diff and runs the tests before approving. Only the lead coordinates commits.
- Integration requires approved logic and an approved evaluation plan. The demo requires approved integration.
- Final integration (Directive 015-G2) was handed over to Grok Bot after Claude Code reached its usage limit. Grok Bot worked in the same checkout under the same rules: no paid calls, no changes to frozen evaluation data, and local commits only.

## Data and evaluation rules
- No starter dataset or kit exists (confirmed with competition support). Only synthetic or public data is used.
- Paid Anthropic calls and Adaption credits require explicit Product Owner approval.
- Internal metrics are never presented as official scores, and no official Arena submission schema is assumed.
- Reference labels are kept out of inference prompts. See `eval/INTERNAL.md` for the leakage rules.
