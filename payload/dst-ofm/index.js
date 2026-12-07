// dst-ofm: Our Free Model settings and actions inside dst (dsh-tui).
// OFM keeps its settings in memory and exposes them only through its web API, which dst's own
// loopback web server already mounts; editing settings.json from outside would be overwritten.
// This plugin talks to that live API, so changes apply to the running dst at once.
import { AsyncResource } from 'node:async_hooks'
import Schema from '@deepseek-ai/schemastery'

export const name = 'dst-ofm'
export const inject = ['webServer', 'settings']

const NS = 'dst-ofm' // the entry id from this package's cordis.patch.yml
const CAVEMAN = ['off', 'lite', 'full', 'ultra', 'wenyan-lite', 'wenyan', 'wenyan-ultra']
const PONYTAIL = ['off', 'lite', 'full', 'ultra']
const OUTLET_MODES = ['subscription', 'client']
// Typed in place of an address to remove it ('' already means "leave as is").
const NONE = /^(none|-)$/i
const MASK_PREFIX = 'current: '

// Fields are volatile so /settings can edit them live. Config is only a write channel: saved values are pushed to OFM, then cleared again, so the
// screen always shows OFM's live values and a stale value can never be pushed back later.
export const Config = Schema.object({
  maxTries: Schema.natural().min(1).max(8).volatile(),
  probeIntervalMinutes: Schema.natural().volatile(),
  defaultMaxTokens: Schema.natural().volatile(),
  exposeRegionModels: Schema.boolean().volatile(),
  tokenSaver: Schema.boolean().volatile(),
  rtk: Schema.boolean().volatile(),
  caveman: Schema.union(CAVEMAN).volatile(),
  ponytail: Schema.union(PONYTAIL).volatile(),
  localOptimize: Schema.boolean().volatile(),
  forward: Schema.boolean().volatile(),
  forwardPort: Schema.natural().max(65535).volatile(),
  // Exit routes: the free lane's proxy pool and the global outlet (OFM's egress).
  proxies: Schema.string().volatile(),
  outletEnabled: Schema.boolean().volatile(),
  outletMode: Schema.union(OUTLET_MODES).volatile(),
  outletUrl: Schema.string().volatile(),
  // dst-ofm's own setting, kept in config (not pushed to OFM): 0 turns auto-unlock off.
  autoUnlockMinutes: Schema.natural().max(240).volatile(),
})

const AUTO_UNLOCK_DEFAULT = 10

const USAGE = 'Usage: /ofm [status | unlock | combos | test [all | <model or combo id>] [prompt]]   (settings: /settings → Our Free Model)'
const TEST_PROMPT = 'Hey! Give me a quick pineapple recipe: a name and 3 short steps.'
const TEST_PREVIEW = 220 // characters of each answer shown
const TEST_MIN_ANSWER = 40 // shorter than this is not a real answer to the test prompt
const TEST_CONCURRENCY = 3 // low on purpose: the free lane meters per IP and answers bursts with 429s

