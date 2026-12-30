import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore } from '../storage.js'
import { record, add, search, run } from '../desk.js'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-chat-'))
  const store = openStore(dir)
  const board = openStore(dir)
  t.after(() => {
    store.close()
    board.close()
  })
  return { store, board }
}
const role = {
  c: 'Example Studio',
  r: 'Designer',
  url: 'https://example.org/design',
  n: 'Original assessment',
}
test('chat can resume a partial profile without disclosing saved answers', async (t) => {
  const { store } = fixture(t)
  const status = () => run(store, 'status', {})
  assert.equal((await status()).setup.next, 'onboard')
  await run(store, 'configure', { name: 'Demo', revision: 0 })
  const partial = await status()
  assert.equal(partial.configured, true)
  assert.equal(partial.setup.targetedSearchReady, false)
  assert.ok(partial.setup.missing.includes('target roles'))
  await run(store, 'configure', {
    revision: 1,
    roles: 'Designer',
    skills: 'Research',
    regions: 'Worldwide',
  })
  const ready = await status()
  assert.equal(ready.setup.targetedSearchReady, true)
  assert.equal(ready.setup.next, 'sources')
  assert.equal(JSON.stringify(ready).includes('Designer'), false)
  assert.equal(store.profile.read().name, 'Demo')
})
test('chat updates the shared board and preserves notes, dates and statuses', async (t) => {
  const { store, board } = fixture(t)
  assert.equal(store.workspace(), board.workspace())
  const saved = add(store, role)
  assert.equal(saved.job.s, 'Review')
  record(store, { c: 'Example Studio', s: 'Referred' })
  record(store, { c: 'example studio', s: 'Applied', date: '2026-10-01' })
  const changed = record(store, {
    c: 'Example Studio',
    s: 'Interview',
    watch: '21 Dec 2027 · 14:00 CET',
    note: 'Invited',
  })
  assert.equal(changed.job.s, 'Interview')
  assert.equal(
    record(store, { c: 'Example Studio', s: 'Interview', note: 'Invited' })
      .changed,
    false,
  )
  assert.equal(board.list()[0].n, 'Original assessment\nInvited')
  assert.deepEqual(
    board.list()[0].history.map((h) => h.s),
    ['Review', 'Referred', 'Applied', 'Interview'],
  )
  assert.equal(board.list()[0].history[2].date, '2026-10-01')
  assert.throws(() =>
    record(store, { id: saved.job.id, revision: 1, s: 'Offer' }),
  )
  assert.equal(board.version(), 4)
})
test('relocation is saved on add, updated by chat and validated', async (t) => {
  const { store, board } = fixture(t)
  const saved = add(store, { ...role, mode: 'On-site', relocation: 'Offered' })
  assert.equal(board.list()[0].relocation, 'Offered')
  const changed = record(store, {
    id: saved.job.id,
    revision: 1,
    s: 'Review',
    relocation: 'Not offered',
  })
  assert.equal(changed.changed, true)
  assert.equal(board.list()[0].relocation, 'Not offered')
  assert.equal(board.list()[0].s, 'Review')
  assert.throws(
    () =>
      record(store, {
        id: saved.job.id,
        revision: 2,
        s: 'Review',
        relocation: 'Maybe',
      }),
    /relocation/i,
  )
  assert.equal(board.list()[0].relocation, 'Not offered')
})
test('ambiguous companies are never updated silently', async (t) => {
  const { store } = fixture(t)
  add(store, role)
  add(store, { ...role, r: 'Engineer', url: 'https://example.org/eng' })
  const a = record(store, { c: role.c, s: 'Applied' })
  assert.equal(a.reason, 'ambiguous')
  assert.equal(a.matches.length, 2)
  assert.equal(record(store, { c: 'Missing', s: 'Applied' }).changed, false)
  assert.equal(
    record(store, { c: role.c, r: 'Engineer', s: 'Applied' }).job.r,
    'Engineer',
  )
  assert.equal(store.list()[0].s, 'Review')
})
test('setup is private, search leaves applications unchanged and repeat scans suppress tracked URLs', async (t) => {
  const { store, board } = fixture(t)
  await run(store, 'configure', {
    name: 'Demo',
    revision: 0,
    roles: 'Designer',
    experience: 'Private',
    avoid: 'Agency',
  })
  assert.equal(board.profile.read().roles, 'Designer')
  assert.equal((await run(store, 'profile', {})).experience, undefined)
  const job = {
    ...role,
    description: 'Creative design role',
    published: Date.now(),
    source: 'Example',
    url: role.url + '?utm_source=feed',
  }
  const load = async () => ({
    sources: [],
    jobs: [job, job, { ...job, c: 'Agency', url: 'https://example.org/other' }],
  })
  assert.equal((await search(store, {}, load)).candidates.length, 1)
  assert.equal(store.version(), 0)
  add(store, role)
  assert.equal((await search(store, {}, load)).candidates.length, 0)
  assert.equal(add(store, job).changed, false)
  assert.equal(board.version(), 1)
})

