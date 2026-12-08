// Tests payload/dst-ofm against a fake OFM web API. No dsh install needed:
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
fs.copyFileSync(path.join(ROOT, 'payload', 'dst-ofm', 'index.js'), path.join(box, 'plugin.mjs'))
for (const file of ['nonstop.js', 'usage.js']) fs.copyFileSync(path.join(ROOT, 'payload', 'dst-ofm', file), path.join(box, file))
const mod = await import(pathToFileURL(path.join(box, 'plugin.mjs')))

// ── fake OFM ─────────────────────────────────────────────────────────────────
const posts = []
let gate = { ok: true }
const summary = () => ({
  version: 't', laneGate: gate, catalog: [{ id: 'good' }, { id: 'short' }, { id: 'bad' }, { id: 'combo:x' }],
  freeLane: { maxTries: 3, exits: [{ label: 'http://host:8080', pool: false }] },
  settings: { egress: { enabled: false, mode: 'subscription', hasUrl: true, urlLabel: 'https://sub.example' }, combos: [] },
})
globalThis.fetch = async (url, init = {}) => {
  const route = new URL(url).pathname.replace('/api/our-free-model', '')
  const body = init.body ? JSON.parse(init.body) : undefined
  const reply = (status, data) => ({ ok: status < 300, status, json: async () => data })
  if (body) posts.push([route, body])
  if (route === '/settings' && body.freeLane?.proxies?.includes('bad-address')) return reply(400, { error: 'invalid proxy address' })
  if (route === '/bench') {
    if (body.model === 'bad') return reply(502, { error: 'connect ETIMEDOUT' })
    return reply(200, { ok: true, latencyMs: 1500, text: body.model === 'short' ? 'OK' : 'Grilled Pineapple: 1. Slice. 2. Brush with honey. 3. Grill.' })
  }
  if (route === '/summary') return reply(200, summary())
  return reply(200, route === '/token-saver' ? { prompts: {} } : {})
}

// ── fake dsh host ────────────────────────────────────────────────────────────
let section, command, onUpdate
const unset = []
const scoped = { effect: f => f(), tuiSettingsSections: { register: s => (section = s) }, commands: { register: c => (command = c) } }
const ctx = {
  webServer: { getOrigin: () => 'http://127.0.0.1:1' },
  settings: { mutate: async (ns, ops) => unset.push(...ops.map(op => op.path[0])) },
  logger: { info() {}, warn() {} }, effect() {}, on: (event, f) => (onUpdate = f), inject: (keys, f) => f(scoped),
}
const config = {}
mod.apply(ctx, config)
const settle = () => new Promise(resolve => setTimeout(resolve, 30))
await settle()
const save = async values => {
  posts.length = 0; unset.length = 0
  for (const key of Object.keys(config)) delete config[key]
  Object.assign(config, values)
  onUpdate(Object.keys(values).map(key => [key]))
  await settle()
}
const posted = route => posts.find(([r]) => r === route)?.[1]
const field = key => section.fields.find(f => f.path[0] === key)

// The proxy list is split, the legacy single field emptied, the lane unlocked, the draft removed.
await save({ proxies: 'socks5://u:p@h:1,  http://h2:2#pool' })
assert.deepEqual(posted('/settings'), { freeLane: { proxies: ['socks5://u:p@h:1', 'http://h2:2#pool'], proxyUrl: '' } })
assert.ok(posted('/lane/clear'), 'a new exit unlocks the lane')
assert.deepEqual(unset, ['proxies'], 'the typed address does not stay in the profile')

// "none" empties the pool instead of sending the word as an address; tries merge into the same object.
await save({ proxies: 'none', maxTries: 5 })
assert.deepEqual(posted('/settings'), { freeLane: { maxTries: 5, proxies: [], proxyUrl: '' } })

// Outlet fields merge into one egress update.
await save({ outletEnabled: true, outletUrl: ' socks5://o:9 ' })
assert.deepEqual(posted('/settings'), { egress: { enabled: true, url: 'socks5://o:9' } })

// A setting that is not an exit does not touch the lane lock.
await save({ tokenSaver: true })
assert.ok(!posted('/lane/clear'))

// A refused address is reported and still removed from the profile (it can hold a password).
await save({ proxies: 'bad-address' })
assert.ok(!posted('/lane/clear')); assert.deepEqual(unset, ['proxies'])
assert.match((await command.handler({ rawInput: 'status' })).text, /last settings error: .*invalid proxy address/)

// Masked display: leaving it writes nothing; an address equal to the mask (no login) still saves.
assert.equal(field('proxies').format(), 'current: http://host:8080')
assert.deepEqual(field('proxies').parse('current: http://host:8080'), { kind: 'clear' })
assert.deepEqual(field('proxies').parse('  '), { kind: 'clear' })
assert.deepEqual(field('proxies').parse('http://host:8080'), { kind: 'set', value: 'http://host:8080' })
assert.equal(field('outletUrl').format('https://secret.example/token'), 'current: https://sub.example', 'typed URL never shown')

// /ofm test: default prompt, combos skipped, short answers flagged, failures listed.
posts.length = 0
const all = (await command.handler({ rawInput: 'test' })).text
assert.equal(posts.filter(([r]) => r === '/bench').length, 3)
assert.ok(posts.every(([r, b]) => r !== '/bench' || /pineapple/.test(b.prompt)))
assert.match(all, /^prompt: ".*pineapple.*"\n1\/3 answered properly, 1 too short, 1 failed/)
posts.length = 0
await command.handler({ rawInput: 'test good Write a haiku' })
assert.deepEqual(posted('/bench'), { model: 'good', prompt: 'Write a haiku' })

fs.rmSync(box, { recursive: true, force: true })
console.log('DST-OFM TEST PASSED')
process.exit(0) // the plugin's auto-unlock timer would keep node alive
