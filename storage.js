import { discoveryStore } from './watch.js'
import { listingKey } from './web/match.js'
import { profileStore } from './profile.js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const statuses = [
  'Review',
  'To apply',
  'Applied',
  'Referred',
  'Interview',
  'Scheduled',
  'Offer',
  'Onboarding',
  'Backup',
  'Paused',
  'Rejected',
  'Withdrawn',
  'Discarded',
  'Skipped',
]
const fields = [
  'c',
  'r',
  's',
  'date',
  'follow',
  'n',
  'url',
  'pay',
  'place',
  'mode',
  'kind',
  'stack',
  'watch',
  'mail',
  'apply',
  'check',
  'score',
  'prep',
  'relocation',
  'requisition',
  'deferUntil',
]
// Empty means the listing does not say whether relocation support is offered.
const relocations = ['', 'Offered', 'Not offered']
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status })
}
const day = () => new Date().toLocaleDateString('sv-SE')
const validDate = (s) =>
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s
function validate(input) {
  const job = {}
  for (const k of fields) {
    const v = input[k] ?? ''
    if (typeof v !== 'string' || v.length > 100000)
      fail(400, 'Invalid field ' + k)
    job[k] = v.trim()
  }
  if (!job.c || !job.r || !statuses.includes(job.s))
    fail(400, 'Company, role and valid status required')
  if (!validDate(job.date) || (job.follow && !validDate(job.follow)))
    fail(400, 'Invalid record or follow-up date')
  if (!relocations.includes(job.relocation))
    fail(400, 'Invalid relocation: use Offered, Not offered or leave empty')
  for (const k of ['url', 'mail', 'apply', 'prep']) {
    if (job[k] && (!/^https?:\/\//i.test(job[k]) || !URL.canParse(job[k])))
      fail(400, 'Invalid link')
  }
  if (job.deferUntil && !validDate(job.deferUntil))
    fail(400, 'Invalid deferral')
  job.star = input.star === true
  job.direct = input.direct === true
  job.drafts = input.drafts ?? []
  if (
    !Array.isArray(job.drafts) ||
    !job.drafts.every(
      (d) =>
        Array.isArray(d) &&
        d.length === 2 &&
        d.every((x) => typeof x === 'string'),
    )
  )
    fail(400, 'Invalid drafts')
  return job
}
export function openStore(dir) {
  mkdirSync(join(dir, 'backups'), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, 'jobs.sqlite'))
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notebook (section TEXT PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, version INTEGER NOT NULL);
    INSERT OR IGNORE INTO state VALUES(1,0);
    CREATE TABLE IF NOT EXISTS identity (id INTEGER PRIMARY KEY, token TEXT NOT NULL);
    INSERT OR IGNORE INTO identity VALUES(1,hex(randomblob(16)));`)
  const version = () =>
    db.prepare('SELECT version FROM state WHERE id=1').get().version
  function list() {
    return db
      .prepare('SELECT * FROM jobs ORDER BY rowid')
      .all()
      .map((row) => ({
        ...JSON.parse(row.body),
        id: row.id,
        revision: row.revision,
      }))
  }
  function readSection(section) {
    const row = db
      .prepare('SELECT * FROM notebook WHERE section=?')
      .get(section)
    return {
      revision: row?.revision ?? 0,
      data: row ? JSON.parse(row.body) : {},
    }
  }
  function change(section, revision, update) {
    snapshot()
    db.exec('BEGIN IMMEDIATE')
    try {
      const current = readSection(section)
      if (current.revision !== revision)
        fail(409, 'Changed elsewhere. Read the latest section revision.')
      const data = update(current.data)
      db.prepare(
        'INSERT INTO notebook VALUES(?,?,?) ON CONFLICT(section) DO UPDATE SET body=excluded.body,revision=excluded.revision',
      ).run(section, revision + 1, JSON.stringify(data))
      db.exec('UPDATE state SET version=version+1 WHERE id=1; COMMIT')
      return { revision: revision + 1, data }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  function snapshot(manual = false) {
    const file = join(
      dir,
      'backups',
      day() + (manual ? '-' + randomUUID() : '') + '.sqlite',
    )
    if (!existsSync(file)) db.prepare('VACUUM INTO ?').run(file)
    return file
  }
  function write(input, id = null) {
    const batch = Array.isArray(input)
    if (batch && (id || !input.length)) fail(400, 'Expected a non-empty import')
    const rows = batch ? input : [input]
    if (db.prepare('SELECT 1 FROM jobs LIMIT 1').get()) snapshot()
    db.exec('BEGIN IMMEDIATE')
    try {
      if (batch && db.prepare('SELECT 1 FROM jobs LIMIT 1').get())
        fail(409, 'Import requires an empty database')
      for (const row of rows) {
        if (!row || typeof row !== 'object' || Array.isArray(row))
          fail(400, 'Expected a job')
        const key = id || randomUUID()
        const old = id && db.prepare('SELECT * FROM jobs WHERE id=?').get(key)
        if (id && !old) fail(404, 'Job no longer exists')
        if (old && row.revision !== old.revision)
          fail(409, 'Changed elsewhere. Reopen the job before saving.')
        const previous = old ? JSON.parse(old.body) : {}
        const job = validate({ date: day(), s: 'Review', ...previous, ...row })
        if (previous.s !== job.s && previous.s) job.deferUntil = ''
        if (previous.s !== job.s && row.date === undefined) job.date = day()
        if (job.apply && job.apply !== previous.apply && !batch) {
          const destination = new URL(job.apply)
          if (
            destination.protocol !== 'https:' ||
            destination.username ||
            destination.password ||
            /\s/.test(job.apply)
          )
            fail(400, 'Use a public HTTPS application URL without credentials')
        }
        if (
          !batch &&
          (job.apply !== previous.apply || job.url !== previous.url)
        ) {
          const changed = new Set(
            [job.url, job.apply]
              .filter(
                (link) =>
                  link && link !== previous.url && link !== previous.apply,
              )
              .map(listingKey),
          )
          if (
            changed.size &&
            list().some(
              (other) =>
                other.id !== key &&
                [other.url, other.apply].some(
                  (link) => link && changed.has(listingKey(link)),
                ),
            )
          )
            fail(409, 'This listing or application URL is already tracked')
        }
        job.history = previous.history || []
        if (batch && Array.isArray(row.history)) {
          for (const h of row.history) {
            if (
              !statuses.includes(h?.s) ||
              !validDate(h.date) ||
              (h.from && !statuses.includes(h.from))
            )
              fail(400, 'Invalid status history')
            job.history.push({ date: h.date, from: h.from || '', s: h.s })
          }
        }
        if (previous.s !== job.s && job.history.at(-1)?.s !== job.s)
          job.history.push({ date: job.date, from: previous.s || '', s: job.s })
        db.prepare(
          `INSERT INTO jobs VALUES(?,1,?) ON CONFLICT(id) DO UPDATE
          SET body=excluded.body,revision=jobs.revision+1`,
        ).run(key, JSON.stringify(job))
      }
      db.exec('UPDATE state SET version=version+1 WHERE id=1; COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return {
    list,
    readSection,
    change,
    write,
    version,
    snapshot,
    workspace: () =>
      db.prepare('SELECT token FROM identity WHERE id=1').get().token,
    discovery: discoveryStore(db),
    profile: profileStore(db, snapshot),
    close: () => db.close(),
  }
}
