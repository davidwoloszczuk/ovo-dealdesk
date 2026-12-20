// Shared helpers for the evaluation QA tests. Not a test file (no .test.mjs suffix).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { syncBuiltinESMExports } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const FIXTURE = path.join(ROOT, 'eval', 'fixtures', 'tiny')

// Import an implementation module; a missing module fails the calling test with a clear message.
export async function load(rel) {
  const file = path.join(ROOT, rel)
  assert.ok(fs.existsSync(file), `implementation not landed yet: ${rel}`)
  return import(pathToFileURL(file).href)
}

export function tmpDir(prefix = 'dd-eval-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

export function writeJsonl(file, rows) {
  fs.writeFileSync(file, rows.map(r => typeof r === 'string' ? r : JSON.stringify(r)).join('\n') + '\n')
}

// Copy the tiny fixture into a temp dataset dir; labels:false omits labels.jsonl, a string replaces it.
export function copyFixture({ labels = true } = {}) {
  const dir = tmpDir()
  for (const f of ['emails.jsonl', 'splits.json']) fs.copyFileSync(path.join(FIXTURE, f), path.join(dir, f))
  if (labels === true) fs.copyFileSync(path.join(FIXTURE, 'labels.jsonl'), path.join(dir, 'labels.jsonl'))
  else if (typeof labels === 'string') fs.writeFileSync(path.join(dir, 'labels.jsonl'), labels)
  return dir
}

const readLines = f => fs.readFileSync(path.join(FIXTURE, f), 'utf8').trim().split('\n').map(l => JSON.parse(l))
export const readFixtureEmails = () => readLines('emails.jsonl')
export const readFixtureLabels = () => readLines('labels.jsonl')
export const readFixtureSplits = () => JSON.parse(fs.readFileSync(path.join(FIXTURE, 'splits.json'), 'utf8'))

// A contract-shaped model answer for analyzeModel stubs.
export function modelAnswer(category = 'opportunity', extra = {}) {
  return {
    status: 'Opportunity',
    fields: { 'Amount mentioned': null, Deliverables: null, Timing: null, 'Rights or restrictions': null, 'Verification flag': null },
    draft: '', category, action: 'Review the email.', missing: [], risks: [], evidence: [], source: 'model', ...extra,
  }
}

export function label(id, category, { is_scam = category === 'suspicious', compensation = null, deliverables = [] } = {}) {
  return { id, category, is_scam, compensation, deliverables }
}

export function pred(id, category, o = {}) {
  return {
    id, mode: 'deterministic', source: category === null ? 'none' : 'rules', category,
    compensation: null, deliverables: [], evidence_valid: true, unsupported_commitment: false,
    latency_ms: 10, cost_usd: 0, error: null, ...o,
  }
}

// True when no number anywhere in the value is NaN or infinite.
export function allFinite(v, trail = '$') {
  if (typeof v === 'number') { assert.ok(Number.isFinite(v), `non-finite number at ${trail}: ${v}`); return true }
  if (Array.isArray(v)) v.forEach((x, i) => allFinite(x, `${trail}[${i}]`))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) allFinite(x, `${trail}.${k}`)
  return true
}

// Accept a thrown error, a rejected promise, or a returned {error|errors|ok:false}.
export async function expectError(fn, msg) {
  let out
  try { out = await fn() } catch { return }
  const bad = out && (out.error || (Array.isArray(out.errors) && out.errors.length) || out.ok === false)
  assert.ok(bad, msg || 'expected an error result')
}

// Record every path touched through common fs entry points while fn runs.
export async function withFsSpy(fn) {
  const seen = []
  const restore = []
  const wrap = (obj, name) => {
    if (typeof obj[name] !== 'function') return
    const orig = obj[name]
    obj[name] = function (...a) { seen.push(String(a[0]?.href ?? a[0])); return orig.apply(this, a) }
    restore.push(() => { obj[name] = orig })
  }
  for (const n of ['readFileSync', 'readFile', 'createReadStream', 'openSync', 'open', 'readdirSync', 'statSync', 'existsSync']) wrap(fs, n)
  for (const n of ['readFile', 'open']) wrap(fs.promises, n)
  syncBuiltinESMExports()
  try { return { result: await fn(), seen } }
  finally { restore.forEach(f => f()); syncBuiltinESMExports() }
}
