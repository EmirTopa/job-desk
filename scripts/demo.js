// Keep the demo isolated even when the caller has a configured JOB_DESK_HOME.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { openStore } from '../storage.js'
import { run } from '../desk.js'
import { dataHome } from '../data-home.js'
process.env.JOB_DESK_HOME = mkdtempSync(join(tmpdir(), 'desk-demo-'))
const probe = createServer()
probe.listen(0, '127.0.0.1')
await once(probe, 'listening')
process.env.PORT = String(probe.address().port)
probe.close()
const store = openStore(dataHome())
const cmd = (name, args) => run(store, name, args)
try {
  await cmd('configure', {
    revision: 0,
    name: 'Demo · fictional data',
    roles: 'Designer',
    skills: 'Illustration',
    regions: 'Worldwide',
  })
  const ids = []
  for (const [i, c] of ['Example A', 'Example B', 'Example C'].entries()) {
    const { job } = await cmd('add', {
      c,
      r: i === 1 ? 'Illustrator' : 'Designer',
      s: i === 2 ? 'Interview' : 'Review',
      requisition: 'Demo-' + i,
      url: 'https://example.org/jobs/' + i,
      stack: 'Illustration',
      n: 'Design an illustrated guide.',
    })
    ids.push(job.id)
    await cmd('research', {
      action: 'save',
      revision: i,
      jobId: job.id,
      entity: c,
      scope: 'employer',
      topic: 'Role context',
      text: i === 0 ? 'Design a guide' : 'Team size unknown',
      type: i === 0 ? 'claim' : 'unknown',
      source: 'https://example.org',
      date: '2025-01-01',
    })
  }
  await cmd('rounds', {
    action: 'save',
    revision: 0,
    jobId: ids[2],
    title: 'Portfolio review',
    state: 'pending',
  })
  const { id } = await cmd('evidence', {
    action: 'save',
    revision: 0,
    scope: 'project',
    role: 'Illustration',
    claim: 'Created a fictional map for a design exercise.',
    approved: true,
  })
  const draft = await cmd('preview', { evidence: [id] })
  await cmd('resumes', {
    action: 'save',
    revision: 0,
    title: 'Design sample',
    evidence: [id],
    text: draft.text,
    confirmed: true,
  })
  await cmd('answers', {
    action: 'save',
    revision: 0,
    approved: true,
    evidence: [id],
    question: 'What did you draw?',
    wording: 'I illustrated a fictional map.',
    review: '2099-01-01',
  })
  await cmd('pay', {
    revision: 0,
    items: [
      {
        agreement: 'Employee',
        currency: 'EUR',
        period: 'year',
        basis: 'Gross',
        target: 48000,
      },
    ],
  })
  await cmd('schedule', {
    action: 'request',
    revision: 0,
    zone: 'UTC',
    time: '08:00',
    cap: 5,
  })
} finally {
  store.close()
}
console.log('Temporary demo with fictional records. Press Ctrl+C to stop.')
await import('../server.js')
