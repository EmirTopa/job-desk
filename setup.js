import { createHash } from 'node:crypto'
const steps = [
  'sources',
  'boards',
  'firstSearch',
  'schedule',
  'provider',
  'frequency',
]
export const today = () => new Date().toLocaleDateString('sv-SE')
export function requireValue(value, message = 'Invalid input') {
  if (!value) throw Object.assign(Error(message), { status: 400 })
}
export const filled = (v) => typeof v === 'string' && !!v.trim()
export const dateOk = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v
function zone(value) {
  requireValue(filled(value), 'Time zone required')
  new Intl.DateTimeFormat('en', { timeZone: value })
  return value
}
function plan(store) {
  const revision = store.profile.revision()
  return createHash('sha256')
    .update(
      JSON.stringify([
        revision,
        store.discovery.sources({}, revision).revision,
        store.discovery.boards().map((b) => [b.provider, b.slug]),
        store.readSection('rules').revision,
        store.readSection('pay').revision,
      ]),
    )
    .digest('hex')
}
function settings(x) {
  requireValue(
    /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time) &&
      Number.isInteger(x.cap) &&
      x.cap > 0,
    'Specify HH:mm and a positive cap',
  )
  return { time: x.time, zone: zone(x.zone), cap: x.cap }
}
export function schedule(store, input = {}) {
  const current = store.readSection('schedule')
  if (!input.action) {
    const { requested, last, state } = current.data
    const age = last
      ? Math.floor((Date.now() - Date.parse(last.verifiedAt)) / 60000)
      : null
    const conflict =
      !!last &&
      (last.plan !== plan(store) ||
        (!!requested &&
          Object.entries(requested).some(([k, v]) => last[k] !== v)))
    return {
      revision: current.revision,
      fingerprint: plan(store) + '/' + Math.floor(Date.now() / 60000),
      workspace: store.workspace(),
      requested,
      last: last && { ...last, plan: undefined },
      ageMinutes: age,
      conflict,
      state:
        state === 'verified' && (conflict || age >= 1440)
          ? 'stale'
          : state || 'unverified',
    }
  }
  store.change('schedule', input.revision, (d) => {
    if (input.action === 'request') return { ...d, requested: settings(input) }
    if (['failed', 'unavailable'].includes(input.action))
      return { ...d, state: input.action }
    requireValue(
      input.action === 'observe' && Array.isArray(input.tasks),
      'Provide host observations',
    )
    requireValue(
      input.tasks.every((t) => filled(t.workspace)),
      'Unknown workspace. Verify task ownership before proceeding.',
    )
    const tasks = input.tasks.filter((t) => t.workspace === store.workspace())
    if (!tasks.length) return { ...d, state: 'unscheduled', last: undefined }
    if (tasks.length > 1) return { ...d, state: 'duplicates' }
    const t = tasks[0]
    requireValue(
      filled(t.id) &&
        typeof t.enabled === 'boolean' &&
        (!t.outcome ||
          ['success', 'failed', 'partial', 'skipped', 'unknown'].includes(
            t.outcome,
          )) &&
        (!t.nextRun ||
          (filled(t.nextRun) && Number.isFinite(Date.parse(t.nextRun)))),
      'Incomplete task',
    )
    return {
      ...d,
      state: 'verified',
      last: {
        ...settings(t),
        id: t.id,
        enabled: t.enabled,
        nextRun: t.nextRun || null,
        outcome: t.outcome || null,
        verifiedAt: new Date().toISOString(),
        plan:
          t.planConfirmed === true
            ? plan(store)
            : d.last?.id === t.id
              ? d.last.plan
              : null,
      },
    }
  })
  return schedule(store)
}
export function setup(store, input = {}) {
  if (input.step) {
    requireValue(
      steps.includes(input.step) &&
        [
          'completed',
          'pending',
          'deferred',
          'declined',
          'unavailable',
        ].includes(input.state),
      'Unknown decision',
    )
    store.change('setup', input.revision, (d) => {
      d[input.step] = input.state
      if (input.step === 'provider') {
        d.providerName =
          ['completed', 'unavailable', 'deferred'].includes(input.state) &&
          input.provider !== undefined
            ? input.provider
            : null
        if (input.state === 'completed' || d.providerName !== null)
          requireValue(
            filled(d.providerName) && !/[@\r\n]/.test(d.providerName),
            'Specify a provider name only',
          )
        delete d.frequency
        delete d.mode
      }
      if (input.step === 'frequency') {
        if (input.state === 'completed')
          requireValue(
            d.provider === 'completed' &&
              ['manual', 'daily'].includes(input.mode),
            'Choose a provider and frequency',
          )
        d.mode = input.state === 'completed' ? input.mode : null
      }
      return d
    })
  }
  const { data, revision } = store.readSection('setup')
  const decisions = Object.fromEntries(
    steps.map((k) => [k, data[k] || 'pending']),
  )
  if (
    !data.sources &&
    store.discovery.sources({}, store.profile.revision()).revision
  )
    decisions.sources = 'completed'
  if (!data.boards && store.discovery.boards().length)
    decisions.boards = 'completed'
  if (['declined', 'deferred', 'unavailable'].includes(data.provider))
    decisions.frequency = data.provider
  const pending = steps.filter(
    (k) =>
      decisions[k] === 'pending' &&
      (k !== 'frequency' || data.provider === 'completed'),
  )
  return {
    revision,
    decisions,
    pending,
    provider: data.providerName,
    mode: data.mode,
  }
}
// Transient host observations only. No message content, addresses or credentials.
export function digest(store, x) {
  const { provider, mode } = setup(store)
  const eligible = store
    .list()
    .filter((j) =>
      ['Applied', 'Referred', 'Interview', 'Scheduled', 'Offer'].includes(j.s),
    )
  const daily = x.kind === 'daily'
  const allowed =
    eligible.length > 0 &&
    x.readOnly === true &&
    filled(x.account) &&
    Array.isArray(x.accounts) &&
    x.accounts.filter((a) => a === x.account).length === 1 &&
    x.boundAccount === x.account &&
    x.connected === true &&
    filled(x.provider) &&
    (daily
      ? x.scheduled === true &&
        mode === 'daily' &&
        provider === x.provider &&
        x.privateDelivery === true &&
        x.permission ===
          'Job Desk email permission = daily read-only via ' + provider
      : x.kind === 'once' && x.requested === true)
  if (!allowed) return { allowed: false }
  const threads = new Map()
  for (const m of x.items || []) {
    requireValue(filled(m.thread) && (!m.deadline || dateOk(m.deadline)))
    const prior = threads.get(m.thread)
    const ids = new Set([
      ...(prior?.ids || []),
      ...eligible.filter((j) => m.ids?.includes(j.id)).map((j) => j.id),
    ])
    const deadline = [prior?.deadline, m.deadline].filter(Boolean).sort()[0]
    threads.set(m.thread, {
      thread: m.thread,
      ids: [...ids],
      deadline,
      needsReview: ids.size !== 1,
      count: (prior?.count || 0) + 1,
    })
  }
  const result = {
    allowed: true,
    threads: [...threads.values()].sort((a, b) =>
      (a.deadline || '9999-12-31').localeCompare(b.deadline || '9999-12-31'),
    ),
  }
  if (x.completed === true && daily)
    store.change('digest', x.revision, () => ({
      checkedAt: new Date().toISOString(),
      count: threads.size,
    }))
  return result
}
