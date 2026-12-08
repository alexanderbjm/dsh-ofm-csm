// node --test nonstop.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { installNonstop } from '../payload/ofm-extras/nonstop.js'

// Cordis-like bus: one list per event, prepend = unshift, waterfall runs outermost-first.
function bus() {
  const hooks = {}
  const lines = []
  return {
    lines,
    logger: { info: line => lines.push(line), warn: line => lines.push(line) },
    on(name, cb, options) { (hooks[name] ??= [])[options?.prepend ? 'unshift' : 'push'](cb) },
    waterfall(name, payload, inner) {
      const cbs = [...(hooks[name] ?? [])]
      const next = () => (cbs.shift() ?? inner)(payload, next)
      return next()
    },
  }
}
const label = { stale: '○ worked 9h ago · text input', back: '? limit hit 2h ago, may be back · text input', failed: '✗ failed 2m ago · text input', ready: '● ready · text input', limited: '◐ hit limit at 10:00 · text input', untested: '? untested · text input' }
const llmOf = table => ({ listModels: async () => Object.entries(table).map(([id, state]) => ({ id, description: label[state] })) })
const agentOn = route => ({ session: { requestHeader: () => ({ config: route }) } })
const OFM = 'our-free-model'
const error = (ctx, agent, failure, { step = 1, signal = new AbortController().signal, inner = async () => undefined } = {}) =>
  ctx.waterfall('agent/request-error', { agent, turn: 1, step, provider: OFM, failure, signal }, inner)
const request = (ctx, agent, pinned) => ctx.waterfall('agent/request', { agent, turn: 1, step: 1 }, async () => ({ ...pinned, reasoningEffort: 'high' }))

test('a stopped model switches to the first ● ready one and the retried request uses it', async () => {
  const ctx = bus()
  const { log } = installNonstop(ctx, { llm: llmOf({ dead: 'limited', a: 'ready', b: 'ready' }), waitMs: 10 })
  const agent = agentOn({ provider: OFM, model: 'a' })
  assert.deepEqual(await error(ctx, agent, { code: 'RATE_LIMIT', message: 'Free usage limit reached' }), { kind: 'retry' })
  assert.equal(log[0].from, `${OFM}/a`)
  assert.equal(log[0].to, `${OFM}/b`, 'skips the model that just failed and every model not ● ready')
  const routed = await request(ctx, agent, { provider: OFM, model: 'a' })
  assert.deepEqual([routed.model, routed.reasoningEffort], ['b', undefined], 'route replaced, old effort dropped')
})

test('each ready model gets one try per step, then it waits and retries instead of stopping', async () => {
  const ctx = bus()
  const { log } = installNonstop(ctx, { llm: llmOf({ a: 'ready', b: 'ready' }), waitMs: 30 })
  const agent = agentOn({ provider: OFM, model: 'a' })
  await error(ctx, agent, { code: 'SERVER', message: 'chain exhausted' }) // a -> b
  agent.session.requestHeader = () => ({ config: { provider: OFM, model: 'b' } })
  const started = Date.now()
  assert.deepEqual(await error(ctx, agent, { code: 'SERVER', message: 'chain exhausted' }), { kind: 'retry' })
  assert.ok(Date.now() - started >= 25, 'waited before trying again')
  assert.equal(log[0].to, `${OFM}/a`, 'after the wait the earlier model is tried again')
})

test('nothing usable (all limited): waits, re-checks, then retries; never returns a failure', async () => {
  const ctx = bus()
  const { log } = installNonstop(ctx, { llm: llmOf({ a: 'limited', b: 'limited' }), waitMs: 20 })
  const agent = agentOn({ provider: OFM, model: 'a' })
  for (let round = 0; round < 3; round++) assert.deepEqual(await error(ctx, agent, { code: 'RATE_LIMIT', message: '429' }), { kind: 'retry' })
  assert.match(log[0].note, /no untried ● ready model among \d+ listed; retrying/)
  assert.ok(log.some(entry => /waiting/.test(entry.note ?? '')))
})

test('a model that turns ● ready during the wait is picked up', async () => {
  const ctx = bus()
  const table = { a: 'limited', b: 'limited' }
  const { log } = installNonstop(ctx, { llm: llmOf(table), waitMs: 40 })
  setTimeout(() => { table.b = 'ready' }, 10)
  assert.deepEqual(await error(ctx, agentOn({ provider: OFM, model: 'a' }), { code: 'RATE_LIMIT', message: '429' }), { kind: 'retry' })
  assert.equal(log[0].to, `${OFM}/b`)
})

