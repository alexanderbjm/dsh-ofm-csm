// node --test usage.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { formatUsage, fmt } from '../payload/dst-ofm/usage.js'

test('fmt', () => {
  assert.deepEqual([fmt(950), fmt(1500), fmt(2_500_000), fmt(3_210_000_000)], ['950', '1.5K', '2.5M', '3.21B'])
})

test('totals, today, 7 days, top models by tokens', () => {
  const stats = {
    requests: 10, requestFailures: 2, turns: 8, failedTurns: 1,
    days: [{ day: '2026-11-01', total: 1000 }, { day: '2026-12-02', total: 200 }, { day: '2026-12-07', total: 50 }],
    models: [
      { model: 'small', input: 10, output: 5, reasoning: 0, cacheRead: 0, calls: 4, failed: 4 },
      { model: 'big', input: 1000, output: 200, reasoning: 50, cacheRead: 3000, calls: 6, failed: 0 },
      { model: 'unused', calls: 0 },
    ],
  }
  const out = formatUsage(stats, 'saved 5%', new Date(2026, 11, 7, 12))
  assert.match(out, /since 2026-11-01/)
  assert.match(out, /tokens: 1\.3K total = 1\.0K in \+ 205 out \+ 50 reasoning; 3\.0K read from cache/)
  assert.match(out, /today: 50 tokens; last 7 days: 250/)
  assert.match(out, /requests: 10 \(2 failed, 20%\); turns: 8 \(1 failed, 13%\)/)
  assert.match(out, /saved 5%/)
  const rows = out.split('\n').slice(-2)
  assert.match(rows[0], /^big\s+1\.3K\s+6\s+0%$/)
  assert.match(rows[1], /^small\s+15\s+4\s+100%$/)
  assert.doesNotMatch(out, /unused/)
})

test('no data yet', () => {
  assert.match(formatUsage({}), /no data yet/)
})

test('status bar cell fits 32 cells and names today and the total', async () => {
  const { usageBar } = await import('../payload/dst-ofm/usage.js')
  const bar = usageBar({ requests: 4, requestFailures: 1, days: [{ day: '2026-11-01', total: 9 }, { day: '2026-12-07', total: 2_200_000 }],
    models: [{ input: 15_000_000, output: 400_000, reasoning: 0 }] }, new Date(2026, 11, 7, 9))
  assert.equal(bar.text, 'OFM 2.2M today · 15.4M')
  assert.ok(bar.text.length <= 32)
  assert.match(bar.detail, /since 2026-11-01; 4 requests, 25% failed/)
  assert.equal(usageBar({}).text, 'OFM 0 today · 0')
})
