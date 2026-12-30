import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore } from '../storage.js'
import { run, search } from '../desk.js'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-workflows-'))
  let store = openStore(dir)
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const cmd = (command, input = {}) => run(store, command, input)
  const add = (i, extra = {}) =>
    cmd('add', {
      c: 'Example ' + i,
      r: 'Designer',
      url: 'https://example.org/' + i,
      ...extra,
    })
  return {
    cmd,
    add,
    store,
    restart: () => {
      store.close()
      store = openStore(dir)
    },
  }
}
test('8 · search readiness survives an interrupted or declined setup without granting access', async (t) => {
  const { cmd, restart } = fixture(t)
  await cmd('configure', {
    revision: 0,
    name: 'Example',
    roles: 'Designer',
    skills: 'Drawing',
    regions: 'Worldwide',
  })
  await cmd('sources', { revision: 0, feeds: ['Himalayas'], web: false })
  restart()
  assert.equal((await cmd('status')).setup.next, 'boards')
  let revision = 0
  for (const [step, state] of [
    ['boards', 'deferred'],
    ['firstSearch', 'declined'],
    ['schedule', 'unavailable'],
  ])
    await cmd('setup', { revision: revision++, step, state })
  restart()
  const { setup } = await cmd('status')
  assert.equal(setup.targetedSearchReady, true)
  assert.equal(setup.next, 'provider')
  assert.equal(setup.decisions.schedule, 'unavailable')
  await cmd('setup', { revision, step: 'provider', state: 'declined' })
  assert.deepEqual((await cmd('setup')).pending, [])
  assert.equal((await cmd('digest', { kind: 'daily' })).allowed, false)
  await assert.rejects(
    cmd('setup', { revision, step: 'schedule', state: 'completed' }),
    /Changed/,
  )
})
test('9 · queue normalises valid filters, errors on typos and preserves due follow-ups', async (t) => {
  const { cmd, add } = fixture(t)
  await add(1, { s: 'Interview', follow: '2000-01-01' })
  await add(2, { s: 'To apply' })
  for (const s of [' Interview ', 'interVIEW', 'To  APply'])
    assert.equal((await cmd('queue', { s })).length, 1)
  assert.equal((await cmd('queue'))[0].s, 'Interview')
  assert.deepEqual(await cmd('queue', { s: 'Offer' }), [])
  for (const s of ['', null, 'Interviews'])
    await assert.rejects(cmd('queue', { s }), /Unknown stage/)
})
test('10 · fake scheduler separates requests, observations, duplicates, stale plans and failed writes', async (t) => {
  const { cmd } = fixture(t)
  const { workspace } = await cmd('schedule')
  const task = {
    time: '08:00',
    zone: 'UTC',
    cap: 4,
    enabled: true,
    id: 'demo',
    workspace,
    planConfirmed: true,
  }
  let revision = 0
  const save = (action, data) =>
    cmd('schedule', { revision: revision++, action, ...data })
  const observe = (...tasks) => save('observe', { tasks })
  assert.equal((await save('request', task)).state, 'unverified')
  assert.equal(
    (await observe({ ...task, workspace: 'other' })).state,
    'unscheduled',
  )
  assert.equal((await observe(task, task)).state, 'duplicates')
  assert.equal((await observe(task)).state, 'verified')
  await cmd('configure', { revision: 0, name: 'Demo' })
  assert.equal((await cmd('schedule')).state, 'stale')
  assert.equal(
    (await observe({ ...task, zone: 'Europe/London' })).state,
    'stale',
  )
  assert.equal((await save('unavailable')).last.id, 'demo')
  assert.equal((await save('failed')).state, 'failed')
})
test('11 · fake connector requires separate account scope and private delivery, groups transient messages and permits revocation', async (t) => {
  const { cmd, add, store } = fixture(t)
  const a = (await add(1, { s: 'Applied' })).job,
    b = (await add(2, { s: 'Scheduled' })).job
  const host = {
    provider: 'Demo',
    accounts: ['A', 'B'],
    connected: true,
    account: 'A',
    boundAccount: 'A',
    readOnly: true,
    kind: 'once',
  }
  const check = (x) => cmd('digest', { ...host, ...x })
  assert.equal((await check({})).allowed, false)
  assert.equal(
    (await check({ requested: true, boundAccount: 'B' })).allowed,
    false,
  )
  const before = store.list()
  assert.equal((await check({ requested: true })).allowed, true)
  assert.equal((await cmd('digest')).revision, 0)
  await cmd('setup', {
    step: 'provider',
    provider: 'Demo',
    revision: 0,
    state: 'completed',
  })
  await cmd('setup', {
    step: 'frequency',
    mode: 'daily',
    revision: 1,
    state: 'completed',
  })
  const daily = {
    kind: 'daily',
    scheduled: true,
    privateDelivery: true,
    permission: 'Job Desk email permission = daily read-only via Demo',
  }
  for (const missing of [
    'connected',
    'privateDelivery',
    'permission',
    'scheduled',
    'account',
    'readOnly',
  ])
    assert.equal((await check({ ...daily, [missing]: false })).allowed, false)
  const result = await check({
    ...daily,
    completed: true,
    revision: 0,
    items: [
      { thread: 'later', ids: [a.id] },
      {
        thread: 'soon',
        deadline: '2030-01-01',
        ids: [a.id],
        body: 'private text',
      },
      { thread: 'soon', ids: [b.id] },
    ],
  })
  assert.equal(result.threads[0].needsReview, true)
  assert.equal(result.threads[0].count, 2)
  assert.deepEqual(Object.keys((await cmd('digest')).data), [
    'checkedAt',
    'count',
  ])
  await cmd('setup', { step: 'frequency', revision: 2, state: 'declined' })
  assert.equal((await check(daily)).allowed, false)
  assert.deepEqual(store.list(), before)
})
test('12 · matching covers archives, changed URLs and names while keeping separate requisitions', async (t) => {
  const { cmd, add } = fixture(t)
  const c = 'Example Design Ltd',
    info = { c, requisition: 'A', place: 'West' }
  await add(1, { ...info, s: 'Rejected' })
  assert.equal((await add(2, info)).why, 'requisition')
  assert.equal((await cmd('find', { c: 'ED' }))[0].s, 'Rejected')
  assert.equal(
    (await cmd('update', { c: 'Example Design', s: 'Applied' })).changed,
    false,
  )
  assert.equal((await add(3, { ...info, requisition: 'B' })).changed, true)
  assert.equal((await cmd('find', { c })).length, 2)
  assert.equal((await cmd('update', { c, s: 'Applied' })).changed, false)
})
test('13 · review swaps persist without history changes and stale reports cannot advance another card', async (t) => {
  const { cmd, add, restart } = fixture(t)
  const a = (await add(1)).job,
    b = (await add(2)).job
  const move = { id: a.id, revision: a.revision, orderRevision: 0 }
  const before = (await cmd('review')).cards
  await cmd('move', move)
  restart()
  assert.deepEqual(await cmd('queue', { s: 'review' }), before.reverse())
  await assert.rejects(cmd('move', move), /Changed/)
  await assert.rejects(cmd('move', {}), /Identify/)
  await cmd('move', { ...move, until: '2099-01-01' })
  assert.equal((await cmd('review')).cards.length, 1)
  const report = { id: b.id, revision: b.revision, s: 'Applied' }
  await cmd('update', report)
  await assert.rejects(cmd('update', report), /revision/)
  assert.equal((await cmd('update', { ...report, revision: 2 })).changed, false)
  assert.deepEqual((await cmd('review')).cards, [])
})
test('14 · structured rules distinguish duties from incidental mentions and count failed and duplicate sources', async (t) => {
  const { cmd, store } = fixture(t)
  await cmd('configure', { revision: 0, name: 'Demo', roles: 'Designer' })
  await cmd('rules', {
    revision: 0,
    items: [
      { field: 'mode', required: true, terms: ['Remote'], reject: ['On-site'] },
      { field: 'duties', terms: ['Drawing'], weight: 25 },
    ],
  })
  const a = {
    c: 'Example',
    r: 'Designer',
    url: 'https://example.org/a',
    mode: 'Remote',
    duties: 'Drawing',
    description: 'Drawing',
  }
  const result = await search(store, {}, async () => ({
    sources: [{ source: 'Demo', failed: true }],
    jobs: [
      a,
      a,
      { ...a, url: a.url + 'b', mode: 'On-site' },
      { ...a, url: a.url + 'c', duties: '' },
      { ...a, url: a.url + 'd', mode: 'Remote or On-site' },
    ],
  }))
  assert.equal(result.coverage.strong, 1)
  assert.equal(result.coverage.verify, 2)
  assert.equal(result.coverage.duplicates, 1)
  assert.equal(result.coverage.excluded.length, 1)
  assert.deepEqual(result.coverage.failures, ['Demo'])
  assert.equal(result.candidates[0].url, a.url)
})
test('15 · legacy pay, unpaid time, unknown rates, invoice and gross boundaries', async (t) => {
  const { cmd } = fixture(t)
  await cmd('configure', {
    revision: 0,
    name: 'Demo',
    minimum: '2000',
    period: 'month',
  })
  assert.equal((await cmd('pay')).items[0].agreement, 'Unspecified')
  const base = {
    agreement: 'Contractor',
    basis: 'Invoice',
    currency: 'EUR',
    period: 'month',
  }
  await cmd('pay', {
    revision: 0,
    items: [{ ...base, minimum: 4000, target: 6000 }],
  })
  const offer = {
    ...base,
    amount: 40,
    source: 'estimate',
    period: 'hour',
    scenarios: [
      {},
      { hoursPerWeek: 30, unpaidWeeks: 4, benefits: 0, expenses: 600 },
    ],
  }
  const [unknown, a, , other, , net] = await cmd('compensation', {
    offers: [offer, { ...offer, currency: 'USD' }, { ...offer, basis: 'Net' }],
  })
  assert.equal(unknown.annual, null)
  assert.equal(a.comparable, 4800)
  assert.equal(a.adjustedAnnual, 57000)
  assert.equal(a.meetsMinimum, true)
  assert.equal(a.meetsTarget, false)
  assert.equal(other.comparable, null)
  assert.equal(net.comparable, null)
})
test('16 · comparison preserves entity scope, differing periods, conflicts and unknowns', async (t) => {
  const { cmd, add } = fixture(t)
  const a = (await add(1)).job,
    b = (await add(2)).job
  const fact = {
    jobId: a.id,
    entity: 'Unit',
    scope: 'subsidiary',
    topic: 'Revenue',
    type: 'claim',
    date: '2025-01-01',
    source: 'https://example.org',
    period: '2024',
    text: '10',
    review: '2025-06-01',
  }
  for (const [revision, row] of [
    fact,
    { ...fact, text: '11' },
    { ...fact, scope: 'parent', entity: 'Parent', period: '2023' },
  ].entries())
    await cmd('research', { ...row, action: 'save', revision })
  const [first, second] = await cmd('researchCompare', { ids: [a.id, b.id] })
  assert.deepEqual(
    first.facts.map((f) => f.conflict),
    [true, true, false],
  )
  assert.ok(first.facts[0].stale)
  assert.deepEqual(second.facts, [])
})
test('17 · separate rounds handle timezone boundaries, notes and rescheduling without inferring a legacy date', async (t) => {
  const { cmd, add, store } = fixture(t)
  const jobId = (await add(1, { s: 'Interview', watch: 'Waiting' })).job.id
  const save = (revision, data) =>
    cmd('rounds', { action: 'save', jobId, revision, ...data })
  const { id } = await save(0, { title: 'Intro', state: 'pending' })
  assert.equal((await cmd('rounds')).items[0].start, '')
  await save(1, {
    id,
    state: 'scheduled',
    start: '2030-05-01T00:30+02:00',
    zone: 'Europe/Paris',
  })
  assert.match((await cmd('rounds')).items[0].start, /2030-04-30/)
  await save(2, { id, start: '2030-05-02T12:00Z' })
  await save(3, { id, state: 'completed', outcome: 'Pass' })
  await save(4, { title: 'Team', state: 'pending' })
  assert.equal((await cmd('rounds')).items.length, 2)
  assert.equal(store.list()[0].watch, 'Waiting')
  assert.ok(
    (await cmd('prep', { jobId, mock: 0 })).question.includes('Designer'),
  )
})
test('18 and 19 · corrected claims invalidate previews, saved versions and answers, never modifying source documents or applications', async (t) => {
  const { cmd, add, store } = fixture(t)
  const jobId = (await add(1)).job.id
  const save = (section, revision, x) =>
    cmd(section, { revision, action: 'save', ...x })
  const { id } = await save('evidence', 0, {
    role: 'Demo',
    scope: 'project',
    claim: 'Built a demo',
    approved: true,
  })
  const evidence = [id],
    draft = await cmd('preview', { evidence })
  assert.match(draft.text, /PROJECT/)
  const version = {
    evidence,
    title: 'First',
    text: draft.text,
    confirmed: true,
  }
  const v = await save('resumes', 0, version)
  await save('resumes', 1, { ...version, title: 'Second' })
  await assert.rejects(
    cmd('resumes', { revision: 2, id: v.id, action: 'link', jobId }),
  )
  await cmd('resumes', {
    revision: 2,
    id: v.id,
    action: 'link',
    jobId,
    confirmed: true,
  })
  const entry = {
    evidence,
    question: 'Example?',
    wording: 'A demo',
    review: '2099-01-01',
  }
  await assert.rejects(save('answers', 0, entry))
  const answer = await save('answers', 0, { ...entry, approved: true })
  for (const x of [
    { limit: 3 },
    { declaration: true },
    { restricted: true },
    { conflict: true },
  ])
    assert.equal((await cmd('answers', x)).items[0].wording, undefined)
  await save('evidence', 1, { id, claim: 'Helped', approved: true })
  assert.equal((await cmd('evidence')).items[0].original.claim, 'Built a demo')
  await assert.rejects(save('resumes', 3, version), /Preview/)
  assert.equal((await cmd('resumes')).items[0].current, false)
  assert.equal((await cmd('answers')).items[0].wording, undefined)
  await cmd('answers', { id: answer.id, action: 'retire', revision: 1 })
  await cmd('answers', {
    id: answer.id,
    action: 'delete',
    confirmed: true,
    revision: 2,
  })
  assert.deepEqual((await cmd('answers')).items, [])
  assert.equal(store.list()[0].s, 'Review')
  await assert.rejects(
    cmd('configure', {
      revision: 0,
      cvPath: join(tmpdir(), 'missing-' + jobId),
    }),
    /ENOENT/,
  )
  assert.equal(store.profile.revision(), 0)
})
