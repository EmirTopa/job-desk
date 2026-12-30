import { randomUUID, createHash } from 'node:crypto'
import { today, requireValue as check, filled, dateOk } from './setup.js'
import { targets, comparePay } from './compensation.js'

const pick = (x, keys) =>
  Object.fromEntries(
    keys.split(' ').map((k) => {
      const value = x[k] ?? ''
      check(typeof value === 'string' && value.length <= 100000, 'Invalid ' + k)
      return [k, value.trim()]
    }),
  )
const publicLink = (url) =>
  URL.canParse(url) &&
  new URL(url).protocol === 'https:' &&
  !new URL(url).username &&
  !new URL(url).password
function job(store, id) {
  const row = store.list().find((j) => j.id === id)
  check(row, 'Select an existing job')
  return row
}
function rules(store, x) {
  if (x.items) {
    check(Array.isArray(x.items) && x.items.length <= 50)
    const items = x.items.map(
      ({ field, terms, reject = [], required = false, weight = 10 }) => {
        check(
          [
            'r',
            'duties',
            'qualifications',
            'place',
            'eligibility',
            'mode',
            'kind',
          ].includes(field) &&
            Array.isArray(terms) &&
            terms.length &&
            Array.isArray(reject) &&
            [...terms, ...reject].every(filled) &&
            typeof required === 'boolean' &&
            Number.isInteger(weight) &&
            weight > 0 &&
            weight <= 100,
          'Invalid search rule',
        )
        return { field, terms, reject, required, weight }
      },
    )
    store.change('rules', x.revision, () => ({ items }))
  }
  return store.readSection('rules')
}
function round(store, x) {
  const r = pick(
    x,
    'jobId title state start zone format participants prep outcome follow notes',
  )
  job(store, r.jobId)
  check(
    r.title &&
      ['pending', 'scheduled', 'completed', 'cancelled'].includes(r.state),
    'Specify round title and state',
  )
  check(!r.follow || dateOk(r.follow), 'Invalid follow-up')
  check(!r.prep || publicLink(r.prep), 'Use HTTPS for preparation links')
  if (r.zone) new Intl.DateTimeFormat('en', { timeZone: r.zone })
  if (r.start) {
    check(
      r.state !== 'pending' &&
        r.zone &&
        dateOk(r.start.slice(0, 10)) &&
        /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.test(
          r.start,
        ) &&
        Number.isFinite(Date.parse(r.start)),
      'Use an ISO instant with offset and IANA zone',
    )
    r.start = new Date(r.start).toISOString()
  } else check(r.state !== 'scheduled', 'Scheduled rounds need a time')
  return r
}
export function researchView(store, ids) {
  check(Array.isArray(ids))
  const rows = store.readSection('research').data.items || []
  return ids.map((id) => {
    const j = job(store, id)
    const facts = rows
      .filter((f) => f.jobId === id || (!f.jobId && f.employer === j.c))
      .map((f) => ({ ...f, stale: !!f.review && f.review <= today() }))
    for (const f of facts)
      f.conflict = facts.some(
        (g) =>
          f.entity === g.entity &&
          f.topic === g.topic &&
          f.period === g.period &&
          f.text !== g.text,
      )
    return { id, employer: j.c, role: j.r, pay: j.pay || null, facts }
  })
}
function research(store, x) {
  const r = pick(
    x,
    'jobId employer entity scope topic period text type source date review',
  )
  if (r.jobId) r.employer = job(store, r.jobId).c
  check(
    r.employer &&
      r.entity &&
      r.topic &&
      r.text &&
      ['parent', 'subsidiary', 'client', 'contractor', 'employer'].includes(
        r.scope,
      ) &&
      ['claim', 'verified', 'estimate', 'question', 'unknown'].includes(r.type),
    'Specify entity, scope, topic and evidence type',
  )
  check(
    ['unknown', 'question'].includes(r.type) ||
      (publicLink(r.source) && dateOk(r.date)),
    'Dated public source required',
  )
  check(!r.review || dateOk(r.review))
  return r
}
function evidence(x, old) {
  const item = pick(
    x,
    'scope role dates technologies ownership outcomes claim unresolved',
  )
  check(
    item.role &&
      item.claim &&
      ['project', 'employment', 'other'].includes(item.scope),
    'Identify role, scope and claim',
  )
  return {
    ...item,
    approved: x.approved === true && !item.unresolved,
    original: old?.original || item,
    history: old
      ? [
          ...old.history,
          pick(
            old,
            'scope role dates technologies ownership outcomes claim unresolved',
          ),
        ]
      : [],
  }
}
function references(store, ids) {
  check(Array.isArray(ids), 'Specify evidence IDs')
  const entries = store.readSection('evidence').data.items || []
  return ids.map((id) => {
    const e = entries.find((v) => v.id === id)
    check(e?.approved, 'Use approved evidence only')
    return { id, version: e.version }
  })
}
function current(store, item) {
  const entries = store.readSection('evidence').data.items || []
  return item.refs.every((r) =>
    entries.some((e) => e.id === r.id && e.approved && e.version === r.version),
  )
}
function answer(store, x) {
  const a = pick(x, 'question wording context review voice')
  check(
    a.question && a.wording && dateOk(a.review),
    'Question, wording and review date required',
  )
  check(
    x.approved === true && x.restricted !== true && x.declaration !== true,
    'Explicit approval required and assistance must be allowed',
  )
  return { ...a, refs: references(store, x.evidence || []), retired: false }
}
function preview(store, x) {
  const refs = references(store, x.evidence)
  check(refs.length, 'Select approved evidence')
  const items = store.readSection('evidence').data.items
  const document = x.includeSource === true ? store.profile.cv() : null
  if (x.includeSource === true) check(document, 'No attached source PDF')
  const source = document
    ? createHash('sha256').update(document).digest('hex')
    : null
  const text = refs
    .map((r) => {
      const e = items.find((i) => i.id === r.id)
      return [
        e.scope.toUpperCase() + ' · ' + e.role,
        e.dates,
        e.claim,
        e.ownership,
        e.technologies,
        e.outcomes,
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n\n')
  const previous =
    x.previousId &&
    store.readSection('resumes').data.items?.find((i) => i.id === x.previousId)
  if (x.previousId) check(previous, 'Previous version missing')
  return {
    text,
    refs,
    source,
    previousId: previous?.id,
    before: previous?.text,
  }
}
function prep(store, x) {
  const j = job(store, x.jobId)
  const duties = (x.description || j.n || j.stack || '').slice(0, 650)
  const approved = (store.readSection('evidence').data.items || []).filter(
    (e) => e.approved && x.evidence?.includes(e.id),
  )
  const questions = [
    'Which example best shows your fit for ' + j.r + ' at ' + j.c + '?',
    ...(duties
      ? ['How would you handle this requirement? ' + duties.slice(0, 160)]
      : []),
    ...approved.map(
      (e) =>
        'What did you personally own in ' +
        e.role +
        ' and how did you measure the result?',
    ),
    'How would you approach ' +
      (j.stack || 'the first delivery in this role') +
      '?',
  ]
  if (x.mock !== undefined) return { question: questions[x.mock] ?? null }
  return {
    company: j.c,
    role: j.r,
    duties,
    examples: approved.map(({ scope, role, claim }) => ({
      scope,
      role,
      claim,
    })),
    questions,
    pay: j.pay || 'Ask about the range, agreement and pay basis.',
    ask: [
      'What should this role deliver in the first 90 days?',
      'Who makes decisions on the team?',
      'What are the next steps and timing?',
    ],
  }
}
export function notebook(store, cmd, x) {
  if (cmd === 'rules') return rules(store, x)
  if (cmd === 'pay') return targets(store, x)
  if (cmd === 'compensation') return comparePay(targets(store).items, x)
  if (cmd === 'researchCompare') return researchView(store, x.ids)
  if (cmd === 'prep') return prep(store, x)
  if (cmd === 'preview') return preview(store, x)
  check(
    ['rounds', 'research', 'evidence', 'resumes', 'answers'].includes(cmd),
    'Unknown command. See ASSISTANT.md',
  )
  const { revision, data } = store.readSection(cmd)
  const items = data.items || []
  const old = items.find((i) => i.id === x.id)
  if (!x.action) {
    const rows = items.filter((i) => !x.id || i.id === x.id)
    if (cmd === 'answers')
      return {
        revision,
        items: rows.map((i) => {
          const reasons = []
          if (i.retired) reasons.push('retired')
          if (i.review <= today() || !current(store, i) || x.conflict === true)
            reasons.push('review evidence')
          if (x.restricted === true || x.declaration === true)
            reasons.push('applicant only')
          if (
            x.limit !== undefined &&
            (!Number.isInteger(x.limit) ||
              Array.from(i.wording).length > x.limit)
          )
            reasons.push('length')
          if (x.voice && i.voice !== x.voice) reasons.push('voice')
          if (x.context && i.context !== x.context) reasons.push('context')
          return {
            ...i,
            wording: reasons.length ? undefined : i.wording,
            reasons,
          }
        }),
      }
    if (cmd === 'resumes') {
      const pdf = rows.some((i) => i.source) && store.profile.cv()
      const hash = pdf && createHash('sha256').update(pdf).digest('hex')
      return {
        revision,
        items: rows.map((i) => ({
          ...i,
          current: current(store, i),
          sourceStatus: !i.source
            ? 'independent'
            : hash === i.source
              ? 'unchanged'
              : pdf
                ? 'changed'
                : 'missing',
        })),
      }
    }
    return { revision, items: rows }
  }
  check(!x.id || old, 'Unknown entry')
  let item
  store.change(cmd, x.revision, () => {
    if (
      x.action === 'delete' &&
      cmd === 'answers' &&
      old &&
      x.confirmed === true
    )
      return { items: items.filter((i) => i !== old) }
    if (x.action === 'retire' && cmd === 'answers' && old)
      item = { ...old, retired: true }
    else if (x.action === 'link' && cmd === 'resumes' && old) {
      check(
        x.confirmed === true && current(store, old) && !old.jobId,
        'Confirm an unlinked, current version',
      )
      if (old.source) {
        const pdf = store.profile.cv()
        check(
          pdf && createHash('sha256').update(pdf).digest('hex') === old.source,
          'Source changed or missing',
        )
      }
      item = { ...old, jobId: job(store, x.jobId).id }
    } else {
      check(x.action === 'save', 'Unsupported action')
      if (cmd === 'rounds') item = round(store, { ...old, ...x })
      if (cmd === 'research') item = research(store, { ...old, ...x })
      if (cmd === 'evidence')
        item = evidence({ ...old, ...x, approved: x.approved }, old)
      if (cmd === 'answers') item = answer(store, x)
      if (cmd === 'resumes') {
        check(
          !old && filled(x.title) && x.confirmed === true,
          'Confirm a new résumé version',
        )
        const { before, ...draft } = preview(store, x)
        check(
          (x.source ?? null) === draft.source && draft.text === x.text,
          'Preview changed. Review again.',
        )
        item = { title: x.title, ...draft }
      }
    }
    item = {
      ...item,
      id: old?.id || randomUUID(),
      version: (old?.version || 0) + 1,
      updated: today(),
    }
    return {
      items: old ? items.map((i) => (i === old ? item : i)) : [...items, item],
    }
  })
  return { revision: revision + 1, id: item?.id }
}
