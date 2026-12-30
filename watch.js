import { sourceStore } from './sources.js'
import { listingKey } from './web/match.js'

// Only a single board identifier is ever interpolated into a provider URL.
export function boardURL(board) {
  const id = board?.slug
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id))
    throw Error('Invalid board slug')
  switch (board.provider) {
    case 'Greenhouse':
      return (
        'https://boards-api.greenhouse.io/v1/boards/' +
        id +
        '/jobs?content=true'
      )
    case 'Ashby':
      return 'https://api.ashbyhq.com/posting-api/job-board/' + id
    case 'SmartRecruiters':
      return (
        'https://api.smartrecruiters.com/v1/companies/' +
        id +
        '/postings?limit=100'
      )
    case 'Lever':
      return 'https://api.lever.co/v0/postings/' + id + '?mode=json'
    default:
      throw Error('Unsupported board provider')
  }
}

export function discoveryStore(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS boards(provider TEXT,slug TEXT,company TEXT,PRIMARY KEY(provider,slug)); CREATE TABLE IF NOT EXISTS sightings(key TEXT PRIMARY KEY, signature TEXT, seen INTEGER, skipped INTEGER DEFAULT 0); CREATE INDEX IF NOT EXISTS by_role ON sightings(signature)',
  )
  const boards = () => db.prepare('SELECT * FROM boards ORDER BY company').all()
  const signature = (j) =>
    [j.c, j.r, j.place]
      .map((x) =>
        String(x || '')
          .normalize('NFKC')
          .toLowerCase()
          .trim()
          .replace(/\s+/g, ' '),
      )
      .join('\n')
  const existing = db.prepare('SELECT seen,skipped FROM sightings WHERE key=?')
  const similar = db.prepare(
    'SELECT 1 FROM sightings WHERE signature=? AND key<>? LIMIT 1',
  )
  const save = db.prepare(
    'INSERT INTO sightings(key,signature,seen) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET seen=excluded.seen,signature=excluded.signature',
  )
  return {
    ...sourceStore(db),
    boards,
    watch(input) {
      if (!input.action) return boards()
      boardURL(input)
      const { provider, slug, company, action } = input
      if (action === 'remove')
        db.prepare('DELETE FROM boards WHERE provider=? AND slug=?').run(
          provider,
          slug,
        )
      else if (
        action === 'add' &&
        typeof company === 'string' &&
        company.trim() &&
        company.length <= 80
      ) {
        db.prepare(
          'INSERT INTO boards VALUES(?,?,?) ON CONFLICT(provider,slug) DO UPDATE SET company=excluded.company',
        ).run(provider, slug, company.trim())
      } else throw Error('Specify add with a company name or remove.')
      return boards()
    },
    skip({ url, skipped }) {
      const key = listingKey(url)
      if (
        !key ||
        typeof skipped !== 'boolean' ||
        !db
          .prepare('UPDATE sightings SET skipped=? WHERE key=?')
          .run(Number(skipped), key).changes
      )
        throw Error(
          'Choose a previously discovered listing and specify skipped.',
        )
      return { skipped }
    },
    scan(feed) {
      const now = Date.now(),
        jobs = [],
        keys = new Set()
      let duplicates = 0
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare('DELETE FROM sightings WHERE seen<? AND skipped=0').run(
          now - 90 * 86400000,
        )
        for (const j of feed.jobs) {
          const key = listingKey(j.url)
          if (keys.has(key)) {
            duplicates++
            continue
          }
          if (!key || (j.expires && j.expires <= now)) continue
          keys.add(key)
          const old = existing.get(key)
          const sig = signature(j)
          jobs.push({
            ...j,
            firstSeen: !old,
            skipped: !!old?.skipped,
            possibleRepost: !!similar.get(sig, key),
          })
          save.run(key, sig, now)
        }
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
      return { ...feed, jobs, duplicates }
    },
  }
}
