import { audit, career } from './onboarding.js'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { setup, schedule, digest, today } from './setup.js'
import { targets } from './compensation.js'
import { notebook } from './notebook.js'
import { openStore, statuses } from './storage.js'
import { webFeed } from './sources.js'
import { discovery } from './feeds.js'
import { dataHome } from './data-home.js'
import { listingKey, assess, containsKeywords } from './web/match.js'
import { createMatcher } from './ai.js'

const localDay = () => new Date().toLocaleDateString('sv-SE')
export function readiness(p) {
  const missing = []
  if (!p.name) missing.push('display name')
  if (!p.roles && !p.headline) missing.push('target roles')
  if (!p.regions && !p.location) missing.push('preferred regions or location')
  if (!p.skills && !p.experience && !p.hasCv)
    missing.push('skills, experience or CV')
  return {
    missing,
    targetedSearchReady: Boolean(p.revision && (p.roles || p.headline)),
    next: !p.revision
      ? 'onboard'
      : missing.length
        ? 'resume or skip optional details'
        : 'ready',
  }
}
const fold = (v) =>
  String(v || '')
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
const summary = ({
  requisition,
  place,
  deferUntil,
  id,
  revision,
  c,
  r,
  s,
  date,
  url,
  apply,
  follow,
  watch,
}) => ({
  requisition,
  place,
  deferUntil,
  id,
  revision,
  c,
  r,
  s,
  date,
  url,
  apply,
  follow,
  watch,
})
function fail(message) {
  throw Error(message)
}
function nonempty(v) {
  return typeof v === 'string' && v.trim()
}
const normal = (v) =>
  fold(v)
    .replace(/\b(inc|llc|ltd|limited|corp|corporation|gmbh)\b/g, '')
    .replace(/\bsr\b/g, 'senior')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
