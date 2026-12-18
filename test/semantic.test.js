import test from 'node:test'
import assert from 'node:assert/strict'
import { analyse, extractEvidence } from '../semantic.js'
import { loadEncoder } from '../model.js'
import { createMatcher } from '../ai.js'

test('a missing profile or stale revision cannot start analysis', async () => {
  const run = createMatcher({ read: () => ({ revision: 0 }) })
  await assert.rejects(run({ revision: 0, roles: [] }), { status: 400 })
  const roles = [{ title: 'Designer', text: 'Design products.' }]
  await assert.rejects(run({ revision: 1, roles }), { status: 409 })
  await assert.rejects(run({ revision: 0, roles }), { status: 400 })
})
test('one passage cannot cover multiple requirements and credentials stay visible', async () => {
  const passages = [
    { origin: 'Experience', text: 'Led a design team for two years.' },
  ]
  const result = await analyse(
    {
      title: 'Lead',
      text: 'You must have five years of leadership experience. You must have a degree in design.',
    },
    { passages, vectors: [[1, 0]] },
    async () => [
      [1, 0],
      [1, 0],
    ],
  )
  assert.equal(result.matched, 1)
  assert.equal(result.total, 2)
  assert.equal(result.verify.length, 2)
  assert.deepEqual(result.evidence[0].proof, passages[0])
})
test('fallback uses profile experience and ignores contact fields', async () => {
  const result = await extractEvidence({
    name: 'Private',
    eligibility: 'Private',
    experience: 'Ran training workshops for cashiers.',
  })
  assert.deepEqual(result.passages, [
    { origin: 'Experience', text: 'Ran training workshops for cashiers.' },
  ])
})
test(
  'local model connects skills across industries and leaves unrelated licensing for review',
  { skip: process.env.JOB_DESK_TEST_AI !== '1' },
  async () => {
    const encode = await loadEncoder()
    const source = await extractEvidence({
      experience:
        'Taught new retail employees how to use the checkout software and ran weekly workshops. Built Excel dashboards to analyse weekly store sales and inventory.',
    })
    source.vectors = await encode(source.passages.map((p) => p.text))
    const result = await analyse(
      {
        title: 'Customer Success',
        text: 'You will deliver product training and onboard new clients. Analyse customer usage data and prepare monthly reports. Must have a nursing licence and three years in healthcare.',
      },
      source,
      encode,
    )
    assert.equal(result.coverage, 67)
    assert.deepEqual(result.evidence.map((e) => e.skill).sort(), [
      'Coaching and training',
      'Data analysis',
    ])
    assert.match(result.verify[0], /nursing/)
  },
)
