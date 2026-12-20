#!/usr/bin/env node
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { runEvaluation } from './run.mjs'

const a = process.argv.slice(2), val = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined }
const out = val('--out')
if (!val('--dataset') || !val('--split') || !val('--mode') || !out) {
  console.error('usage: cli.mjs --dataset <dir> --split dev|val|test --mode deterministic|model|hybrid [--allow-paid] [--include-results] [--limit N] --out <file.json>')
  process.exit(2)
}
try {
  const res = await runEvaluation({ datasetDir: val('--dataset'), split: val('--split'), mode: val('--mode'),
    allowPaid: a.includes('--allow-paid'), includeResults: a.includes('--include-results'), limit: val('--limit') ? Number(val('--limit')) : undefined })
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(res, null, 2))
  console.log(`${res.meta.mode}/${res.meta.split}: ${res.meta.records} predictions, cost $${res.meta.cost_usd.toFixed(4)} -> ${out}`)
} catch (e) { console.error(e.message); process.exit(1) }
