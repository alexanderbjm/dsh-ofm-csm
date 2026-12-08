// Tests payload/ofm-extras against a fake OFM web API. No dsh install needed:
// dsh provides @deepseek-ai/schemastery at runtime, so a tiny stand-in is written next to a copy of the plugin.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const box = fs.mkdtempSync(path.join(os.tmpdir(), 'ofmx-plugin-'))
const stub = path.join(box, 'node_modules', '@deepseek-ai', 'schemastery')
fs.mkdirSync(stub, { recursive: true })
fs.writeFileSync(path.join(stub, 'package.json'), '{"name":"@deepseek-ai/schemastery","type":"module","main":"index.js"}')
fs.writeFileSync(path.join(stub, 'index.js'), 'const s = new Proxy(() => s, { get: () => s, apply: () => s }); export default s\n')
fs.copyFileSync(path.join(ROOT, 'payload', 'ofm-extras', 'index.js'), path.join(box, 'plugin.mjs'))
for (const file of ['nonstop.js', 'usage.js']) fs.copyFileSync(path.join(ROOT, 'payload', 'ofm-extras', file), path.join(box, file))
const mod = await import(pathToFileURL(path.join(box, 'plugin.mjs')))

// ── fake OFM ─────────────────────────────────────────────────────────────────
const posts = []
let gate = { ok: true }
let lockOnBench = false // a free-lane test answers 429 and locks the lane
const FREE = new Set(['short', 'lane1'])
const summary = () => ({
  version: 't', laneGate: gate, catalog: [{ id: 'good' }, { id: 'short' }, { id: 'bad' }, { id: 'lane1' }, { id: 'combo:x' }],
  freeLane: { maxTries: 3, exits: [{ label: 'http://host:8080', pool: false }] },
  settings: { egress: { enabled: false, mode: 'subscription', hasUrl: true, urlLabel: 'https://sub.example' }, combos: [] },
})
// OFM's route handler as the web server holds it: (req, res, peer), JSON in and out, owner peers only.
const ownerPeer = { principal: { kind: 'owner' }, signal: new AbortController().signal }
async function ofmHandler(req, res, peer) {
  const route = req.url.replace('/api/our-free-model', '')
  const reply = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)) }
  if (peer !== ownerPeer) return reply(401, { error: 'unauthorized' })
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined
  assert.equal(req.method, body ? 'POST' : 'GET')
  if (body) posts.push([route, body])
  if (route === '/bench') {
    if (lockOnBench && FREE.has(body.model)) { gate = { ok: false, state: 'quota' }; return reply(429, { error: 'free lane quota' }) }
    if (lockOnBench) await new Promise(resolve => setTimeout(resolve, 50)) // other channels answer later than the 429
    if (body.model === 'bad') return reply(502, { error: 'connect ETIMEDOUT' })
    return reply(200, { ok: true, latencyMs: 1500, text: body.model === 'short' ? 'OK' : 'Grilled Pineapple: 1. Slice. 2. Brush with honey. 3. Grill.' })
  }
  if (route === '/summary') return reply(200, summary())
  if (route === '/combos') return reply(200, { combos: [{ id: 'combo:x', enabled: true, strategy: 'fallback', models: ['good', 'bad'] }], models: [{ id: 'short', channel: 'free' }, { id: 'lane1', channel: 'free' }, { id: 'good', channel: 'kilo' }] })
  if (route === '/lane/clear') return reply(200, { cleared: true })
  return reply(200, route === '/token-saver' ? { prompts: {} } : {})
}

