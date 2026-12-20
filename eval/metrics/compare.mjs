// reports: { deterministic: report, model: report, ... } or [{mode, ...report}]. Deltas are vs 'deterministic'.
const KEYS = ['accuracy', 'macro_f1', 'scam_recall', 'compensation_accuracy', 'deliverable_accuracy',
  'evidence_validity', 'unsupported_commitment_rate', 'error_rate']
export function compareModes(reports) {
  const entries = Array.isArray(reports) ? reports.map(r => [r.mode, r]) : Object.entries(reports ?? {})
  const flat = r => ({ n: r.n, ...Object.fromEntries(KEYS.map(k => [k, r[k]])), cost_total: r.cost_usd?.total ?? 0, latency_p95: r.latency_ms?.p95 ?? 0 })
  const base = entries.find(([m]) => m === 'deterministic')?.[1]
  const baseFlat = base && flat(base)
  return entries.map(([mode, r]) => {
    const row = flat(r)
    const deltas = Object.fromEntries(Object.keys(row).filter(k => k !== 'n').map(k =>
      [k, baseFlat && row[k] != null && baseFlat[k] != null ? Math.round((row[k] - baseFlat[k]) * 1e6) / 1e6 : null]))
    return { mode, ...row, deltas }
  })
}
