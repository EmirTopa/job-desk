import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openStore } from '../storage.js'

function tempStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'job-desk-test-'))
  const store = openStore(dir)
  t.after(() => store.close())
  return { dir, store }
}
const example = {
  c: 'Example Studio',
  r: 'Designer',
  url: 'https://example.org/design',
}
test('updates persist, preserve history and reject conflicts', (t) => {
  const { dir, store } = tempStore(t)
  store.write(example)
  const j = store.list()[0]
  store.write({ s: 'Applied', revision: j.revision }, j.id)
  assert.throws(() => store.write({ ...j, s: 'Offer' }, j.id), { status: 409 })
  assert.throws(() => store.write(example), { status: 409 })
  const reader = openStore(dir)
  assert.equal(reader.version(), 2)
  assert.deepEqual(
    reader.list()[0].history.map((h) => h.s),
    ['Review', 'Applied'],
  )
  reader.close()
  const backups = join(dir, 'backups')
  const file = join(backups, readdirSync(backups)[0])
  const previous = new DatabaseSync(file, { readOnly: true })
  assert.equal(
    JSON.parse(previous.prepare('SELECT body FROM jobs').get().body).s,
    'Review',
  )
  previous.close()
  const current = new DatabaseSync(store.snapshot(true), { readOnly: true })
  assert.equal(
    JSON.parse(current.prepare('SELECT body FROM jobs').get().body).s,
    'Applied',
  )
  current.close()
})
test('import is atomic and never replaces jobs', (t) => {
  const { store } = tempStore(t)
  assert.throws(
    () => store.write([example, { ...example, url: 'file:///invalid' }]),
    { status: 400 },
  )
  assert.equal(store.list().length, 0)
  store.write([example, { c: 'Example Two', r: 'Designer' }])
  assert.throws(() => store.write([example]), { status: 409 })
  assert.equal(store.list().length, 2)
})
test('reject invalid dates and unsafe links', (t) => {
  const { store } = tempStore(t)
  for (const bad of [
    { date: '2026-02-30' },
    { s: 'invalid' },
    { prep: 'javascript:void(0)' },
    { drafts: [1] },
  ]) {
    assert.throws(() => store.write({ ...example, ...bad }), { status: 400 })
  }
})

test('profile, CV and job exports stay separate across restarts', (t) => {
  const { dir, store } = tempStore(t)
  const cv = Buffer.from('%PDF-1.4\nexample\n%%EOF')
  const profile = store.profile
  assert.deepEqual(profile.read(), { revision: 0 })
  const user = profile.save({
    revision: 0,
    name: 'Example',
    currency: 'GBP',
    work: ['Remote'],
    cv: cv.toString('base64'),
  })
  assert.equal(user.hasCv, true)
  assert.equal(user.cv, undefined)
  assert.equal(store.version(), 0)
  assert.deepEqual(store.list(), [])
  assert.throws(() => profile.save({ ...user, revision: 0 }), { status: 409 })
  const updated = profile.save({ ...user, headline: 'Designer' })
  const reader = openStore(dir)
  assert.deepEqual(reader.profile.read(), updated)
  assert.deepEqual(Buffer.from(reader.profile.cv()), cv)
  reader.close()
  const backup = new DatabaseSync(store.snapshot(true), { readOnly: true })
  assert.deepEqual(
    Buffer.from(backup.prepare('SELECT cv FROM profile').get().cv),
    cv,
  )
  backup.close()
  profile.save({ ...updated, cv: null })
  assert.equal(profile.read().hasCv, false)
  assert.equal(profile.cv(), null)
})
test('invalid profiles and PDF uploads leave storage untouched', (t) => {
  const { store } = tempStore(t)
  for (const patch of [
    { name: ' ' },
    { currency: 'unknown' },
    { minimum: '-1' },
    { contracts: ['bad'] },
    { cv: 'SGVsbG8=' },
    { cv: Buffer.alloc(5242881).toString('base64') },
  ]) {
    assert.throws(
      () => store.profile.save({ name: 'Demo', revision: 0, ...patch }),
      { status: 400 },
    )
  }
  assert.equal(store.profile.revision(), 0)
})
