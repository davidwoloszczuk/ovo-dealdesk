// node eval/adapter/cli.mjs convert <dataDir> <labelsDir> <internalOutDir>
// node eval/adapter/cli.mjs export <internalDatasetDir> <testRun.json> <outFile>   (refuses on any check failure)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { toInternalDataset, buildAnswers } from './upstream.mjs'

const [cmd, a, b, c] = process.argv.slice(2)
const jsonl = rows => rows.map(r => JSON.stringify(r)).join('\n') + '\n'
const fail = (msg, errors = []) => { console.error(JSON.stringify({ ok: false, error: msg, errors }, null, 1)); process.exit(1) }

if (cmd === 'convert' && a && b && c) {
  const { emails, labels, splits, errors } = toInternalDataset({ dataDir: a, labelsDir: b })
  if (errors.length) fail(`${errors.length} problem(s); nothing written`, errors)
  mkdirSync(c, { recursive: true })
  writeFileSync(join(c, 'emails.jsonl'), jsonl(emails)); writeFileSync(join(c, 'labels.jsonl'), jsonl(labels))
  writeFileSync(join(c, 'splits.json'), JSON.stringify(splits, null, 1))
  console.log(JSON.stringify({ ok: true, out: c, counts: Object.fromEntries(Object.entries(splits).map(([k, v]) => [k, v.length])) }))
} else if (cmd === 'export' && a && b && c) {
  const emails = readFileSync(join(a, 'emails.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l))
  const { test } = JSON.parse(readFileSync(join(a, 'splits.json'), 'utf8'))
  const { ok, errors, doc } = buildAnswers({ run: JSON.parse(readFileSync(b, 'utf8')), emails, testIds: test })
  if (!ok) fail('answers failed validation; nothing written', errors)
  mkdirSync(dirname(c), { recursive: true }); writeFileSync(c, JSON.stringify(doc, null, 1) + '\n')
  console.log(JSON.stringify({ ok: true, out: c, answers: doc.answers.length }))
} else {
  console.error('usage: cli.mjs convert <dataDir> <labelsDir> <outDir> | export <internalDatasetDir> <testRun.json> <outFile>'); process.exit(2)
}