test('Esc during the wait ends it with the original failure', async () => {
  const ctx = bus()
  installNonstop(ctx, { llm: llmOf({ a: 'limited' }), waitMs: 5_000 })
  const abort = new AbortController()
  setTimeout(() => abort.abort(), 20)
  assert.equal(await error(ctx, agentOn({ provider: OFM, model: 'a' }), { code: 'RATE_LIMIT', message: '429' }, { signal: abort.signal }), undefined)
})

test('llm-retry decisions and non-stops pass through untouched', async () => {
  const ctx = bus()
  const { log } = installNonstop(ctx, { llm: llmOf({ b: 'ready' }), waitMs: 10 })
  const agent = agentOn({ provider: OFM, model: 'a' })
  const retried = await error(ctx, agent, { code: 'TRANSPORT', message: 'x' }, { inner: async () => ({ kind: 'retry', by: 'llm-retry' }) })
  assert.equal(retried.by, 'llm-retry')
  assert.equal(await error(ctx, agent, { code: 'CONTEXT_WINDOW_EXCEEDED', message: 'x' }), undefined)
  assert.equal(log.length, 0)
})

test('a later /model pick wins over the auto-switch', async () => {
  const ctx = bus()
  installNonstop(ctx, { llm: llmOf({ b: 'ready' }), waitMs: 10 })
  const agent = agentOn({ provider: OFM, model: 'a' })
  await error(ctx, agent, { code: 'RATE_LIMIT', message: '429' })
  assert.equal((await request(ctx, agent, { provider: OFM, model: 'a' })).model, 'b')
  assert.equal((await request(ctx, agent, { provider: 'other', model: 'c' })).model, 'c')
  assert.equal((await request(ctx, agent, { provider: OFM, model: 'a' })).model, 'a', 'override dropped for good')
})

test('stale "back to the stopped model" notices are replaced by one auto-switch notice', async () => {
  const ctx = bus()
  installNonstop(ctx, { llm: llmOf({ b: 'ready' }), waitMs: 10, notice: (from, to) => ({ source: { kind: 'model-selection', summary: `${from} → ${to}` } }) })
  const agent = agentOn({ provider: OFM, model: 'a' })
  await error(ctx, agent, { code: 'RATE_LIMIT', message: '429' })
  const stale = { source: { kind: 'model-selection', summary: 'b → a' } }
  const tool = { source: { kind: 'tool' } }
  const step = () => ctx.waterfall('agent/pre-step', { agent, messages: [], step: 2 }, async () => ({ kind: 'continue', messages: [tool, stale] }))
  assert.deepEqual((await step()).messages.map(m => m.source.summary ?? m.source.kind), ['tool', `${OFM}/a → ${OFM}/b`])
  assert.deepEqual((await step()).messages.map(m => m.source.summary ?? m.source.kind), ['tool'], 'notice only once')
})

test('Auto-switch off in /settings: the failure goes back to dsh untouched; on again: it switches', async () => {
  const ctx = bus()
  let on = false
  const { log } = installNonstop(ctx, { llm: llmOf({ a: 'ready', b: 'ready' }), waitMs: () => 10, enabled: () => on })
  const agent = agentOn({ provider: OFM, model: 'a' })
  const failed = { kind: 'fail' }
  assert.deepEqual(await error(ctx, agent, { code: 'RATE_LIMIT', message: 'limit' }, { inner: async () => failed }), failed)
  assert.equal(log.length, 0)
  on = true
  assert.deepEqual(await error(ctx, agent, { code: 'RATE_LIMIT', message: 'limit' }, { step: 2 }), { kind: 'retry' })
  assert.equal(log[0].to, `${OFM}/b`)
})

test('after a long break nothing is fresh: it still switches to a model that worked before, ready ones first', async () => {
  const ctx = bus()
  const { log } = installNonstop(ctx, { llm: llmOf({ a: 'limited', x: 'failed', s: 'stale', u: 'untested' }), waitMs: 5_000 })
  const agent = agentOn({ provider: OFM, model: 'a' })
  assert.deepEqual(await error(ctx, agent, { code: 'RATE_LIMIT', message: '429' }), { kind: 'retry' })
  assert.equal(log[0].to, `${OFM}/s`, 'no 60 s wait, no retry of the limited model, never the failed one')
  const ctx2 = bus()
  const { log: log2 } = installNonstop(ctx2, { llm: llmOf({ a: 'limited', s: 'stale', r: 'ready', b: 'back' }), waitMs: 5_000 })
  await error(ctx2, agentOn({ provider: OFM, model: 'a' }), { code: 'RATE_LIMIT', message: '429' })
  assert.equal(log2[0].to, `${OFM}/r`, 'a fresh ● ready model beats an old one')
})