import { audit, career } from './onboarding.js'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { openStore } from './storage.js'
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
export function lookup(jobs, { id, c, r, url }) {
  if (id) return jobs.filter((j) => j.id === id)
  if (url) {
    const key = listingKey(url)
    if (!key) fail('Invalid URL')
    return jobs.filter((j) =>
      [j.url, j.apply].some((link) => listingKey(link) === key),
    )
  }
  if (!nonempty(c)) fail('Specify a company, URL or job id.')
  return jobs.filter(
    (j) => fold(j.c) === fold(c) && (!r || fold(j.r) === fold(r)),
  )
}
export function record(store, input) {
  const jobs = store.list()
  const matches = lookup(jobs, input)
  if (matches.length !== 1)
    return {
      changed: false,
      reason: matches.length ? 'ambiguous' : 'not found',
      matches: matches.map(summary),
    }
  const job = matches[0]
  if (input.id && input.revision !== job.revision)
    fail('Read the latest job revision first.')
  if (!nonempty(input.s)) fail('Specify a status.')
  const patch = { revision: job.revision, s: input.s }
  if (input.date) patch.date = input.date
  if (input.follow !== undefined) patch.follow = input.follow
  if (input.watch !== undefined) patch.watch = input.watch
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
  const same = lookup(all, { c: input.c, r: input.r })
  if (
    existing.length ||
    same.some((j) => !input.url || !j.url) ||
    (same.length && !input.distinct)
  ) {
    return {
      changed: false,
      reason: 'possible duplicate',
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
  const plan = store.discovery.sources({}, p.revision)
  if (input.webResults !== undefined && query.trim())
    fail('Submit web findings separately from keyword searches.')
  const feed = store.discovery.scan(
    input.webResults !== undefined
      ? webFeed(input.webResults)
      : await load(query.trim(), store.discovery.boards(), plan.feeds),
  )
  const keys = new Set(
    store.list().flatMap((j) => [listingKey(j.url), listingKey(j.apply)]),
  )
  const candidates = []
  const limit = Number.isInteger(input.limit)
    ? Math.max(1, Math.min(30, input.limit))
    : 10
  for (const j of feed.jobs) {
    const key = listingKey(j.url)
    if (
      !key ||
      keys.has(key) ||
      (j.apply && keys.has(listingKey(j.apply))) ||
      (input.skippedOnly ? !j.skipped : j.skipped && !input.includeSkipped) ||
      (cutoff && (!j.published || j.published < cutoff)) ||
      (input.newOnly && !j.firstSeen) ||
      (input.filter && !containsKeywords(j, input.filter))
    )
      continue
    keys.add(key)
    if (j.apply) keys.add(listingKey(j.apply))
    // Do not estimate pay across currencies without current rates.
    const match = assess(j, p, { [p.currency]: 1 })
    if (match.exclusions.length) continue
    const { c, r, url, kind, mode, place, pay, source, published } = j
    candidates.push({
      c,
      r,
      url,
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
    case 'status':
      return {
        ...(command === 'start' ? await launch(store) : {}),
        configured: !!p.revision,
        setup: readiness(p),
        revision: p.revision,
        hasCv: !!p.hasCv,
        jobs: store.list().length,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }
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
      const hits = input.term
        ? list.filter((j) => fold(j.c + ' ' + j.r).includes(fold(input.term)))
        : lookup(list, input)
      return hits.map(summary)
    }
    case 'queue':
      return store
        .list()
        .filter((j) =>
          input.s
            ? j.s === input.s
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
    case 'add':
      return add(store, input)
    case 'update':
      return record(store, input)
    default:
      fail(
        'Use start, status, audit, career, configure, profile, sources, boards, skip, search, compare, find, queue, add or update. Supply JSON on stdin.',
      )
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
