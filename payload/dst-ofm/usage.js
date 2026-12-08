// /ofm usage: every Our Free Model request this dst has made, all sessions combined
// (OFM's own /stats; it keeps 120 days).

const n = v => Number(v) || 0
export const fmt = v => {
  v = n(v)
  return v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(Math.round(v))
}
const pct = (part, all) => (all > 0 ? `${Math.round((100 * part) / all)}%` : '-')
const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** stats = OFM GET /stats, savings = token saver summary text (optional). */
export function formatUsage(stats, savings = '', now = new Date()) {
  const models = (stats?.models ?? []).map(m => ({ ...m, tokens: n(m.input) + n(m.output) + n(m.reasoning) }))
  const sum = key => models.reduce((total, m) => total + n(m[key]), 0)
  const days = stats?.days ?? []
  const today = localDay(now)
  const weekAgo = localDay(new Date(now.getTime() - 6 * 86400000))
  const dayTotal = from => days.filter(d => d.day >= from && d.day <= today).reduce((t, d) => t + n(d.total), 0)
  const requests = n(stats?.requests), failed = n(stats?.requestFailures)
  const turns = n(stats?.turns), failedTurns = n(stats?.failedTurns)
  const top = models.filter(m => m.tokens > 0 || n(m.calls) > 0).sort((a, b) => b.tokens - a.tokens || n(b.calls) - n(a.calls))
  const width = Math.min(34, Math.max(5, ...top.slice(0, 12).map(m => String(m.model).length)))
  return [
    `Our Free Model usage, all sessions combined (since ${days[0]?.day ?? 'no data yet'})`,
    `tokens: ${fmt(sum('tokens'))} total = ${fmt(sum('input'))} in + ${fmt(sum('output'))} out + ${fmt(sum('reasoning'))} reasoning; ${fmt(sum('cacheRead'))} read from cache`,
    `today: ${fmt(dayTotal(today))} tokens; last 7 days: ${fmt(dayTotal(weekAgo))}`,
    `requests: ${requests} (${failed} failed, ${pct(failed, requests)}); turns: ${turns} (${failedTurns} failed, ${pct(failedTurns, turns)})`,
    ...(savings ? [savings] : []),
    '',
    `${'model'.padEnd(width)}  ${'tokens'.padStart(7)}  ${'calls'.padStart(5)}  failed`,
    ...top.slice(0, 12).map(m => `${String(m.model).slice(0, width).padEnd(width)}  ${fmt(m.tokens).padStart(7)}  ${String(n(m.calls)).padStart(5)}  ${pct(n(m.failed), n(m.calls))}`),
    ...(top.length > 12 ? [`… ${top.length - 12} more models`] : []),
  ].join('\n')
}

/** The status bar cell (max 32 cells) and its hover line. */
export function usageBar(stats, now = new Date()) {
  const models = stats?.models ?? []
  const total = models.reduce((t, m) => t + n(m.input) + n(m.output) + n(m.reasoning), 0)
  const today = (stats?.days ?? []).find(d => d.day === localDay(now))
  const requests = n(stats?.requests)
  return {
    text: `OFM ${fmt(n(today?.total))} today · ${fmt(total)}`,
    detail: `Our Free Model, all sessions: ${fmt(n(today?.total))} tokens today, ${fmt(total)} since ${stats?.days?.[0]?.day ?? '-'}; ${requests} requests, ${pct(n(stats?.requestFailures), requests)} failed. /ofm usage for the full list`,
  }
}
