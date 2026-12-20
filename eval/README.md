# DealDesk evaluation format v1

This participant-defined format is provisional. It has no confirmed OVO scoring compatibility. If organizers publish a contract, adapt only the export step. Never present internal results as official scores.

## Files

- Store one JSON object per line in `eval/data/{dev,val,test}.jsonl`. Validate each row against `schema.json#/$defs/input`. Use synthetic, nonempty email bodies. Subject is metadata. Use an empty string if absent.
- Store separately reviewed references in `eval/labels/{dev,val,test}.jsonl`. Validate each row against `schema.json#/$defs/label`. Use the exact base pay quote including currency, or null if absent or ambiguous. Exclude expenses, bonuses and reimbursements. Use verbatim deliverable phrases. Mark is_scam from the reviewed scenario, independently of the predicted category.
- Write `arena/answers.json` only from completed predictions on the test split. Validate the full object against the root of `schema.json`. Export schema_version, track, prompt_version and answers. For each answer, copy the input id and project the actual analyzer result onto the required prediction keys. Record the actual source even when a model request falls back to rules.

## Checks outside JSON Schema

1. Use unique, stable IDs across all splits. Keep paraphrases of one scenario together. Check the split before tuning.
2. Supply only body to the analyzer. Join labels by ID after inference. Never include reference labels or credentials in answers.
3. Reject duplicate, missing and extra answer IDs. Require exactly one prediction per test input. Sort by ID.
4. Verify every risk and evidence quote against body.slice(index, index + quote.length). Index is a zero-based JavaScript UTF-16 offset. Check every non-null field against source evidence, including composite values.
5. Keep drafts empty for suspicious messages and promotions. Report invalid responses and fallback counts separately.
6. Keep the dataset version, generation settings, review notes, model, commit and internal metrics in a separate run report. Do not reuse cached predictions after an input, model, prompt or analyzer change.
