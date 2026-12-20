import test from 'node:test'
import assert from 'node:assert/strict'
import { load, expectError } from './_helpers.mjs'

const idOf = (x, emails) => typeof x === 'string' ? x : typeof x === 'number' ? emails[x].id : x.id
const pairKey = (d, emails) => [idOf(d.a, emails), idOf(d.b, emails)].sort().join('|')

const BASE = 'Hello, we are a growing outdoor brand and we would love to partner with you on our upcoming spring campaign. The package includes two short videos, one story set and a link in your bio for two weeks. Please let us know your rate and availability.'

test('normalize lowercases, collapses whitespace and zeroes digits', async () => {
  const { normalize } = await load('eval/data-tools/dedupe.mjs')
  assert.equal(normalize('  Hello   WORLD\n\t12 ').trim(), 'hello world 00')
  assert.equal(normalize('A  B'), 'a b')
  assert.equal(normalize('x 5'), 'x 0')
  assert.equal(normalize('Pay $3,000 by 12/01').match(/[1-9]/), null, 'every non-zero digit is replaced')
})

test('findDuplicates reports exact and near pairs and ignores distinct emails', async () => {
  const { findDuplicates } = await load('eval/data-tools/dedupe.mjs')
  const emails = [
    { id: 'a', body: BASE },
    { id: 'b', body: BASE.toUpperCase().replace(/ /g, '  ') },               // exact after normalize
    { id: 'c', body: BASE.replace('two short videos', 'two long videos') },   // near
    { id: 'd', body: 'Your parcel could not be delivered. Click the link to reschedule delivery and confirm your address today.' },
  ]
  const dups = findDuplicates(emails, { threshold: 0.8 })
  const keys = new Map(dups.map(d => [pairKey(d, emails), d]))
  assert.equal(keys.get('a|b')?.kind, 'exact')
  assert.equal(keys.get('a|b')?.similarity, 1)
  assert.equal(keys.get('a|c')?.kind, 'near')
  assert.ok(keys.get('a|c').similarity >= 0.8 && keys.get('a|c').similarity < 1)
  for (const k of keys.keys()) assert.ok(!k.split('|').includes('d'), 'distinct email must not be paired: ' + k)
  for (const d of dups) assert.ok(Number.isFinite(d.similarity))
})

test('findDuplicates treats digit-only differences as exact duplicates', async () => {
  const { findDuplicates } = await load('eval/data-tools/dedupe.mjs')
  const emails = [{ id: 'p', body: BASE + ' Budget 1500.' }, { id: 'q', body: BASE + ' Budget 9900.' }]
  const dups = findDuplicates(emails)
  assert.equal(dups.length, 1)
  assert.equal(dups[0].kind, 'exact')
})

test('findDuplicates handles empty and single-element input and is order independent', async () => {
  const { findDuplicates } = await load('eval/data-tools/dedupe.mjs')
  assert.deepEqual(findDuplicates([]), [])
  assert.deepEqual(findDuplicates([{ id: 'a', body: BASE }]), [])
  const e = [{ id: 'a', body: BASE }, { id: 'b', body: BASE }]
  assert.equal(findDuplicates(e).length, findDuplicates([...e].reverse()).length)
})

function corpus(families = 10, perFamily = 3) {
  const words = ['amber', 'birch', 'cedar', 'dune', 'ember', 'fjord', 'grove', 'haze', 'iris', 'jade', 'kelp', 'lotus']
  const emails = []
  for (let f = 0; f < families; f++) for (let i = 0; i < perFamily; i++)
    emails.push({ id: `f${f}-${i}`, family: `fam${f}`, body: `${words[f]} ${words[(f * 5 + 3) % 12]} ${words[(f * 7 + i + 1) % 12]} proposal about ${words[(f + i * 4) % 12]} for creator number ${f}${i} with distinct sentence ${f * 31 + i * 17}.` })
  return emails
}
const flat = s => [...s.dev, ...s.val, ...s.test]
const splitOf = (s, id) => ['dev', 'val', 'test'].find(k => s[k].includes(id))

test('splitDataset: exact sizes, every id once, families never split', async () => {
  const { splitDataset } = await load('eval/data-tools/split.mjs')
  const emails = corpus()
  const s = await splitDataset(emails, { sizes: { dev: 15, val: 6, test: 9 }, seed: 1 })
  assert.deepEqual([s.dev.length, s.val.length, s.test.length], [15, 6, 9])
  assert.deepEqual([...flat(s)].sort(), emails.map(e => e.id).sort(), 'each id appears exactly once')
  for (let f = 0; f < 10; f++) {
    const where = new Set(emails.filter(e => e.family === `fam${f}`).map(e => splitOf(s, e.id)))
    assert.equal(where.size, 1, `family fam${f} was split across ${[...where]}`)
  }
})

test('splitDataset is deterministic per seed and the seed matters', async () => {
  const { splitDataset } = await load('eval/data-tools/split.mjs')
  const emails = corpus()
  const sizes = { dev: 15, val: 6, test: 9 }
  const a = await splitDataset(emails, { sizes, seed: 1 })
  assert.deepEqual(a, await splitDataset(emails, { sizes, seed: 1 }))
  const others = await Promise.all([2, 3, 4, 5].map(seed => splitDataset(emails, { sizes, seed })))
  assert.ok(others.some(o => JSON.stringify(o) !== JSON.stringify(a)), 'different seeds should be able to give different splits')
})

test('splitDataset keeps near-duplicate clusters together even across families', async () => {
  const { splitDataset } = await load('eval/data-tools/split.mjs')
  const emails = corpus(8, 3)
  emails.push({ id: 'dupA', family: 'famX', body: BASE }, { id: 'dupB', family: 'famY', body: BASE.replace('two short videos', 'two long videos') })
  const s = await splitDataset(emails, { sizes: { dev: 12, val: 6, test: 8 }, seed: 3 })
  assert.equal(splitOf(s, 'dupA'), splitOf(s, 'dupB'), 'near duplicates leaked across splits')
})

test('splitDataset groups by id when there is no family', async () => {
  const { splitDataset } = await load('eval/data-tools/split.mjs')
  const emails = corpus(10, 1).map(({ family, ...e }) => e)
  const s = await splitDataset(emails, { sizes: { dev: 5, val: 2, test: 3 }, seed: 9 })
  assert.deepEqual([s.dev.length, s.val.length, s.test.length], [5, 2, 3])
})

test('splitDataset errors when the sizes cannot fit', async () => {
  const { splitDataset } = await load('eval/data-tools/split.mjs')
  const emails = corpus() // 30 emails in 10 families of 3
  await expectError(() => splitDataset(emails, { sizes: { dev: 20, val: 10, test: 10 }, seed: 1 }), 'sizes exceed the corpus')
  await expectError(() => splitDataset(emails, { sizes: { dev: 14, val: 7, test: 9 }, seed: 1 }), 'family granularity (3) makes 14 impossible')
  await expectError(() => splitDataset([], { sizes: { dev: 1, val: 1, test: 1 }, seed: 1 }), 'empty corpus')
})
