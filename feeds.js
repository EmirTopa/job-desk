// Public feeds only. Never include profile or CV data in requests.
import { boardURL } from './watch.js'
const hour = 3600000
const strings = (value) =>
  Array.isArray(value) ? value.filter((x) => typeof x === 'string') : []
function plain(v, limit = 12000) {
  const codes = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return String(v ?? '')
    .slice(0, limit * 4)
    .replace(/<[^>]*>/g, ' ')
    .replace(
      /&(#\d{1,6}|amp|lt|gt|quot|apos|nbsp);/g,
      (_, s) => codes[s] || String.fromCodePoint(Number(s.slice(1))),
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit)
}
function link(url, domain) {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      (parsed.hostname === domain || parsed.hostname === 'www.' + domain)
      ? url
      : ''
  } catch {
    return ''
  }
}
function payInfo(row) {
  const periods = {
    annual: 'year',
    hourly: 'hour',
    weekly: 'week',
    fortnightly: 'fortnight',
    monthly: 'month',
  }
  const period = periods[row.salaryPeriod || 'annual']
  const code = row.currency
  const low = Number(row.minSalary) || 0,
    high = Number(row.maxSalary) || 0
  if (
    !period ||
    !/^[A-Z]{3}$/.test(code) ||
    (!low && !high) ||
    low < 0 ||
    high < 0 ||
    (low && high && low > high)
  )
    return {}
  const pay =
    (low ? (high ? '' : 'From ') : 'Up to ') +
    code +
    ' ' +
    (low || high) +
    (low && high && low !== high ? '–' + high : '') +
    '/' +
    period
  return { pay, comp: { low, high, code, period } }
}
// Only use labelled sections. Incidental words in the rest of the listing
// cannot establish duties, qualifications or eligibility.
function structuredFields(text, lists) {
  const result = {}
  const lines = String(text || '')
    .slice(0, 48000)
    .replace(/<\/?(?:p|h[1-6]|div|br|ul)\b[^>]*>/gi, '\n')
    .split(/\n+/)
    .map((s) => plain(s, 4000))
    .filter(Boolean)
  const sections = Array.isArray(lists)
    ? lists.map((l) => [l?.text, plain(l?.content, 4000)])
    : []
  for (let i = 0; i < lines.length; i++) {
    const [heading, ...rest] = lines[i].split(':')
    if (heading.length < 60)
      sections.push([heading, rest.join(':').trim() || lines[i + 1]])
  }
  for (const [heading, body] of sections) {
    if (!body) continue
    const label = String(heading).toLowerCase().trim().replace(/:$/, '')
    const key =
      /^(responsibilities|duties|what you.ll do|key responsibilities)$/.test(
        label,
      )
        ? 'duties'
        : /^(requirements|qualifications|required skills|minimum qualifications)$/.test(
              label,
            )
          ? 'qualifications'
          : /^(eligibility|work authorization|work authorisation)$/.test(label)
            ? 'eligibility'
            : null
    if (key) result[key] = body.slice(0, 4000)
  }
  return result
}
export function normalize(row, source, now = Date.now()) {
  const remote = source === 'Himalayas'
  const url = remote
    ? link(row.applicationLink, 'himalayas.app')
    : link(row.url, 'arbeitnow.com')
  const title = plain(row.title, 220),
    company = plain(remote ? row.companyName : row.company_name, 120)
  const expires = Number(row.expiryDate) * 1000 || 0
  const published = Number(remote ? row.pubDate : row.created_at) * 1000
  if (
    !url ||
    !company ||
    !title ||
    !Number.isFinite(published) ||
    published <= 0 ||
    published > now + 86400000 ||
    (expires && expires <= now)
  )
    return
  const regions = strings(row.locationRestrictions)
  const place = remote
    ? regions.join(', ') || 'Worldwide'
    : plain(row.location, 200)
  const types = remote ? [row.employmentType] : strings(row.job_types)
  const kind = types
    .map(
      (t) =>
        ({
          'Full Time': 'Full-time',
          'Part Time': 'Part-time',
          Contractor: 'Contract',
          Intern: 'Internship',
        })[t] || t,
    )
    .join(', ')
  const tags = strings(remote ? row.categories : row.tags)
    .slice(0, 10)
    .join(', ')
  const mode =
    remote || row.remote
      ? 'Remote'
      : /\bhybrid\b/i.test(title + ' ' + kind)
        ? 'Hybrid'
        : ''
  const zones = Array.isArray(row.timezoneRestrictions)
    ? row.timezoneRestrictions.filter(Number.isFinite)
    : []
  return {
    source,
    url,
    r: title,
    c: company,
    published,
    expires,
    place,
    mode,
    kind,
    tags,
    zones: zones.length < 24 ? zones : [],
    levels: strings(row.seniority),
    ...structuredFields(row.description || row.excerpt),
    description: plain(row.description || row.excerpt),
    ...payInfo(row),
  }
}
// Trust the board's application URL only when it belongs to this exact posting.
function boardApplication(row, source, url) {
  const lever = source === 'Lever'
  if (!lever && source !== 'Ashby') return ''
  const raw = link(row.applyUrl, lever ? 'jobs.lever.co' : 'jobs.ashbyhq.com')
  if (!raw) return ''
  const posting = new URL(url),
    apply = new URL(raw)
  const path = posting.pathname.replace(/\/+$/, '')
  if (
    apply.origin !== posting.origin ||
    !/^\/[^/]+\/[^/]+$/.test(path) ||
    apply.pathname.replace(/\/+$/, '') !==
      path + (lever ? '/apply' : '/application')
  )
    return ''
  return apply.origin + apply.pathname
}
export function companyJob(row, board, now = Date.now()) {
  const gh = board.provider === 'Greenhouse',
    lever = board.provider === 'Lever'
  if (row.isListed === false) return
  const url = gh
    ? link(row.absolute_url, 'boards.greenhouse.io') ||
      link(row.absolute_url, 'job-boards.greenhouse.io') ||
      (/^\d+$/.test(String(row.id))
        ? 'https://job-boards.greenhouse.io/' + board.slug + '/jobs/' + row.id
        : '')
    : lever
      ? link(row.hostedUrl, 'jobs.lever.co')
      : link(row.jobUrl, 'jobs.ashbyhq.com')
  const r = plain(lever ? row.text : row.title, 220)
  const expires = Date.parse(row.application_deadline) || 0
  const published =
    (lever
      ? Number(row.createdAt)
      : Date.parse(gh ? row.first_published : row.publishedAt)) || 0
  if (!url || !r || (expires && expires <= now) || published > now + 86400000)
    return
  const place = plain(
    gh ? row.location?.name : lever ? row.categories?.location : row.location,
    200,
  )
  const setup = row.workplaceType || place
  const mode = /\bhybrid\b/i.test(setup)
    ? 'Hybrid'
    : row.isRemote || /\bremote\b/i.test(setup)
      ? 'Remote'
      : /on.?site/i.test(setup)
        ? 'On-site'
        : ''
  const text = gh
    ? String(row.content || '')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
    : lever
      ? [
          row.descriptionPlain,
          ...(Array.isArray(row.lists) ? row.lists.map((x) => x?.content) : []),
          row.additionalPlain,
        ].join(' ')
      : row.descriptionPlain || row.descriptionHtml
  const pay = row.salaryRange
  return {
    source: board.provider,
    requisition: plain(row.requisition_id || row.requisitionId || '', 120),
    ...structuredFields(text, lever ? row.lists : null),
    apply: boardApplication(row, board.provider, url),
    c: board.company,
    r,
    url,
    place,
    mode,
    published,
    expires,
    description: plain(text),
    kind: plain(row.categories?.commitment || row.employmentType, 80)
      .replace('FullTime', 'Full-time')
      .replace('PartTime', 'Part-time'),
    tags: plain(row.department || row.categories?.team, 120),
    zones: [],
    levels: [],
    ...(pay
      ? payInfo({
          currency: pay.currency,
          minSalary: pay.min,
          maxSalary: pay.max,
          salaryPeriod: pay.interval,
        })
      : {}),
  }
}
const remoteEndpoints = new Map([
  ['Jobicy', 'https://jobicy.com/api/v2/remote-jobs?count=50'],
  ['Remote OK', 'https://remoteok.com/api'],
  ['Remotive', 'https://remotive.com/api/remote-jobs?limit=100'],
])
function remoteJob(row, source) {
  const jobicy = source === 'Jobicy',
    ok = source === 'Remote OK'
  const url = link(
    row.url,
    jobicy ? 'jobicy.com' : ok ? 'remoteok.com' : 'remotive.com',
  )
  const c = plain(row.companyName || row.company || row.company_name, 120)
  const r = plain(row.jobTitle || row.position || row.title, 220)
  const rawDate = row.pubDate || row.date || row.publication_date
  const published = Date.parse(
    /T\d\d:\d\d:\d\d$/.test(rawDate) ? rawDate + 'Z' : rawDate,
  )
  const expires = Date.parse(row.expiryDate) || 0
  if (
    !url ||
    !c ||
    !r ||
    !published ||
    published > Date.now() + 86400000 ||
    (expires && expires <= Date.now())
  )
    return
  return {
    source,
    c,
    r,
    url,
    published,
    expires,
    mode: 'Remote',
    place: plain(
      row.jobGeo || row.location || row.candidate_required_location,
      200,
    ),
    kind: plain(row.jobType || row.job_type, 80).replaceAll('_', ' '),
    tags: plain(row.jobIndustry || row.tags || row.category, 500),
    levels: strings(row.jobLevel),
    zones: [],
    ...structuredFields(
      row.jobDescription || row.description || row.jobExcerpt,
    ),
    description: plain(row.jobDescription || row.description || row.jobExcerpt),
    pay: plain(row.salary, 120),
  }
}
function smartJob(row, board) {
  if (!/^\d+$/.test(String(row.id)) || !row.name) return
  const loc = row.location || {}
  const published = Date.parse(row.releasedDate) || 0
  if (published > Date.now() + 86400000) return
  return {
    source: board.provider,
    c: board.company,
    r: plain(row.name, 220),
    url: 'https://jobs.smartrecruiters.com/' + board.slug + '/' + row.id,
    place: plain(loc.fullLocation || loc.city, 200),
    mode: loc.hybrid ? 'Hybrid' : loc.remote ? 'Remote' : '',
    published,
    expires: 0,
    kind: plain(row.typeOfEmployment?.label, 80),
    description: '',
    tags: plain(row.department?.label, 120),
    levels: [],
    zones: [],
  }
}
async function get(url, signal) {
  const response = await fetch(url, {
    signal,
    redirect: 'error',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw Error('Feed unavailable')
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > 16 * 1024 * 1024) throw Error('Feed too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}
export function discovery(request = get, disk) {
  const cache = new Map(),
    pending = new Map()
  async function collect(source, q, board) {
    const rows = [],
      signal = AbortSignal.timeout(12000)
    if (remoteEndpoints.has(source)) {
      const data = await request(remoteEndpoints.get(source), signal)
      const items = source === 'Remote OK' ? data : data.jobs
      if (!Array.isArray(items)) throw Error('Invalid feed')
      return {
        rows: items
          .filter(Boolean)
          .map((item) => remoteJob(item, source))
          .filter(Boolean),
      }
    }
    if (board) {
      const data = await request(boardURL(board), signal)
      const items =
        source === 'SmartRecruiters'
          ? data.content
          : source === 'Lever'
            ? data
            : data.jobs
      if (!Array.isArray(items)) throw Error('Invalid board')
      for (const item of items) {
        if (!item) continue
        const j =
          source === 'SmartRecruiters'
            ? smartJob(item, board)
            : companyJob(item, board)
        if (j) rows.push(j)
      }
      return {
        rows,
        partial: rows.length !== items.length || data.totalFound > items.length,
      }
    }
    let url = 'https://www.arbeitnow.com/api/job-board-api'
    if (source === 'Himalayas')
      url = q
        ? 'https://himalayas.app/jobs/api/search?q=' + encodeURIComponent(q)
        : 'https://himalayas.app/jobs/api?limit=20'
    for (let i = 0; i < 3; i++) {
      try {
        const data = await request(url, signal)
        const items = source === 'Himalayas' ? data.jobs : data.data
        if (!Array.isArray(items)) throw Error('Invalid feed')
        for (const item of items) {
          if (!item || typeof item !== 'object') continue
          const job = normalize(item, source)
          if (job) rows.push(job)
        }
        if (source === 'Arbeitnow' && data.links?.next && items.length) {
          url = 'https://www.arbeitnow.com/api/job-board-api?page=' + (i + 2)
          continue
        }
        if (q || source !== 'Himalayas' || !data.nextCursor || !items.length)
          break
        url =
          'https://himalayas.app/jobs/api?limit=20&cursor=' +
          encodeURIComponent(data.nextCursor)
      } catch (e) {
        if (!rows.length) throw e
        return { rows, partial: true }
      }
    }
    return { rows }
  }
  async function load(source, q, board) {
    const key = JSON.stringify([source, q, board]),
      previous = cache.get(key)
    if (previous && Date.now() - previous.time < hour) return previous
    if (pending.has(key)) return pending.get(key)
    if (source === 'Remotive' && disk) {
      const stored = disk.cached(source)
      if (stored) return stored
    }
    const task = collect(source, q, board)
      .then((data) => {
        const entry = { ...data, source, time: Date.now() }
        if (cache.size >= 12) cache.delete(cache.keys().next().value)
        if (source === 'Remotive' && disk) disk.cache(source, entry)
        cache.set(key, entry)
        return entry
      })
      .catch(() =>
        previous && Date.now() - previous.time < 24 * hour
          ? { ...previous, stale: true }
          : { source, failed: true, rows: [] },
      )
      .finally(() => pending.delete(key))
    pending.set(key, task)
    return task
  }
  return async (q = '', boards = [], selected = ['Himalayas', 'Arbeitnow']) => {
    const feeds = await Promise.all(
      (q ? ['Himalayas'] : selected).map((source) => load(source, q)),
    )
    for (let i = 0; !q && i < boards.length; i += 4)
      feeds.push(
        ...(await Promise.all(
          boards.slice(i, i + 4).map(async (board) => ({
            ...(await load(board.provider, '', board)),
            company: board.company,
          })),
        )),
      )
    const jobs = feeds
      .flatMap((f) => f.rows)
      .filter((j) => !j.expires || j.expires > Date.now())
    return {
      jobs,
      sources: feeds.map(({ rows, ...info }) => ({
        ...info,
        count: rows.length,
      })),
    }
  }
}
