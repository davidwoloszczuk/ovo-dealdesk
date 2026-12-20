// Determinism and independence checks for the seeded generator eval/synth/generate.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GEN = join(ROOT, 'eval', 'synth', 'generate.mjs');
const skip = existsSync(GEN) ? false : 'eval/synth/generate.mjs not found yet; skipping generator QA';

function run(out) {
  const r = spawnSync(process.execPath, [GEN, '--seed', '1', '--out', out], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, `generator failed: ${r.stderr}`);
}

test('same seed gives byte-identical output', { skip }, () => {
  const a = mkdtempSync(join(tmpdir(), 'synth-a-'));
  const b = mkdtempSync(join(tmpdir(), 'synth-b-'));
  try {
    run(a); run(b);
    const fa = readdirSync(a).sort(), fb = readdirSync(b).sort();
    assert.deepEqual(fa, fb);
    for (const f of ['emails.jsonl', 'labels.jsonl', 'manifest.json']) assert.ok(fa.includes(f), `missing ${f}`);
    for (const f of fa) assert.ok(readFileSync(join(a, f)).equals(readFileSync(join(b, f))), `${f} differs between runs`);
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }); }
});

test('generator source does not import or read analysis.js, server.mjs or index.html', { skip }, () => {
  const dir = dirname(GEN);
  const files = readdirSync(dir, { recursive: true }).filter((f) => /\.(m?js|json)$/.test(f));
  for (const f of files) {
    const src = readFileSync(join(dir, f), 'utf8');
    // Prose mentions (e.g. an independence note in the manifest text) are fine; imports and file reads are not.
    const code = src.split(/\r?\n/).filter((ln) => /\b(import|require|readFile\w*|readdir\w*|spawn\w*|exec\w*|fork|createReadStream|existsSync)\b/.test(ln) || /^\s*(import|export)\b/.test(ln)).join('\n');
    assert.ok(!/analysis\.js|server\.mjs|index\.html|\.\.\/\.\.\/analysis|\/analysis['"`]/.test(code), `${f} imports or reads analyzer/app files`);
  }
});

test('no incomplete row has both a compensation and deliverables (generator output, seed 1)', { skip }, () => {
  const out = mkdtempSync(join(tmpdir(), 'synth-c-'));
  try {
    run(out);
    const labels = readFileSync(join(out, 'labels.jsonl'), 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
    const bad = labels.filter((l) => l.category === 'incomplete' && l.compensation !== null && l.deliverables.length > 0).map((l) => l.id);
    assert.deepEqual(bad, [], 'incomplete means missing the amount or the deliverables');
  } finally { rmSync(out, { recursive: true, force: true }); }
});
