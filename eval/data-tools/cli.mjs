#!/usr/bin/env node
// Usage: import <file> <outDir> --format jsonl|json|csv --mapping map.json
//        validate <dir> | dedupe <dir> [--threshold 0.8] | split <dir> --seed 1 --dev N --val N --test N
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl, importAdaption, writeDataset } from './ingest.mjs';
import { validateDataset } from './validate.mjs';
import { findDuplicates } from './dedupe.mjs';
import { splitDataset } from './split.mjs';

function parseArgs(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) { flags[argv[i].slice(2)] = argv[i + 1]; i++; } else pos.push(argv[i]);
  }
  return { pos, flags };
}
const out = (o) => console.log(JSON.stringify(o, null, 2));
const fail = (msg, extra = {}) => { out({ ok: false, error: msg, ...extra }); process.exit(1); };
const num = (v, name) => { const n = Number(v); if (v === undefined || !Number.isInteger(n) || n < 0) fail(`--${name} must be a non-negative integer`); return n; };

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, flags } = parseArgs(rest);
  switch (cmd) {
    case 'import': {
      const [file, dir] = pos;
      if (!file || !dir || !flags.format || !flags.mapping) fail('usage: import <file> <outDir> --format jsonl|json|csv --mapping map.json');
      let mapping;
      try { mapping = JSON.parse(readFileSync(flags.mapping, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { fail(`cannot read mapping: ${e.message}`); }
      let r;
      try { r = importAdaption(file, { format: flags.format, mapping }); } catch (e) { fail(e.message); }
      if (r.emails.length) writeDataset(dir, { emails: r.emails, labels: r.labels });
      out({ ok: r.errors.length === 0 && r.emails.length > 0, imported: r.emails.length, rejected: r.errors.length, errors: r.errors, note: 'splits.json not written; run split next' });
      if (r.errors.length || !r.emails.length) process.exit(1);
      break;
    }
    case 'validate': {
      if (!pos[0]) fail('usage: validate <dir>');
      const r = validateDataset(pos[0]);
      out(r); if (!r.ok) process.exit(1);
      break;
    }
    case 'dedupe': {
      if (!pos[0]) fail('usage: dedupe <dir>');
      const { records, errors } = readJsonl(join(pos[0], 'emails.jsonl'));
      if (errors.length) fail('emails.jsonl has bad lines', { errors });
      const pairs = findDuplicates(records, { threshold: flags.threshold ? Number(flags.threshold) : 0.8 });
      out({ ok: true, records: records.length, pairs });
      break;
    }
    case 'split': {
      if (!pos[0]) fail('usage: split <dir> --seed 1 --dev N --val N --test N');
      const { records, errors } = readJsonl(join(pos[0], 'emails.jsonl'));
      if (errors.length) fail('emails.jsonl has bad lines', { errors });
      let splits;
      try {
        splits = splitDataset(records, { seed: flags.seed === undefined ? 1 : num(flags.seed, 'seed'), sizes: { dev: num(flags.dev, 'dev'), val: num(flags.val, 'val'), test: num(flags.test, 'test') } });
      } catch (e) { fail(e.message); }
      writeDataset(pos[0], { splits });
      out({ ok: true, counts: { dev: splits.dev.length, val: splits.val.length, test: splits.test.length }, splits });
      break;
    }
    default: fail('commands: import | validate | dedupe | split');
  }
}
main();