// ── fake Harness host (web: no TUI services) ─────────────────────────────────
let listed = [{ id: 'good', description: '● ready (2m ago) · free lane' }, { id: 'bad', description: '◐ hit limit, back ~19:00' }, { id: 'new', description: 'free lane' }]
let command
const scoped = { effect: f => f(), commands: { register: c => (command = c) } }
const ctx = {
  webServer: {
    getOrigin: () => 'http://127.0.0.1:1',
    match: pathname => pathname.startsWith('/api/our-free-model/') ? { kind: 'prefix', path: '/api/our-free-model', handler: ofmHandler } : undefined,
  },
  logger: { info() {}, warn() {} }, effect() {}, on() {}, inject: (keys, f) => f(scoped),
  get: name => name === 'connection' ? { createPeer: ({ principal }) => (assert.equal(principal.kind, 'owner'), ownerPeer) }
    : name === 'llm' ? { listModels: provider => (assert.equal(provider, 'our-free-model'), listed) }
    : undefined,
}
assert.deepEqual(mod.inject, ['webServer'], 'needs only the web server')
mod.apply(ctx, { autoSwitch: true, autoSwitchWaitSeconds: 60, autoUnlockMinutes: 10 })
assert.equal(command.name, 'ofm')
const run = async input => command.handler({ rawInput: input })
const posted = route => posts.find(([r]) => r === route)?.[1]

// /ofm status: lane, auto-unlock, combos, auto-switch state.
const status = (await run('status')).text
assert.match(status, /^Our Free Model t\n/)
assert.match(status, /auto-unlock: every 10 min/)
assert.match(status, /auto-switch: on, no switch yet/)

// /ofm models lists the ready label of every model (the web picker shows names only).
assert.deepEqual((await run('models')).text.split('\n'), ['good  ● ready (2m ago)', 'bad   ◐ hit limit, back ~19:00', 'new   ? untested'])

// /ofm unlock clears the lane breaker; /ofm combos lists chains; unknown sub-commands show usage.
assert.match((await run('unlock')).text, /breaker cleared: true/)
assert.ok(posted('/lane/clear'))
assert.match((await run('combos')).text, /● combo:x {2}fallback: good → bad/)
assert.equal((await run('nope')).kind, 'error')

// /ofm test: default prompt, combos skipped, short answers flagged, failures listed.
listed = []
posts.length = 0
const all = (await run('test')).text
assert.equal(posts.filter(([r]) => r === '/bench').length, 4)
assert.ok(posts.every(([r, b]) => r !== '/bench' || /pineapple/.test(b.prompt)))
assert.match(all, /^prompt: ".*pineapple.*"\n2\/4 answered properly, 1 too short, 1 failed/)
posts.length = 0
await run('test good Write a haiku')
assert.deepEqual(posted('/bench'), { model: 'good', prompt: 'Write a haiku' })

// "all" skips what is known to be out: a "◐ hit limit" model, and free-lane models while the lane is locked.
listed = [{ id: 'good', description: '● ready (2m ago)' }, { id: 'bad', description: '◐ hit limit, back ~19:00' }]
gate = { ok: false, state: 'quota', retryAt: Date.now() + 60_000 }
posts.length = 0
const locked = (await run('test')).text
assert.deepEqual(posts.filter(([r]) => r === '/bench').map(([, b]) => b.model), ['good'], 'only the Kilo model that is not known to be out')
assert.match(locked, /– bad {2}skipped: ◐ hit limit/)
assert.match(locked, /– short {2}skipped: free lane locked/)
assert.match(locked, /– lane1 {2}skipped: free lane locked/)
assert.match(locked, /1\/1 answered properly; 3 skipped/)
assert.match(locked, /Free lane is locked: .*429/)
// A model named on its own is still tested, locked or not; a non-free-lane test leaves out the lane note.
assert.doesNotMatch((await run('test good')).text, /Free lane is locked/)
posts.length = 0
await run('test short')
assert.equal(posted('/bench').model, 'short')

// A free-lane failure that locks the lane stops the rest of the lane in the same run.
listed = []
gate = { ok: true }
lockOnBench = true
posts.length = 0
const tripped = (await run('test')).text
const benched = posts.filter(([r]) => r === '/bench').map(([, b]) => b.model)
assert.ok(!(benched.includes('short') && benched.includes('lane1')), `after the lane locks, the other free-lane model is skipped (tested: ${benched})`)
assert.match(tripped, /skipped: free lane locked/)

fs.rmSync(box, { recursive: true, force: true })
console.log('PLUGIN TEST PASSED')
process.exit(0) // the plugin's auto-unlock timer would keep node alive
