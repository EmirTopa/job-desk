export const feeds = [
  'Himalayas',
  'Arbeitnow',
  'Jobicy',
  'Remote OK',
  'Remotive',
]

export function sourceStore(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS source_plan(id INTEGER PRIMARY KEY,revision INTEGER,body TEXT); CREATE TABLE IF NOT EXISTS public_cache(source TEXT PRIMARY KEY,stamp INTEGER,body TEXT)',
  )
  const read = () => db.prepare('SELECT * FROM source_plan WHERE id=1').get()
  return {
    sources(input = {}, profileRevision) {
      const row = read()
      if (Object.keys(input).length === 0) {
        const plan = row
          ? JSON.parse(row.body)
          : { feeds: feeds.slice(0, 2), web: false, sites: [] }
        return {
          ...plan,
          available: feeds,
          revision: row?.revision || 0,
          profileChanged: !!row && profileRevision !== plan.profileRevision,
        }
      }
      if (input.revision !== (row?.revision || 0))
        throw Error('Read the latest sources revision first.')
      const { feeds: selected, web, sites = [] } = input
      if (
        !Array.isArray(selected) ||
        !selected.every((f) => feeds.includes(f)) ||
        typeof web !== 'boolean'
      )
        throw Error(
          'Choose supported feeds and explicitly enable or disable web search.',
        )
      if (
        !Array.isArray(sites) ||
        sites.length > 20 ||
        (!web && sites.length) ||
        sites.some(
          (host) =>
            typeof host !== 'string' ||
            host.length > 253 ||
            !/^([a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/i.test(host),
        )
      )
        throw Error('Use public domain names without paths for web searches.')
      const plan = {
        feeds: [...new Set(selected)],
        web,
        sites: [...new Set(sites.map((s) => s.toLowerCase()))],
        profileRevision,
      }
      const result = db
        .prepare(
          'INSERT INTO source_plan VALUES(1,1,?) ON CONFLICT(id) DO UPDATE SET revision=revision+1,body=excluded.body WHERE revision=?',
        )
        .run(JSON.stringify(plan), input.revision)
      if (!result.changes) throw Error('Sources changed. Read them again.')
      return { ...plan, revision: input.revision + 1 }
    },
    cached(source) {
      const r = db
        .prepare('SELECT stamp,body FROM public_cache WHERE source=?')
        .get(source)
      if (!r) return
      if (Date.now() - r.stamp >= 6 * 3600000) {
        db.prepare('DELETE FROM public_cache WHERE source=? AND stamp=?').run(
          source,
          r.stamp,
        )
        return
      }
      return JSON.parse(r.body)
    },
    cache(source, entry) {
      db.prepare('INSERT OR REPLACE INTO public_cache VALUES(?,?,?)').run(
        source,
        entry.time,
        JSON.stringify(entry),
      )
    },
  }
}

// These are findings supplied by the host assistant. Never fetch arbitrary URLs.
export function webFeed(items) {
  if (!Array.isArray(items) || items.length > 30)
    throw Error('Provide at most 30 verified web listings.')
  const jobs = items
    .map((item) => {
      const u = new URL(item.url)
      const application = item.apply ? new URL(item.apply) : null
      if (
        application &&
        (application.protocol !== 'https:' ||
          application.username ||
          application.password ||
          !application.hostname.includes('.') ||
          application.href.length > 2048)
      )
        throw Error('Provide a public HTTPS application link.')
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        !u.hostname.includes('.') ||
        u.href.length > 2048
      )
        throw Error('Provide a public HTTPS listing link.')
      const text = (key, n = 200) =>
        typeof item[key] === 'string' ? item[key].trim().slice(0, n) : ''
      const c = text('c'),
        r = text('r'),
        published = item.published ? Date.parse(item.published) : 0,
        expires = item.expires ? Date.parse(item.expires) : 0
      if (
        !c ||
        !r ||
        !Number.isFinite(published) ||
        !Number.isFinite(expires) ||
        published > Date.now() + 86400000
      )
        throw Error('Check company, role and dates.')
      return {
        url: u.href,
        apply: application?.href || '',
        source: u.hostname,
        c,
        r,
        published,
        expires,
        place: text('place'),
        requisition: text('requisition'),
        duties: text('duties', 4000),
        qualifications: text('qualifications', 4000),
        eligibility: text('eligibility'),
        kind: text('kind'),
        mode: text('mode'),
        pay: text('pay'),
        description: text('description', 12000),
        tags: text('tags'),
        zones: [],
        levels: [],
      }
    })
    .filter((j) => !j.expires || j.expires > Date.now())
  return {
    jobs,
    sources: [...new Set(jobs.map((j) => j.source))].map((source) => ({
      source,
      via: 'assistant',
      count: jobs.filter((j) => j.source === source).length,
    })),
  }
}