function similar(a, b) {
  if (fold(a) && fold(a) === fold(b)) return true
  const x = normal(a),
    y = normal(b)
  const initials = (s) =>
    s
      .split(' ')
      .map((w) => w[0])
      .join('')
  return (
    !!x &&
    !!y &&
    (x === y ||
      (x.length > 1 && x === initials(y)) ||
      (y.length > 1 && y === initials(x)))
  )
}
function lookupResult(jobs, { id, c, r, url, requisition, place }) {
  if (id)
    return {
      exact: true,
      hits: jobs.filter((j) => j.id === id),
      why: 'record ID',
    }
  if (url) {
    const key = listingKey(url)
    if (!key) fail('Invalid URL')
    const hits = jobs.filter((j) =>
      [j.url, j.apply].some((link) => listingKey(link) === key),
    )
    if (hits.length || (!c && !requisition))
      return {
        exact: hits.every(
          (j) =>
            (!requisition || fold(j.requisition) === fold(requisition)) &&
            (!c || fold(c) === fold(j.c)) &&
            (!r || fold(r) === fold(j.r)),
        ),
        hits,
        why: 'listing or application URL',
      }
  }
  if (requisition) {
    const hits = jobs.filter(
      (j) =>
        fold(j.requisition) === fold(requisition) && (!c || similar(c, j.c)),
    )
    if (hits.length || !c)
      return {
        hits,
        exact:
          !!c &&
          hits.every(
            (j) =>
              fold(c) === fold(j.c) &&
              (!r || fold(r) === fold(j.r)) &&
              (!place || fold(place) === fold(j.place)),
          ),
        why: 'requisition',
      }
  }
  if (!nonempty(c)) fail('Specify a company, URL or job id.')
  const hits = jobs.filter((j) => similar(c, j.c) && (!r || similar(r, j.r)))
  return {
    hits,
    exact:
      !url &&
      !requisition &&
      hits.every(
        (j) =>
          fold(j.c) === fold(c) &&
          (!r || fold(j.r) === fold(r)) &&
          (!place || fold(j.place) === fold(place)),
      ),
    why: 'employer and role candidates',
  }
}
export function lookup(jobs, input) {
  return lookupResult(jobs, input).hits
}
function ordered(store) {
  const order = new Map(
    (store.readSection('order').data.ids || []).map((id, i) => [id, i]),
  )
  return store
    .list()
    .sort(
      (a, b) =>
        (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) ||
        b.date.localeCompare(a.date),
    )
}
export function reviews(store) {
  return ordered(store).filter(
    (j) => j.s === 'Review' && (!j.deferUntil || j.deferUntil <= today()),
  )
}
export function move(store, input) {
  if (!input.id) fail('Identify the review card first')
  const check = () => {
    const rows = reviews(store),
      i = rows.findIndex((j) => j.id === input.id)
    if (i < 0 || rows[i].revision !== input.revision)
      fail('Read the latest review card first')
    return { rows, i }
  }
  if (input.until) {
    check()
    if (input.until <= today()) fail('Choose a future date')
    store.write({ revision: input.revision, deferUntil: input.until }, input.id)
  } else {
    store.change('order', input.orderRevision, () => {
      const { rows, i } = check()
      const ids = rows.map((j) => j.id)
      if (i + 1 < ids.length) ids.splice(i + 1, 0, ...ids.splice(i, 1))
      return { ids }
    })
  }
  return reviewState(store)
}
export function reviewState(store) {
  const orderRevision = store.readSection('order').revision
  return { orderRevision, cards: reviews(store).map(summary) }
}
export function record(store, input) {
  const jobs = store.list()
  const { hits: matches, exact, why } = lookupResult(jobs, input)
  if (!exact || matches.length !== 1)
    return {
      changed: false,
      why,
      reason: matches.length ? 'ambiguous' : 'not found',
      matches: matches.map(summary),
    }
  const job = matches[0]
  if (
    (input.id || input.revision !== undefined) &&
    input.revision !== job.revision
  )
    fail('Read the latest job revision first.')
  if (!nonempty(input.s)) fail('Specify a status.')
  const patch = { revision: job.revision, s: input.s }
  if (input.date) patch.date = input.date
  if (input.follow !== undefined) patch.follow = input.follow
  if (input.watch !== undefined) patch.watch = input.watch
  if (input.id && input.requisition !== undefined)
    patch.requisition = input.requisition
  if (input.apply !== undefined) patch.apply = input.apply
  if (input.relocation !== undefined) patch.relocation = input.relocation
  if (nonempty(input.note) && !job.n.split('\n').includes(input.note.trim()))
    patch.n = [job.n, input.note.trim()].filter(Boolean).join('\n')
  if (Object.entries(patch).every(([k, v]) => job[k] === v))
    return { changed: false, reason: 'already current', job: summary(job) }
  store.write(patch, job.id)
  return {
    changed: true,
    job: summary(store.list().find((j) => j.id === job.id)),
  }
}
export function add(store, input) {
  if (!nonempty(input.c) || !nonempty(input.r))
    fail('Company and role required.')
  const all = store.list()
  const existing = [
    ...new Set(
      [input.url, input.apply]
        .filter(Boolean)
        .flatMap((url) => lookup(all, { url })),
    ),
  ]
  const same = lookup(all, {
    c: input.c,
    r: input.r,
    requisition: input.requisition,
  }).filter(
    (j) =>
      !(
        input.requisition &&
        j.requisition &&
        fold(input.requisition) !== fold(j.requisition)
      ) &&
      !(
        input.place &&
        j.place &&
        fold(input.place) !== fold(j.place) &&
        !(input.requisition && j.requisition)
      ),
  )
  if (
    existing.length ||
    same.some(
      (j) =>
        input.requisition && fold(input.requisition) === fold(j.requisition),
    ) ||
    (same.length && !input.distinct)
  ) {
    return {
      changed: false,
      reason: 'possible duplicate',
      why: existing.length
        ? 'listing or application URL'
        : input.requisition && same.some((j) => j.requisition)
          ? 'requisition'
          : 'similar employer and title',
      matches: (existing.length ? existing : same).map(summary),
    }
  }
  const row = { ...input, s: input.s || 'Review' }
  if (row.s === 'Review' && !row.url)
    fail('A discovered role needs a source URL.')
  store.write(row)
  return {
    changed: true,
    job: summary(store.list().find((j) => !all.some((old) => old.id === j.id))),
  }
}
export async function search(
  store,
  input,
  load = discovery(undefined, store.discovery),
) {
  const query = input.q ?? ''
  if (typeof query !== 'string' || query.length > 100) fail('Invalid keywords')
  if (
    input.days !== undefined &&
    (!Number.isInteger(input.days) || input.days < 1 || input.days > 365)
  )
    fail('Choose a publication window from 1 to 365 days.')
  const cutoff = input.days ? Date.now() - input.days * 86400000 : 0
  const p = store.profile.read()
  p.rules = store.readSection('rules').data.items
  const terms = targets(store)
  if (!terms.legacy) p.minimum = ''
  const plan = store.discovery.sources({}, p.revision)
  if (input.webResults !== undefined && query.trim())
    fail('Submit web findings separately from keyword searches.')
  const feed = store.discovery.scan(
    input.webResults !== undefined
      ? webFeed(input.webResults)
      : await load(query.trim(), store.discovery.boards(), plan.feeds),
  )
  const tracked = store.list()
  const keys = new Set(
    tracked.flatMap((j) => [listingKey(j.url), listingKey(j.apply)]),
  )
  const candidates = [],
    excluded = []
  let duplicates = feed.duplicates
  const requisitions = new Set(
    tracked
      .filter((j) => j.requisition)
      .map((j) => normal(j.c) + '/' + fold(j.requisition)),
  )
  const limit = Number.isInteger(input.limit)
    ? Math.max(1, Math.min(30, input.limit))
    : 10
  for (const j of feed.jobs) {
    const key = listingKey(j.url)
    const req = j.requisition && normal(j.c) + '/' + fold(j.requisition)
    if (
      keys.has(key) ||
      (j.apply && keys.has(listingKey(j.apply))) ||
      (req && requisitions.has(req))
    ) {
      duplicates++
      continue
    }
    if (
      !key ||
      (input.skippedOnly ? !j.skipped : j.skipped && !input.includeSkipped) ||
      (cutoff && (!j.published || j.published < cutoff)) ||
      (input.newOnly && !j.firstSeen) ||
      (input.filter && !containsKeywords(j, input.filter))
    )
      continue
    if (req) requisitions.add(req)
    keys.add(key)
    if (j.apply) keys.add(listingKey(j.apply))
    // Do not estimate pay across currencies without current rates.
    const match = assess(j, p, { [p.currency]: 1 })
    if (match.exclusions.length) {
      excluded.push({
        url: j.url,
        reasons: match.exclusions.map((reason) =>
          reason.includes(' · ') ? reason : 'Excluded term in listing',
        ),
      })
      continue
    }
    if (!terms.legacy && terms.items.length)
      match.checks.push('Confirm agreement and pay basis against saved targets')
    if (j.possibleRepost) match.checks.push('Check possible repost')
    const { c, r, url, kind, mode, place, pay, source, published } = j
    candidates.push({
      c,
      r,
      url,
      requisition: j.requisition || '',
      group:
        match.checks.length || match.miss.length || !(match.score >= 70)
          ? 'verify'
          : 'strong',
      apply: j.apply || '',
      kind,
      mode,
      place,
      pay,
      source,
      firstSeen: j.firstSeen,
      possibleRepost: j.possibleRepost,
      skipped: j.skipped,
      published: published
        ? new Date(published).toISOString().slice(0, 10)
        : null,
      score: match.score,
      checks: match.checks,
      conflicts: match.miss,
      signals: match.good,
      description: j.description.slice(0, input.details ? 6000 : 500),
    })
  }
  candidates.sort(
    (a, b) =>
      (input.preferNew ? Number(b.firstSeen) - Number(a.firstSeen) : 0) ||
      (b.score ?? 0) - (a.score ?? 0) ||
      (b.published || '').localeCompare(a.published || ''),
  )
  return {
    sources: feed.sources,
    coverage: {
      duplicates,
      excluded,
      failures: feed.sources
        .filter((s) => s.failed || s.stale || s.partial)
        .map((s) => s.source),
      strong: candidates.filter((j) => j.group === 'strong').length,
      verify: candidates.filter((j) => j.group === 'verify').length,
    },
    webSearch: {
      enabled: plan.web,
      sites: plan.sites,
      profileChanged: plan.profileChanged,
    },
    untracked: candidates.length,
    candidates: candidates.slice(0, limit),
  }
}
async function launch(store) {
  const port = Number(process.env.PORT || 4179)
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail('Invalid port')
  const url = 'http://127.0.0.1:' + port
  async function ready() {
    try {
      const res = await fetch(url + '/api/version', {
        headers: { 'X-Job-Desk': '1' },
        signal: AbortSignal.timeout(1500),
        redirect: 'error',
      })
      const info = await res.json()
      return info.workspace === store.workspace()
    } catch {
      return false
    }
  }
  if (!(await ready())) {
    const proc = spawn(process.execPath, ['server.js'], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    })
    proc.unref()
    for (let i = 0; i < 40; i++) {
      await wait(250)
      if (await ready()) break
      if (proc.exitCode !== null) break
    }
    if (!(await ready()))
      fail(
        'Could not verify Job Desk. Check PORT, JOB_DESK_HOME and other running versions.',
      )
  }
  return { url, connected: true }
}
export async function run(store, command, input) {
  const p = store.profile.read()
  switch (command) {
    case 'start':
    case 'status': {
      const ready = readiness(p),
        progress = setup(store)
      return {
        ...(command === 'start' ? await launch(store) : {}),
        configured: !!p.revision,
        setup: {
          ...ready,
          ...progress,
          next:
            ready.next === 'ready'
              ? progress.pending[0] || 'ready'
              : ready.next,
        },
        revision: p.revision,
        hasCv: !!p.hasCv,
        jobs: store.list().length,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }
    }
    case 'setup':
      return setup(store, input)
    case 'schedule':
      return schedule(store, input)
    case 'digest':
      return input.kind ? digest(store, input) : store.readSection('digest')
    case 'review':
      return reviewState(store)
    case 'move':
      return move(store, input)
    case 'audit':
      return audit(input, store.profile)
    case 'career':
      return career(dataHome(), input)
    case 'profile': {
      const { name, experience, ...preferences } = p
      return input.full ? p : preferences
    }
    case 'configure': {
      if (input.revision !== p.revision)
        fail('Read status first and provide its profile revision.')
      const data = { ...p, ...input }
      if (input.cvPath) {
        const bytes = await readFile(input.cvPath)
        data.cv = bytes.toString('base64')
      }
      const saved = store.profile.save(data)
      return { configured: true, revision: saved.revision, hasCv: saved.hasCv }
    }
    case 'sources':
      return store.discovery.sources(input, p.revision)
    case 'boards':
      return store.discovery.watch(input)
    case 'skip':
      return store.discovery.skip(input)
    case 'search':
      return search(store, input)
    case 'compare': {
      const roles = input.roles?.map((r) => ({
        title: r.r,
        text: r.description || '',
      }))
      const result = await createMatcher(store.profile)({
        roles,
        revision: p.revision,
      })
      if (!input.evidence)
        for (const m of result.matches)
          m.evidence = m.evidence.map(({ skill, need }) => ({ skill, need }))
      return result
    }
    case 'find': {
      const list = store.list()
      const result = input.term ? null : lookupResult(list, input)
      const hits = input.term
        ? list.filter((j) => fold(j.c + ' ' + j.r).includes(fold(input.term)))
        : result.hits
      return hits.map((j) => ({
        ...summary(j),
        why: result?.why || 'text',
        needsConfirmation: !result?.exact || hits.length !== 1,
      }))
    }
    case 'queue': {
      const stage = statuses.find((s) => fold(s) === fold(input.s))
      if (input.s !== undefined && !stage)
        fail('Unknown stage. Use ' + statuses.join(', '))
      return (stage === 'Review' ? reviews(store) : store.list())
        .filter((j) =>
          stage
            ? j.s === stage
            : j.follow &&
              j.follow <= localDay() &&
              [
                'Applied',
                'Interview',
                'Referred',
                'Scheduled',
                'To apply',
                'Review',
              ].includes(j.s),
        )
        .map(summary)
    }
    case 'add':
      return add(store, input)
    case 'update':
      return record(store, input)
    default:
      return notebook(store, command, input)
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let store
  try {
    const command = process.argv[2]
    let raw = ''
    if (!['start', 'status'].includes(command) && !process.stdin.isTTY) {
      process.stdin.setEncoding('utf8')
      for await (const chunk of process.stdin) {
        raw += chunk
        if (raw.length > 1000000) fail('Input too large')
      }
    }
    const input = raw.trim() ? JSON.parse(raw.replace(/^\uFEFF/, '')) : {}
    if (!input || typeof input !== 'object' || Array.isArray(input))
      fail('Expected one JSON object')
    store = openStore(dataHome())
    console.log(JSON.stringify(await run(store, command, input)))
  } catch (e) {
    console.error(e instanceof SyntaxError ? 'Invalid JSON input' : e.message)
    process.exitCode = 1
  } finally {
    store?.close()
  }
}