test('company boards, sightings and skips are shared without changing applications', async (t) => {
  const { store, board } = fixture(t)
  const config = {
    action: 'add',
    company: 'Example Studio',
    provider: 'Ashby',
    slug: 'example',
  }
  await run(store, 'boards', config)
  await run(store, 'boards', config)
  assert.equal((await run(board, 'boards', {})).length, 1)
  await assert.rejects(run(store, 'boards', { ...config, slug: '../secret' }))
  const job = { ...role, description: 'Design', published: 0, place: 'London' }
  const load = async (q, boards) => {
    assert.equal(boards[0].slug, 'example')
    return { sources: [], jobs: [job, job] }
  }
  const first = await search(store, {}, load)
  assert.equal(first.untracked, 1)
  assert.equal((await search(store, { days: 7 }, load)).untracked, 0)
  assert.equal((await search(store, { newOnly: true }, load)).untracked, 0)
  await assert.rejects(search(store, { days: -1 }, load))
  assert.equal(first.candidates[0].firstSeen, true)
  assert.equal(first.candidates[0].published, null)
  await run(board, 'skip', { url: job.url + '?utm_source=test', skipped: true })
  assert.equal((await search(store, {}, load)).untracked, 0)
  assert.equal(
    (await search(store, { includeSkipped: true }, load)).candidates[0].skipped,
    true,
  )
  await run(store, 'skip', { url: job.url, skipped: false })
  assert.equal((await search(board, {}, load)).candidates[0].firstSeen, false)
  const repost = board.discovery.scan({
    jobs: [
      { ...job, url: job.url + '/2' },
      { ...job, url: job.url + '/3', place: 'Paris' },
      { ...job, expires: 1 },
    ],
  })
  assert.deepEqual(
    repost.jobs.map((j) => j.possibleRepost),
    [true, false],
  )
  assert.deepEqual(
    await run(store, 'boards', { ...config, action: 'remove' }),
    [],
  )
  assert.equal(store.version(), 0)
  assert.equal(store.list().length, 0)
})

import { audit, career, checkResume } from '../onboarding.js'
import { readFileSync, writeFileSync } from 'node:fs'
test('resume audit reports extraction gaps without disclosing private text', () => {
  const page =
    'Example Candidate\nexample@example.org\nSkills\nResearch\nExperience\nDesigner 2020\nEducation\nCollege'
  const result = checkResume([page])
  assert.deepEqual(result.checks, [])
  assert.deepEqual(result.detected, ['Skills', 'Experience', 'Education'])
  assert.equal(JSON.stringify(result).includes('example@'), false)
  assert.equal(checkResume([page], true).text, page)
  assert.match(checkResume(['']).checks[0], /No extractable/)
  assert.ok(
    checkResume(['Experience\nSkills']).checks.some((x) => x.includes('order')),
  )
})
test('personalised career questions never replace existing answers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'career-test-'))
  assert.equal((await career(dir)).exists, false)
  const question = 'What did you design for this project?'
  const result = await career(dir, {
    create: true,
    questions: { Projects: question },
  })
  assert.ok(readFileSync(result.path, 'utf8').includes(question))
  writeFileSync(result.path, 'My own words')
  assert.equal((await career(dir, { create: true })).created, false)
  assert.equal(readFileSync(result.path, 'utf8'), 'My own words')
})

test('audit reads a PDF end to end and only shares text on request', async () => {
  const stream = 'BT /F1 12 Tf 50 600 Td (Experience) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ]
  let pdf = '%PDF-1.4\n'
  let table = 'xref\n0 6\n0000000000 65535 f \n'
  for (const [i, body] of objects.entries()) {
    table += String(pdf.length).padStart(10, '0') + ' 00000 n \n'
    pdf += i + 1 + ' 0 obj\n' + body + '\nendobj\n'
  }
  pdf +=
    table +
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
    pdf.length +
    '\n%%EOF'
  const profile = { cv: () => Buffer.from(pdf) }
  const summary = await audit({}, profile)
  assert.equal(summary.text, undefined)
  assert.deepEqual(summary.detected, ['Experience'])
  assert.equal((await audit({ includeText: true }, profile)).text, 'Experience')
})

