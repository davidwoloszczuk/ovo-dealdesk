// Adapter between the Product Owner's provisional export format (eval/schema.json, eval/README.md)
// and the internal scoring format (eval/internal-schema.json, eval/INTERNAL.md).
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { validate } from './jsonschema.mjs'
import { parseAmount, parseDeliverables } from '../metrics/normalize.mjs'

const SCHEMA = JSON.parse(readFileSync(new URL('../schema.json', import.meta.url), 'utf8'))
const def = name => ({ $ref: `#/$defs/${name}` })
export const SPLITS = ['dev', 'val', 'test']
export const PREDICTION_KEYS = Object.keys(SCHEMA.$defs.prediction.properties)
export const validateUpstream = (defName, value) => validate(defName ? def(defName) : SCHEMA, value, SCHEMA)

function readJsonl(path, errors, label) {
  if (!existsSync(path)) { errors.push(`${label}: file not found`); return [] }
  return readFileSync(path, 'utf8').split(/\r?\n/).flatMap((line, i) => {
    if (!line.trim()) return []
    try { return [JSON.parse(line)] } catch (e) { errors.push(`${label}:${i + 1}: invalid JSON (${e.message})`); return [] }
  })
}

// eval/data/{split}.jsonl + eval/labels/{split}.jsonl -> internal {emails, labels, splits}. Never throws.
export function toInternalDataset({ dataDir, labelsDir }) {
  const errors = [], emails = [], labels = [], splits = { dev: [], val: [], test: [] }, seen = new Map()
  for (const split of SPLITS) {
    const inputs = readJsonl(join(dataDir, `${split}.jsonl`), errors, `data/${split}`)
    const refs = new Map(readJsonl(join(labelsDir, `${split}.jsonl`), errors, `labels/${split}`).map(l => [l?.id, l]))
    for (const input of inputs) {
      const e = validateUpstream('input', input)
      if (e.length) { errors.push(`data/${split} ${input?.id ?? '?'}: ${e.join('; ')}`); continue }
      if (seen.has(input.id)) { errors.push(`${input.id}: duplicate id (also in ${seen.get(input.id)})`); continue }
      seen.set(input.id, split)
      const label = refs.get(input.id); refs.delete(input.id)
      if (!label) { errors.push(`${input.id}: no label in labels/${split}`); continue }
      const le = validateUpstream('label', label)
      if (le.length) { errors.push(`labels/${split} ${input.id}: ${le.join('; ')}`); continue }
      // Upstream labels carry verbatim quotes; they must appear in the body and parse to internal values.
      const bad = [label.compensation, ...label.deliverables].filter(q => q !== null && !input.body.includes(q))
      if (bad.length) { errors.push(`${input.id}: label quote not found in body: ${bad.map(q => JSON.stringify(q)).join(', ')}`); continue }
      const compensation = label.compensation === null ? null : parseAmount(label.compensation)
      if (label.compensation !== null && compensation === null) { errors.push(`${input.id}: cannot parse compensation ${JSON.stringify(label.compensation)}`); continue }
      const deliverables = parseDeliverables(label.deliverables)
      if (deliverables.length !== label.deliverables.length) { errors.push(`${input.id}: cannot parse deliverables ${JSON.stringify(label.deliverables)}`); continue }
      emails.push({ id: input.id, ...(input.subject && { subject: input.subject }), body: input.body })
      labels.push({ id: input.id, category: label.category, is_scam: label.is_scam, compensation, deliverables })
      splits[split].push(input.id)
    }
    for (const id of refs.keys()) errors.push(`labels/${split} ${id}: label has no matching input`)
  }
  return { emails, labels, splits, errors }
}

// Analyzer result -> upstream prediction (only the schema's keys; actual source kept even on fallback).
export const projectAnswer = (id, r) => ({ id, source: r.source, category: r.category, fields: r.fields, missing: r.missing,
  risks: (r.risks || []).map(({ type, quote, index }) => ({ type, quote, index })),
  evidence: (r.evidence || []).map(({ field, quote, index }) => ({ field, quote, index })), action: r.action, draft: r.draft })

// Build and fully check arena/answers.json content from a completed test-split run. Never writes files.
export function buildAnswers({ run, emails, testIds }) {
  const errors = []
  if (run?.meta?.split !== 'test') errors.push(`run is for split "${run?.meta?.split}", answers need the test split`)
  if (!Array.isArray(run?.results)) errors.push('run has no results (re-run with --include-results)')
  const body = new Map(emails.map(e => [e.id, e.body]))
  const results = Array.isArray(run?.results) ? run.results : []
  const ids = results.map(r => r.id), want = new Set(testIds)
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i)
  if (dup.length) errors.push(`duplicate answer ids: ${[...new Set(dup)].join(', ')}`)
  const missing = testIds.filter(id => !ids.includes(id)), extra = ids.filter(id => !want.has(id))
  if (missing.length) errors.push(`missing answers (errored or not run): ${missing.join(', ')}`)
  if (extra.length) errors.push(`answers for ids outside the test split: ${extra.join(', ')}`)
  const answers = results.filter(r => want.has(r.id)).map(r => projectAnswer(r.id, r.result)).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  for (const a of answers) {
    const b = body.get(a.id)
    for (const q of [...a.risks, ...a.evidence]) if (typeof b !== 'string' || b.slice(q.index, q.index + q.quote.length) !== q.quote)
      errors.push(`${a.id}: quote ${JSON.stringify(q.quote)} does not match the body at index ${q.index}`)
    for (const v of Object.values(a.fields || {})) if (v !== null && typeof b === 'string' && !b.includes(v))
      errors.push(`${a.id}: field value ${JSON.stringify(v)} not found in the body`)
  }
  const doc = { schema_version: 'dealdesk-v1', track: 'reply-in-5-minutes', prompt_version: run?.meta?.prompt_version, answers }
  errors.push(...validateUpstream(null, doc))
  return { ok: errors.length === 0, errors, doc }
}
