#!/usr/bin/env node
// Scores prediction file(s) against a dataset's reference answers: cli.mjs <dataset> <pred.json>... [--bootstrap]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { score, bootstrap } from './score.mjs'
import { compareModes } from './compare.mjs'

const args = process.argv.slice(2).filter(x => !x.startsWith('--'))
const [dir, ...files] = args
if (!dir || !files.length) { console.error('usage: cli.mjs <dataset> <pred.json>... [--bootstrap]'); process.exit(2) }
const labels = readFileSync(join(dir, 'labels.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l))
const splits = JSON.parse(readFileSync(join(dir, 'splits.json'), 'utf8'))
const reports = []
for (const f of files) {
  const { predictions, meta } = JSON.parse(readFileSync(f, 'utf8'))
  const ids = splits[meta.split]
  if (!ids) { console.error(`unknown split in ${f}: ${meta.split}`); process.exit(2) }
  const ofSplit = labels.filter(l => ids.includes(l.id)) // labels.jsonl holds every split; score only this one
  const r = { mode: meta.mode, split: meta.split, ...score(predictions, ofSplit) }
  if (process.argv.includes('--bootstrap')) r.ci = { accuracy: bootstrap(predictions, ofSplit, 'accuracy'), macro_f1: bootstrap(predictions, ofSplit, 'macro_f1') }
  reports.push(r)
}
console.log(JSON.stringify(files.length > 1 ? { reports, comparison: compareModes(reports) } : reports[0], null, 2))