test('assistant source choices survive sessions, detect profile changes and restrict feed calls', async (t) => {
  const { store, board } = fixture(t)
  const read = () => run(board, 'sources', {})
  const plan = {
    feeds: ['Jobicy', 'Jobicy'],
    web: true,
    sites: ['Example.ORG'],
    revision: 0,
  }
  assert.deepEqual((await read()).feeds, ['Himalayas', 'Arbeitnow'])
  await assert.rejects(run(store, 'sources', { ...plan, feeds: ['Made up'] }))
  await assert.rejects(
    run(store, 'sources', { ...plan, sites: ['https://example.org/private'] }),
  )
  await run(store, 'sources', plan)
  await assert.rejects(run(store, 'sources', plan))
  const calls = []
  await search(board, {}, async (q, boards, feeds) => {
    calls.push(...feeds)
    return { jobs: [], sources: [] }
  })
  assert.deepEqual(calls, ['Jobicy'])
  assert.deepEqual((await read()).sites, ['example.org'])
  await run(store, 'configure', {
    revision: 0,
    name: 'Sample',
    roles: 'Analyst',
  })
  assert.equal((await read()).profileChanged, true)
  await run(store, 'sources', { revision: 1, web: false, feeds: [] })
  assert.equal((await read()).web, false)
  assert.deepEqual((await read()).sites, [])
  assert.equal((await run(board, 'search', {})).sources.length, 0)
})
test('web findings use local history, exclusions and tracked links without fetching URLs', async (t) => {
  const { store } = fixture(t)
  await run(store, 'configure', {
    revision: 0,
    name: 'Sample',
    roles: 'Designer',
    avoid: 'Gambling',
  })
  const input = {
    webResults: [
      role,
      role,
      { ...role, url: role.url + '/old', expires: '2020-01-01' },
      { ...role, url: role.url + '/2', r: 'Gambling Designer' },
    ],
  }
  const scan = () => search(store, input, () => assert.fail('unexpected fetch'))
  const result = await scan()
  assert.equal(result.untracked, 1)
  assert.equal(result.candidates[0].source, 'example.org')
  await run(store, 'skip', { url: role.url, skipped: true })
  assert.equal((await scan()).untracked, 0)
  await run(store, 'skip', { url: role.url, skipped: false })
  add(store, role)
  assert.equal((await scan()).untracked, 0)
  await assert.rejects(
    search(store, { webResults: [{ ...role, url: 'file:///example' }] }),
  )
})
test('more than eight verified boards can be watched', async (t) => {
  const { store } = fixture(t)
  for (let i = 0; i < 9; i++)
    store.discovery.watch({
      action: 'add',
      slug: 'studio' + i,
      company: 'Studio',
      provider: 'SmartRecruiters',
    })
  assert.equal(store.discovery.boards().length, 9)
})

test('application destinations survive search, add and link-only updates without duplicates', async (t) => {
  const { store, board } = fixture(t)
  const apply = 'https://careers.example.org/apply/123'
  const listing = { ...role, apply }
  const results = await search(store, { webResults: [listing] })
  assert.equal(results.candidates[0].apply, apply)
  const saved = add(store, listing).job
  assert.equal(saved.apply, apply)
  assert.equal(saved.url, role.url)
  assert.equal((await run(store, 'find', { url: apply }))[0].id, saved.id)
  const second = {
    ...listing,
    url: 'https://other.example.org/123',
    r: 'New title',
    apply: apply + '?utm_source=copy',
  }
  assert.equal((await search(store, { webResults: [second] })).untracked, 0)
  assert.equal(add(store, second).changed, false)
  const before = board.list()[0]
  const fresh = apply + '/new'
  const change = record(store, {
    id: saved.id,
    revision: saved.revision,
    s: saved.s,
    apply: fresh,
  })
  assert.equal(change.job.apply, fresh)
  assert.equal(change.job.url, role.url)
  assert.deepEqual(board.list()[0].history, before.history)
  assert.equal(board.list()[0].date, before.date)
  assert.throws(
    () => board.write({ ...second, apply: fresh }),
    /already tracked/,
  )
  assert.throws(
    () =>
      record(store, {
        id: saved.id,
        revision: change.job.revision,
        s: saved.s,
        apply: 'https://user:pw@example.org/apply',
      }),
    /credentials/,
  )
  assert.equal(board.list()[0].apply, fresh)
  await assert.rejects(
    search(store, {
      webResults: [{ ...listing, apply: 'javascript:void(0)' }],
    }),
  )
})