export function apply(ctx, config) {
  let live

  async function api(path, body) {
    const url = new URL(`/api/our-free-model${path}`, ctx.webServer.getOrigin())
    const res = await fetch(url, body === undefined ? {} : {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`OFM ${path}: ${data.error ?? `HTTP ${res.status}`}`)
    return data
  }

  async function refresh() {
    const [summary, tokenSaver, localOptimize] = await Promise.all([api('/summary'), api('/token-saver'), api('/local-optimize')])
    live = { summary, tokenSaver, localOptimize }
    return live
  }

  const current = {
    maxTries: () => live?.summary.freeLane?.maxTries,
    probeIntervalMinutes: () => live?.summary.settings?.probeIntervalMinutes,
    defaultMaxTokens: () => live?.summary.settings?.defaultMaxTokens,
    exposeRegionModels: () => live?.summary.settings?.exposeRegionModels,
    tokenSaver: () => live?.tokenSaver.enabled,
    rtk: () => live?.tokenSaver.rtk,
    caveman: () => live?.tokenSaver.prompts?.caveman,
    ponytail: () => live?.tokenSaver.prompts?.ponytail,
    localOptimize: () => live?.localOptimize.enabled,
    forward: () => live?.summary.settings?.forward?.enabled,
    forwardPort: () => live?.summary.settings?.forward?.port,
    // Addresses carry credentials, so the screen shows OFM's masked labels (protocol://host:port).
    proxies: () => (live?.summary.freeLane?.exits ?? []).map(exit => exit.label + (exit.pool ? '#pool' : '')).join(', '),
    outletEnabled: () => live?.summary.settings?.egress?.enabled === true,
    outletMode: () => live?.summary.settings?.egress?.mode ?? 'subscription',
    outletUrl: () => { const egress = live?.summary.settings?.egress; return egress?.hasUrl ? (egress.urlLabel || '(set)') : '' },
  }
  let lastApplyError = ''

  async function push(edits) {
    const has = key => edits[key] !== undefined && edits[key] !== null
    const settings = {}
    if (has('maxTries')) settings.freeLane = { maxTries: edits.maxTries } // OFM merges, so proxies survive
    if (has('proxies')) {
      const list = NONE.test(edits.proxies.trim()) ? [] : edits.proxies.split(/[\s,]+/).filter(Boolean)
      settings.freeLane = { ...settings.freeLane, proxies: list, proxyUrl: '' } // the legacy single field would refill an emptied pool
    }
    if (has('outletEnabled') || has('outletMode') || has('outletUrl')) {
      settings.egress = {
        ...(has('outletEnabled') ? { enabled: edits.outletEnabled } : {}),
        ...(has('outletMode') ? { mode: edits.outletMode } : {}),
        ...(has('outletUrl') ? { url: NONE.test(edits.outletUrl.trim()) ? '' : edits.outletUrl.trim() } : {}),
      }
    }
    for (const key of ['probeIntervalMinutes', 'defaultMaxTokens', 'exposeRegionModels']) if (has(key)) settings[key] = edits[key]
    if (has('forward') || has('forwardPort')) {
      settings.forward = { ...(has('forward') ? { enabled: edits.forward } : {}), ...(has('forwardPort') ? { port: edits.forwardPort } : {}) }
    }
    const saver = {}
    if (has('tokenSaver')) saver.enabled = edits.tokenSaver
    if (has('rtk')) saver.rtk = edits.rtk
    if (has('caveman') || has('ponytail')) {
      saver.prompts = { ...live?.tokenSaver.prompts, ...(has('caveman') ? { caveman: edits.caveman } : {}), ...(has('ponytail') ? { ponytail: edits.ponytail } : {}) }
    }
    if (Object.keys(settings).length) await api('/settings', settings)
    if (Object.keys(saver).length) await api('/token-saver', { ...live?.tokenSaver, ...saver })
    if (has('localOptimize')) await api('/local-optimize', { ...live?.localOptimize, enabled: edits.localOptimize })
    // A new exit is a new IP: drop the quota lock and cooldowns so the next turn tries it (as the web page does).
    if (settings.egress || has('proxies')) await api('/lane/clear', {})
  }

  // Volatile fields arrive as live references; a save in /settings updates them in place.
  const read = key => {
    const value = config?.[key]
    return value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value
  }
  const pendingOf = keys => Object.fromEntries(keys.map(key => [key, read(key)]).filter(([, value]) => value !== undefined && value !== null))

  const clear = keys => ctx.settings.mutate(NS, keys.map(key => ({ op: 'unset', path: [key] })))
  // A save from /settings fires its update inside dsh's config transaction, and writing the
  // profile from there fails ("HMR transactions cannot be nested"); run in apply's context instead.
  const outside = AsyncResource.bind(task => task())

  let queue = Promise.resolve()
  const apply = keys => (queue = queue.then(async () => {
    const pending = pendingOf(keys)
    if (!Object.keys(pending).length) return
    try {
      await push(pending)
      await refresh()
      await clear(Object.keys(pending))
      lastApplyError = ''
    } catch (error) {
      lastApplyError = `${new Date().toLocaleTimeString()}: ${error.message}`
      ctx.logger.warn(`dst-ofm: could not apply settings: ${error.message}`)
      // A refused address must not linger in the profile (it can hold credentials) or show as saved.
      await clear(Object.keys(pending)).catch(() => {})
    }
  }))

  // OFM mounts its routes only once the web server is up, so the first reads may 404 briefly.
  const ready = (async () => {
    for (let attempt = 0; ; attempt++) {
      try { await refresh(); break } catch (error) {
        if (attempt >= 20) { ctx.logger.warn(`dst-ofm: OFM API unreachable: ${error.message}`); return }
        await new Promise(resolve => setTimeout(resolve, 1500))
      }
    }
    // Every save is pushed while dst runs, so a value still stored at start was already sent:
    // drop it rather than push it again over a newer change made on the OFM web page.
    const leftover = Object.keys(pendingOf(Object.keys(current)))
    if (leftover.length) await clear(leftover).catch(error => ctx.logger.warn(`dst-ofm: could not clear old edits: ${error.message}`))
  })()

  // Auto-unlock: while a quota lock is open, clear it every few minutes and send ONE test request.
  // That request takes OFM's normal path, so a success keeps the lane open and a 429 makes OFM
  // re-lock it with a fresh window: no real turn ever lands on an open-but-walled lane.
  // A 'locked' (client-gate) refusal is left alone: only an OFM update fixes that.
  const autoMinutes = () => read('autoUnlockMinutes') ?? AUTO_UNLOCK_DEFAULT
  let lastCheck = 'not run yet'
  let checking = false
  async function autoCheck() {
    if (checking) return
    checking = true
    try {
      const gate = (await refresh()).summary.laneGate
      if (gate?.ok !== false || gate.state !== 'quota') return
      const probe = (await api('/combos')).models.find(model => model.channel === 'free')
      if (!probe) return
      await api('/lane/clear', {})
      await api('/bench', { model: probe.id }).catch(() => {}) // a failure is read back from the gate below
      const after = (await refresh()).summary.laneGate
      lastCheck = `${new Date().toLocaleTimeString()}: ${after?.ok === false ? `still limited (tested ${probe.id})` : `unlocked, ${probe.id} answered`}`
      ctx.logger.info(`dst-ofm: auto-unlock ${lastCheck}`)
    } catch (error) {
      lastCheck = `${new Date().toLocaleTimeString()}: check failed: ${error.message}`
    } finally {
      checking = false
    }
  }
  let timer
  const schedule = () => {
    clearInterval(timer)
    timer = autoMinutes() > 0 ? setInterval(() => void autoCheck(), autoMinutes() * 60_000) : undefined
  }
  ctx.effect(() => () => clearInterval(timer), 'dst-ofm: auto-unlock timer')
  void ready.then(schedule)

  ctx.on('loader/volatile-update', paths => outside(() => {
    const keys = paths.map(path => path[0])
    if (keys.includes('autoUnlockMinutes')) schedule()
    void ready.then(() => apply(keys.filter(key => key in current)))
  }))

  const field = (key, label, kind, extra = {}) => ({
    path: [key], label, kind, group: extra.group, hint: extra.hint,
    ...(extra.options ? { options: extra.options.map(value => ({ value, label: value })) } : {}),
    format: value => String(value ?? current[key]() ?? ''),
  })
  // Address fields: always show the masked live value, never the typed one. The mask carries a
  // prefix no address has, so leaving it (or blank) writes nothing, while typing an address that
  // equals the mask (the same proxy without its login) still saves.
  const addressField = (key, label, extra) => ({
    path: [key], label, kind: 'text', group: 'exits', ...extra,
    format: () => { const mask = String(current[key]() ?? ''); return mask ? `${MASK_PREFIX}${mask}` : '' },
    parse: text => {
      const value = text.trim()
      return value === '' || value.startsWith(MASK_PREFIX.trim()) ? { kind: 'clear' } : { kind: 'set', value }
    },
  })

  ctx.inject(['tuiSettingsSections'], scoped => {
    scoped.effect(() => scoped.tuiSettingsSections.register({
      ns: NS,
      title: 'Our Free Model',
      page: { id: 'our-free-model', title: 'Our Free Model' },
      groups: [
        { id: 'lane', title: 'Free lane', mode: 'inline' },
        { id: 'exits', title: 'Exit IP (proxy pool and outlet)', mode: 'inline' },
        { id: 'saver', title: 'Token saver', mode: 'inline' },
        { id: 'forward', title: 'Local OpenAI-compatible port', mode: 'inline' },
      ],
      fields: [
        field('maxTries', 'Tries per request', 'number', { group: 'lane', hint: '1–8 attempts before a free-lane turn fails' }),
        field('probeIntervalMinutes', 'Availability check (minutes)', 'number', { group: 'lane' }),
        field('defaultMaxTokens', 'Default max output tokens', 'number', { group: 'lane' }),
        field('exposeRegionModels', 'Show region-limited models', 'boolean', { group: 'lane' }),
        {
          path: ['autoUnlockMinutes'], label: 'Auto-unlock check (minutes, 0 = off)', kind: 'number', group: 'lane',
          hint: 'While a quota lock is open: unlock and send one test request; a 429 re-locks it',
          format: value => String(value ?? AUTO_UNLOCK_DEFAULT),
        },
        addressField('proxies', 'Free-lane proxy pool', {
          placeholder: 'socks5://user:pass@host:port, http://host:port#pool',
          hint: 'Comma-separated; a 429 moves to the next exit. #pool = rotating endpoint. "none" clears. Saving unlocks the lane',
        }),
        field('outletEnabled', 'Outlet on', 'boolean', { group: 'exits', hint: 'Global egress for every OFM request' }),
        field('outletMode', 'Outlet mode', 'select', { group: 'exits', options: OUTLET_MODES, hint: 'subscription = Clash link run by mihomo; client = one proxy address' }),
        addressField('outletUrl', 'Outlet subscription / proxy URL', {
          placeholder: 'https://… subscription link or socks5://host:port',
          hint: 'Shown masked. "none" clears. Pick a node in the OFM web page (mihomo UI). Saving unlocks the lane',
        }),
        field('tokenSaver', 'Token saver', 'boolean', { group: 'saver' }),
        field('rtk', 'Compact tool output (rtk)', 'boolean', { group: 'saver' }),
        field('caveman', 'Caveman prompt', 'select', { group: 'saver', options: CAVEMAN }),
        field('ponytail', 'Ponytail prompt', 'select', { group: 'saver', options: PONYTAIL }),
        field('localOptimize', 'Answer trivial requests locally', 'boolean', { group: 'saver' }),
        field('forward', 'Enable local port', 'boolean', { group: 'forward', hint: 'Loopback only; spends this machine\'s free lane' }),
        field('forwardPort', 'Port', 'number', { group: 'forward' }),
      ],
    }), 'dst-ofm: settings section')
  })

  async function status() {
    await ready
    const { summary, tokenSaver } = await refresh()
    const gate = summary.laneGate
    const lane = gate?.ok === false
      ? `LOCKED (${gate.state}${Number.isFinite(gate.retryAt) ? `, lifts ${new Date(gate.retryAt).toLocaleTimeString()}` : ''})`
      : `${summary.lane?.state ?? 'unknown'}${summary.laneAvailable === false ? ' (not probed yet)' : ''}`
    const auto = autoMinutes() > 0 ? `every ${autoMinutes()} min; last: ${lastCheck}` : 'off'
    const exits = summary.freeLane?.exits ?? []
    const egress = summary.settings?.egress ?? {}
    const outlet = egress.enabled
      ? `on, ${egress.mode} ${egress.urlLabel || '(no url)'}; ${egress.running ? 'running' : 'not running'}${egress.node ? `; node ${egress.node}` : ''}${egress.error ? `; error: ${egress.error}` : ''}`
      : 'off'
    const combos = (summary.settings?.combos ?? []).filter(combo => combo.enabled).map(combo => `${combo.id} [${combo.models.join(' → ')}]`)
    return [
      `Our Free Model ${summary.version}`,
      `free lane: ${lane}; tries ${summary.freeLane?.maxTries}; proxy ${summary.freeLane?.proxyConfigured ? 'set' : 'none'}`,
      `auto-unlock: ${auto}`,
      ...(exits.length ? [`exits: ${JSON.stringify(exits)}`] : []),
      `outlet: ${outlet}`,
      ...(lastApplyError ? [`last settings error: ${lastApplyError}`] : []),
      `combos: ${combos.length ? combos.join('; ') : 'none'}`,
      tokenSaver.savings?.summary ?? '',
    ].filter(Boolean).join('\n')
  }

  // One short real request per model through OFM's own test route; OFM saves each verdict,
  // so /model's ready labels update from it.
  // args: "[all | <id>] [prompt]". A first word that is neither "all" nor a known id starts the prompt.
  async function test(args) {
    await ready
    const { catalog = [] } = await api('/summary')
    const [first = 'all', ...rest] = args.split(/\s+/).filter(Boolean)
    const known = first === 'all' || catalog.some(row => row.id === first)
    const target = known ? first : 'all'
    const prompt = (known ? rest.join(' ') : args).trim() || TEST_PROMPT
    const ids = target === 'all' ? catalog.map(row => row.id).filter(id => !id.startsWith('combo:')) : [target]
    const results = new Map()
    let next = 0
    await Promise.all(Array.from({ length: Math.min(TEST_CONCURRENCY, ids.length) }, async () => {
      while (next < ids.length) {
        const id = ids[next++]
        try {
          const result = await api('/bench', { model: id, prompt })
          const answer = String(result.text ?? '').replace(/\s+/g, ' ').trim()
          const mark = answer.length < TEST_MIN_ANSWER ? '⚠' : '✓'
          const preview = answer.length > TEST_PREVIEW ? `${answer.slice(0, TEST_PREVIEW)}…` : answer
          results.set(id, { mark, line: `${mark} ${id}  ${((result.latencyMs ?? result.totalMs ?? 0) / 1000).toFixed(1)} s${mark === '⚠' ? '  (too short to be a real answer)' : ''}\n    ${preview || '(empty)'}` })
        } catch (error) {
          results.set(id, { mark: '✗', line: `✗ ${id}  ${error.message.replace(/^OFM \/bench: /, '').slice(0, 120)}` })
        }
      }
    }))
    const rows = ids.map(id => results.get(id))
    const count = mark => rows.filter(row => row.mark === mark).length
    const gate = (await refresh()).summary.laneGate
    return [
      `prompt: "${prompt}"`,
      `${count('✓')}/${ids.length} answered properly${count('⚠') ? `, ${count('⚠')} too short` : ''}${count('✗') ? `, ${count('✗')} failed` : ''}`,
      '',
      ...rows.map(row => row.line),
      ...(gate?.ok === false ? ['', 'free lane is now LOCKED (a test hit the quota)'] : []),
    ].join('\n')
  }

  ctx.inject(['commands'], scoped => {
    scoped.effect(() => scoped.commands.register({
      name: 'ofm',
      description: 'Our Free Model: status, unlock the free lane, list combos',
      handler: async ({ rawInput }) => {
        const [sub = 'status'] = rawInput.trim().split(/\s+/).filter(Boolean)
        try {
          if (sub === 'status') return { kind: 'success', text: await status() }
          if (sub === 'test') return { kind: 'success', text: await test(rawInput.trim().slice(sub.length).trim()) }
          if (sub === 'unlock') {
            await ready
            const result = await api('/lane/clear', {})
            return { kind: 'success', text: `Free lane unlocked in this dst (breaker cleared: ${result.cleared}). The next request retries upstream; a fresh 429 locks it again.` }
          }
          if (sub === 'combos') {
            await ready
            const { combos } = await api('/combos')
            return { kind: 'success', text: combos.length ? combos.map(combo => `${combo.enabled ? '●' : '○'} ${combo.id}  ${combo.strategy}: ${combo.models.join(' → ')}`).join('\n') : 'No combos. Create one on the OFM web page (run `dsh web`, then Our Free Model → combos).' }
          }
          return { kind: 'error', text: USAGE }
        } catch (error) {
          return { kind: 'error', text: error.message }
        }
      },
    }), 'dst-ofm: /ofm command')
  })
}
