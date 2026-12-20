// Deterministic grouped split. Groups by family (or id), merges near-duplicate clusters.
import { findDuplicates } from './dedupe.mjs';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function splitDataset(emails, { sizes, seed = 1, threshold = 0.8 } = {}) {
  if (!sizes) throw new Error('sizes {dev,val,test} is required');
  const names = ['dev', 'val', 'test'];
  for (const k of names) if (!Number.isInteger(sizes[k]) || sizes[k] < 0) throw new Error(`sizes.${k} must be a non-negative integer`);
  const total = sizes.dev + sizes.val + sizes.test;
  if (total !== emails.length) {
    throw new Error(`sizes sum to ${total} but there are ${emails.length} emails; every email must land in exactly one split`);
  }
  // union-find over group keys
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };
  const keyOf = (e) => (typeof e.family === 'string' && e.family ? `f:${e.family}` : `i:${e.id}`);
  const idKey = new Map();
  for (const e of emails) {
    const k = keyOf(e);
    if (idKey.has(e.id)) throw new Error(`duplicate id ${e.id}`);
    idKey.set(e.id, k);
    if (!parent.has(k)) parent.set(k, k);
  }
  for (const p of findDuplicates(emails, { threshold })) union(idKey.get(p.a), idKey.get(p.b));

  const groups = new Map();
  for (const e of emails) {
    const r = find(idKey.get(e.id));
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(e.id);
  }
  // Stable order before shuffling so the result is independent of input order.
  const list = [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, ids]) => ids.sort());
  const rand = mulberry32(seed);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  // Largest groups first (stable sort keeps shuffled order among ties), placed into the split with the most room.
  list.sort((a, b) => b.length - a.length);
  const out = { dev: [], val: [], test: [] };
  const room = { ...sizes };
  for (const g of list) {
    const cands = names.filter((k) => room[k] >= g.length).sort((a, b) => room[b] - room[a]);
    if (!cands.length) {
      throw new Error(`cannot fit a group of ${g.length} records (${g.slice(0, 3).join(', ')}${g.length > 3 ? ', ...' : ''}) into remaining room dev=${room.dev} val=${room.val} test=${room.test}; adjust sizes`);
    }
    out[cands[0]].push(...g);
    room[cands[0]] -= g.length;
  }
  for (const k of names) out[k].sort();
  return out;
}
