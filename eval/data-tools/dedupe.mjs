// Near-duplicate detection: 5-gram character shingles + Jaccard. O(n^2), fine for a few hundred records.
import { createHash } from 'node:crypto';

export function normalize(text) {
  return String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[0-9]/g, '0');
}

function shingles(s, n = 5) {
  const set = new Set();
  if (s.length <= n) { set.add(s); return set; }
  for (let i = 0; i <= s.length - n; i++) set.add(s.slice(i, i + n));
  return set;
}

function jaccard(a, b) {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) if (big.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export function findDuplicates(emails, { threshold = 0.8 } = {}) {
  const items = emails.map((e) => {
    const norm = normalize(e.body);
    return { id: e.id, norm, hash: createHash('sha256').update(norm).digest('hex'), sh: shingles(norm) };
  });
  const pairs = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const x = items[i], y = items[j];
      if (x.hash === y.hash) { pairs.push({ a: x.id, b: y.id, similarity: 1, kind: 'exact' }); continue; }
      const sim = jaccard(x.sh, y.sh);
      if (sim >= threshold) pairs.push({ a: x.id, b: y.id, similarity: Math.round(sim * 10000) / 10000, kind: 'near' });
    }
  }
  return pairs;
}
