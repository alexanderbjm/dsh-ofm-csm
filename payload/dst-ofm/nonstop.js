// dst-nonstop: when the model a turn is using stops (rate limit, quota, lane lock, provider error,
// empty or cut-off reply), switch to a /model entry labelled "● ready" and retry the same step.
// If nothing is ready it waits, re-checks and retries; it never ends the turn on its own.
//
// Hooks (dsh agent loop): `agent/request-error` decides retry vs fail after a failed request, and
// `agent/request` resolves the route of every request, including the retried one. Both listeners
// are prepended, so they wrap llm-retry and the TUI's /model pin and see the final answers.

export const PROVIDER = 'our-free-model'
export const READY = '● ready' // the label the OFM ready-indicator patch puts first in /model
export const WAIT_MS = 60_000
// A switch cannot fix these; compaction / image offload plugins own them.
const NOT_A_STOP = new Set(['CONTEXT_WINDOW_EXCEEDED', 'IMAGE_OFFLOAD_REQUIRED', 'ABORTED'])

export const isStop = failure => failure !== undefined && !NOT_A_STOP.has(failure.code)
const key = route => `${route.provider}/${route.model}`
const same = (a, b) => a?.provider === b?.provider && a?.model === b?.model

/** Routes whose /model label says "● ready", in /model order. */
export async function readyRoutes(llm, seen = {}) {
  const models = await Promise.resolve(llm?.listModels(PROVIDER)).catch(() => [])
  seen.listed = models?.length ?? 0
  // dst 2026-12-07: ranked chains first (they walk to the next model themselves), recommended-free first
  // of all; then single models in /model order. Without this a 1.7B model could be picked just for being listed first.
  const rank = id => id === 'combo:recommended-free' ? 0 : id.startsWith('combo:') ? 1 : 2
  // Fresh "● ready" first; then models that are not known to be out ("○ worked 9h ago", "? untested",
  // "? limit hit …, may be back"), so after a long break the switch still has somewhere to go.
  const tier = model => {
    const label = String(model.description ?? '')
    return label.startsWith(READY) ? 0 : /^(○|\?)/.test(label) ? 1 : -1
  }
  return (models ?? []).map((model, i) => ({ model, i, t: tier(model) })).filter(row => row.t >= 0)
    .sort((a, b) => a.t - b.t || rank(a.model.id) - rank(b.model.id) || a.i - b.i)
    .map(({ model }) => ({ provider: PROVIDER, model: model.id }))
}

function sleep(ms, signal) {
  if (signal.aborted) return Promise.resolve(false)
  return new Promise(resolve => {
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(true) }, ms)
    function stop() { clearTimeout(timer); resolve(false) }
    signal.addEventListener('abort', stop, { once: true })
  })
}

/**
 * @param ctx plugin context (on, logger)
 * @param opts.llm the host LLM registry (same listModels /model reads)
 * @param opts.notice optional (from, to, why) => user message telling the model the route changed
 * @returns { log } newest-first switch records for /ofm status
 */
export function installNonstop(ctx, { llm, notice, waitMs = WAIT_MS, enabled = () => true, onRecord } = {}) {
  const wait = () => Math.max(1, Number(typeof waitMs === 'function' ? waitMs() : waitMs) || WAIT_MS) // /settings may change it live
  const held = new WeakMap() // agent -> { route, base, why, noticed }
  const steps = new WeakMap() // agent -> { turn, step, tried }
  const log = []
  const record = entry => {
    log.unshift({ at: new Date().toLocaleTimeString(), ...entry })
    log.length = Math.min(log.length, 10)
    onRecord?.(log[0])
    ctx.logger.info(`dst-nonstop: ${entry.to ? `switched ${entry.from} → ${entry.to}` : entry.note} (${entry.why})`)
  }

  ctx.on('agent/request', async (payload, next) => {
    const resolved = await next()
    const hold = held.get(payload.agent)
    if (hold === undefined || same(resolved, hold.route)) return resolved
    // Any route other than the one we replaced means the user picked a model with /model: theirs wins.
    if (!same(resolved, hold.base)) { held.delete(payload.agent); return resolved }
    const { reasoningEffort: _effortOfOldModel, ...rest } = resolved
    return { ...rest, provider: hold.route.provider, model: hold.route.model }
  }, { prepend: true })

  // The /model pin still names the stopped model, so inner listeners would announce a switch back
  // to it on every step; replace those notices with one true notice of the auto-switch.
  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    const hold = held.get(payload.agent)
    if (hold === undefined || decision?.kind === 'reject' || !Array.isArray(decision?.messages)) return decision
    const stale = message => message?.source?.kind === 'model-selection' && String(message.source.summary ?? '').endsWith(hold.base.model)
    const messages = decision.messages.filter(message => !stale(message))
    if (!hold.noticed && notice && messages.length > 0) {
      hold.noticed = true
      messages.push(notice(hold.from, key(hold.route), hold.why))
    }
    return { ...decision, messages }
  }, { prepend: true })

  ctx.on('agent/request-error', async (payload, next) => {
    const decision = await next() // llm-retry and other recovery get the first go
    const { agent, turn, step, provider, failure, signal } = payload
    if (decision?.kind === 'retry' || signal?.aborted || !isStop(failure) || agent === undefined || !enabled()) return decision
    let at = steps.get(agent)
    if (at?.turn !== turn || at.step !== step) steps.set(agent, at = { turn, step, tried: new Set() })
    const hold = held.get(agent)
    const failed = hold?.route ?? agent.session?.requestHeader?.()?.config ?? { provider, model: '?' }
    at.tried.add(key(failed))
    const why = `${failure.code}: ${String(failure.message ?? '').slice(0, 160)}`
    let waited = false
    for (;;) {
      const seen = {}
      const pick = (await readyRoutes(llm, seen)).find(route => !at.tried.has(key(route)))
      if (signal?.aborted) return decision
      if (pick !== undefined) {
        at.tried.add(key(pick))
        held.set(agent, { route: pick, base: hold?.base ?? { provider: failed.provider, model: failed.model }, from: key(failed), why, noticed: false })
        record({ from: key(failed), to: key(pick), why })
        return { kind: 'retry' }
      }
      if (waited) {
        record({ note: `no untried ● ready model among ${seen.listed} listed; retrying ${key(failed)}`, why })
        return { kind: 'retry' }
      }
      record({ note: `no ● ready model; waiting ${Math.round(wait() / 1000)} s`, why })
      if (!await sleep(wait(), signal)) return decision
      at.tried.clear() // after a wait every model, the stopped one too, gets another chance
      waited = true
    }
  }, { prepend: true })

  return { log }
}
