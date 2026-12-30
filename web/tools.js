const tools = (() => {
  let state,
    positions = new Map()
  const dialog = $('toolbox'),
    body = $('toolBody')
  $('closeTool').onclick = () => dialog.close()
  const call = (command, args = {}) => api('tools', 'POST', { command, args })
  const safe = (fn) => async (e) => {
    $('toolError').textContent = ''
    try {
      await fn(e)
    } catch (err) {
      $('toolError').textContent = err.message
    }
  }
  function button(parent, title, action) {
    const b = document.createElement('button')
    b.className = 'btn'
    b.type = 'button'
    b.textContent = title
    b.onclick = safe(action)
    parent.append(b)
    return b
  }
  const options = (items, v) =>
    items
      .map(
        ([id, label]) =>
          '<option value="' +
          esc(id) +
          '" ' +
          (id === v ? 'selected' : '') +
          '>' +
          esc(label) +
          '</option>',
      )
      .join('')
  const jobsList = (v) =>
    options(
      jobs.map((j) => [
        j.id,
        j.c + ' · ' + j.r + (j.requisition ? ' · ' + j.requisition : ''),
      ]),
      v,
    )
  const field = (key, label, value = '', type = 'text') =>
    '<label>' +
    esc(label) +
    '<input name="' +
    key +
    '" type="' +
    type +
    '" value="' +
    esc(String(value)) +
    '"></label>'
  const text = (...lines) =>
    lines
      .filter(Boolean)
      .map((line) => '<p>' + esc(line) + '</p>')
      .join('')
  const article = (title, ...lines) =>
    '<article><h4>' + esc(title) + '</h4>' + text(...lines) + '</article>'
  const labels = {
    sources: 'Search sources',
    boards: 'Companies to watch',
    firstSearch: 'First search',
    schedule: 'Daily search',
    provider: 'Email provider',
    frequency: 'Email frequency',
  }
  function update(next) {
    state = next
    positions = new Map(next.review.cards.map((j, i) => [j.id, i]))

    const pending = state.setup.pending.map((k) => labels[k].toLowerCase())
    $('progress').textContent =
      (pending.length
        ? 'Setup remaining · ' + pending.join(', ')
        : 'Setup decisions recorded') +
      '   ·   Daily search ' +
      state.schedule.state
  }
  function settings() {
    const { schedule: s, setup: u, digest } = state
    const last = s.last
    body.innerHTML =
      article(
        'Setup',
        ...Object.entries(u.decisions).map(
          ([key, value]) => labels[key] + ' · ' + value,
        ),
        'Ask your assistant to resume setup or revisit a choice.',
      ) +
      article(
        'Daily search · ' + s.state,
        s.requested &&
          'Requested ' +
            s.requested.time +
            ' ' +
            s.requested.zone +
            ' · cap ' +
            s.requested.cap,
        last &&
          [
            last.enabled ? 'Enabled' : 'Disabled',
            last.time,
            last.zone,
            'cap ' + last.cap,
          ].join(' · '),
        last &&
          'Last verified ' +
            new Date(last.verifiedAt).toLocaleString() +
            ' (' +
            s.ageMinutes +
            ' min ago)',
        last && 'Next run ' + (last.nextRun || 'unknown'),
        last && 'Last result ' + (last.outcome || 'unknown'),
        s.conflict &&
          'Your settings or search plan changed. Ask the assistant to check the host task.',
        'Ask your assistant to refresh the schedule. This view uses the last recorded host check.',
      ) +
      article(
        'Email preferences',
        u.provider,
        u.mode,
        digest.checkedAt &&
          'Last daily check ' +
            digest.checkedAt +
            ' · ' +
            digest.count +
            ' threads',
        'Mailbox access requires separate permission.',
      )
  }
  function queue() {
    body.innerHTML = text(
      'Move down swaps two roles. Defer hides a role from review until the selected date. Skipping changes its status.',
    )
    const { cards, orderRevision } = state.review
    if (!cards.length) body.innerHTML += text('No roles waiting for review.')
    cards.forEach((j, i) => {
      const row = document.createElement('article')
      row.innerHTML =
        '<h4>' + esc(j.c + ' · ' + j.r) + '</h4><div class=actions></div>'
      const bar = row.lastChild
      const move = async (until) => {
        accept(
          await call('move', {
            id: j.id,
            revision: j.revision,
            orderRevision,
            until,
          }),
        )
        queue()
      }
      button(bar, 'Details', () => {
        dialog.close()
        inspectJob(find(j.id), 0)
      })
      button(bar, 'Move down', () => move()).disabled = i === cards.length - 1
      const date = document.createElement('input')
      date.type = 'date'
      date.setAttribute('aria-label', 'Defer until')
      bar.append(date)
      button(bar, 'Defer', () => {
        if (!date.value) throw Error('Choose a future date')
        return move(date.value)
      })
      button(bar, 'Skip', async () => {
        if (
          confirm('Move this job to Skipped?') &&
          (await save(j, { s: 'Skipped' }))
        )
          queue()
      })
      body.append(row)
    })
    for (const j of jobs.filter(
      (j) => j.s === 'Review' && j.deferUntil > now(),
    ))
      body.insertAdjacentHTML(
        'beforeend',
        article(j.c + ' · ' + j.r, 'Deferred until ' + j.deferUntil),
      )
  }
  function calls(j) {
    const rounds = state?.rounds.items.filter((r) => r.jobId === j.id) || []
    if (!rounds.length)
      return interviewJob(j)
        ? [
            {
              j,
              group: 1,
              day: '',
              text: j.watch || 'Confirm interview details',
            },
          ]
        : []
    return rounds.map((r) => {
      const instant = r.start && new Date(r.start)
      const group =
        r.state === 'completed'
          ? 3
          : r.state === 'cancelled'
            ? 4
            : !instant
              ? 1
              : instant < Date.now()
                ? 2
                : 0
      return {
        j: { ...j, prep: r.prep || j.prep },
        group,
        day: r.start,
        text: [
          r.title,
          r.state,
          instant &&
            instant.toLocaleString(undefined, { timeZone: r.zone }) +
              ' ' +
              r.zone,
          r.outcome,
          r.follow && 'Follow up ' + r.follow,
        ]
          .filter(Boolean)
          .join(' · '),
      }
    })
  }
  function rounds() {
    if (!jobs.length) {
      body.innerHTML = text('Add a job first.')
      return
    }
    const snapshot = state.rounds
    body.innerHTML = ''
    function edit(r = {}) {
      const f = document.createElement('form')
      f.innerHTML =
        '<div class=fields><label>Application<select name=jobId>' +
        jobsList(r.jobId || jobs.find(interviewJob)?.id) +
        '</select></label>' +
        field('title', 'Round', r.title) +
        '<label>Status<select name=state>' +
        options(
          ['pending', 'scheduled', 'completed', 'cancelled'].map((k) => [k, k]),
          r.state,
        ) +
        '</select></label>' +
        field('start', 'Time with offset, e.g. 2030-06-01T09:00Z', r.start) +
        field(
          'zone',
          'Display time zone',
          r.zone || Intl.DateTimeFormat().resolvedOptions().timeZone,
        ) +
        field('format', 'Format', r.format) +
        field('participants', 'Participants', r.participants) +
        field('prep', 'Preparation link', r.prep, 'url') +
        '<label>Notes<textarea name=notes>' +
        esc(r.notes) +
        '</textarea></label>' +
        field('outcome', 'Outcome', r.outcome) +
        field('follow', 'Expected response', r.follow, 'date') +
        '</div><button class="btn primary">Save round</button>'
      f.onsubmit = safe(async (e) => {
        e.preventDefault()
        await call('rounds', {
          ...Object.fromEntries(new FormData(f)),
          action: 'save',
          revision: snapshot.revision,
          id: r.id,
        })
        accept(await api('jobs'))
        rounds()
      })
      body.replaceChildren(f)
    }
    button(body, 'Add round', () => edit())
    if (!snapshot.items.length)
      body.insertAdjacentHTML(
        'beforeend',
        text(
          'No rounds yet. Add a pending invitation even if the time is unknown.',
        ),
      )
    for (const r of snapshot.items) {
      body.insertAdjacentHTML(
        'beforeend',
        article(
          find(r.jobId)?.c + ' · ' + r.title,
          r.state,
          r.start &&
            new Date(r.start).toLocaleString(undefined, { timeZone: r.zone }) +
              ' ' +
              r.zone,
          r.format,
          r.participants,
          r.notes,
          r.outcome,
          r.follow && 'Follow up ' + r.follow,
        ),
      )
      const row = body.lastChild
      button(row, 'Edit round', () => edit(r))
      button(row, 'Call sheet', async () => {
        const p = await call('prep', { jobId: r.jobId, localExamples: true })
        row.insertAdjacentHTML(
          'beforeend',
          article(
            p.role,
            p.duties,
            ...p.examples.map(
              (e) => e.scope + ' · ' + e.role + ' · ' + e.claim,
            ),
            ...p.questions,
            p.pay,
            ...p.ask,
          ),
        )
      })
    }
  }
  function research() {
    if (!jobs.length) {
      body.innerHTML = text('Add a job first.')
      return
    }
    body.innerHTML =
      '<div class=pair><label>First role<select>' +
      jobsList() +
      '</select></label><label>Second role<select>' +
      jobsList(jobs[1]?.id) +
      '</select></label></div><div class=pair id=comparison></div>'
    const selects = [...body.querySelectorAll('select')]
    const show = safe(async () => {
      const host = $('comparison')
      const results = await call('researchCompare', {
        ids: selects.map((s) => s.value),
      })
      host.innerHTML = results
        .map(
          (j) =>
            '<div>' +
            article(j.employer, j.role, j.pay || 'Pay unknown') +
            (j.facts
              .map((f) =>
                article(
                  f.topic,
                  f.entity + ' · ' + f.scope + ' · ' + f.period,
                  f.type + ' · ' + f.text,
                  f.date,
                  f.source,
                  f.conflict && 'Conflicting evidence',
                  f.stale && 'Refresh needed',
                ),
              )
              .join('') ||
              text(
                'No research yet. Ask your assistant to research this employer.',
              )) +
            '</div>',
        )
        .join('')
    })
    selects.forEach((s) => (s.onchange = show))
    return show()
  }
  async function pay() {
    const terms = await call('pay')
    if (!dialog.open || $('toolTitle').textContent !== 'Compare pay') return
    body.innerHTML =
      terms.items
        .map((t) =>
          article(
            t.agreement,
            [t.currency, t.period, t.basis].join(' · '),
            'Minimum ' +
              (t.minimum ?? 'unknown') +
              ' · Target ' +
              (t.target ?? 'unknown'),
          ),
        )
        .join('') +
      text(
        'Compare two estimates. Hourly scenarios require hours and unpaid weeks. Expenses and benefits are annual.',
      ) +
      '<form><div class=pair>' +
      ['Employee', 'Contractor']
        .map(
          (name, i) =>
            '<fieldset><legend>' +
            name +
            '</legend>' +
            field('agreement', 'Agreement', name) +
            field('amount', 'Amount') +
            field('currency', 'Currency', terms.items[0]?.currency || 'EUR') +
            '<label>Basis<select name=basis>' +
            options(
              ['Gross', 'Invoice', 'Net'].map((k) => [k, k]),
              i ? 'Invoice' : 'Gross',
            ) +
            '</select></label><label>Period<select name=period>' +
            options(
              ['year', 'month', 'hour'].map((k) => [k, k]),
              i ? 'hour' : 'year',
            ) +
            '</select></label>' +
            field('hoursPerWeek', 'Billable hours per week') +
            field('unpaidWeeks', 'Unpaid weeks') +
            field('expenses', 'Expenses') +
            field('benefits', 'Benefits') +
            '</fieldset>',
        )
        .join('') +
      '</div><button class="btn primary">Compare</button><div class=pair></div></form>'
    const f = body.querySelector('form')
    f.onsubmit = safe(async (e) => {
      e.preventDefault()
      const offers = [...f.querySelectorAll('fieldset')].map((set) => {
        const value = (k) => set.querySelector('[name=' + k + ']').value.trim()
        const num = (k) => (value(k) ? Number(value(k)) : null)
        return {
          agreement: value('agreement'),
          currency: value('currency'),
          basis: value('basis'),
          period: value('period'),
          amount: num('amount'),
          source: 'estimate',
          scenarios: [
            Object.fromEntries(
              ['hoursPerWeek', 'unpaidWeeks', 'expenses', 'benefits'].map(
                (k) => [k, num(k)],
              ),
            ),
          ],
        }
      })
      const result = await call('compensation', { offers })
      const fmt = (n) =>
        n == null
          ? 'unknown'
          : n.toLocaleString(undefined, { maximumFractionDigits: 2 })
      f.lastChild.innerHTML = result
        .map((r) =>
          article(
            r.agreement + ' · ' + r.currency + ' ' + r.basis,
            'Annual ' + fmt(r.annual),
            'Monthly ' + fmt(r.monthly),
            'After expenses and benefits ' + fmt(r.adjustedAnnual),
            r.target &&
              'Minimum · ' +
                (r.meetsMinimum === null
                  ? 'unknown'
                  : r.meetsMinimum
                    ? 'met'
                    : 'below'),
            r.target &&
              'Target · ' +
                (r.meetsTarget === null
                  ? 'unknown'
                  : r.meetsTarget
                    ? 'met'
                    : 'below'),
          ),
        )
        .join('')
    })
  }
  async function library() {
    const host = body.appendChild(document.createElement('div'))
    for (const key of ['evidence', 'resumes', 'answers']) {
      const { items } = await call(key)
      host.insertAdjacentHTML(
        'beforeend',
        article(
          {
            evidence: 'Career evidence',
            resumes: 'Résumé versions',
            answers: 'Reusable answers',
          }[key],
          ...items.map((i) =>
            key === 'answers'
              ? [
                  i.question,
                  i.wording || i.reasons.join(', '),
                  i.context,
                  'Review ' + i.review,
                ].join('\n')
              : key === 'resumes'
                ? [
                    i.title,
                    i.current ? 'Current evidence' : 'Review changes',
                    i.sourceStatus === 'independent'
                      ? ''
                      : 'Source PDF ' + i.sourceStatus,
                    find(i.jobId)?.c,
                    i.text,
                  ]
                    .filter(Boolean)
                    .join('\n')
                : [
                    i.role,
                    i.scope,
                    i.approved ? 'Approved' : 'Unverified',
                    i.claim,
                  ].join(' · '),
          ),
          !items.length && 'No entries yet.',
        ),
      )
    }
    host.insertAdjacentHTML(
      'beforeend',
      text(
        'Ask your assistant to add or revise entries. Review wording before reuse.',
      ),
    )
  }
  for (const [title, show] of Object.entries({
    'Setup & schedule': settings,
    'Review queue': queue,
    'Interview rounds': rounds,
    'Compare employers': research,
    'Compare pay': pay,
    'Private library': library,
  })) {
    button($('actions'), title, () => {
      $('toolTitle').textContent = title
      body.replaceChildren()
      dialog.showModal()
      return show()
    })
  }
  dialog.onclose = () => {
    if (!dialog.open) body.replaceChildren()
  }
  return {
    update,
    calls,
    plan: () => state?.schedule.fingerprint,
    position: (j) => positions.get(j.id) ?? Infinity,
  }
})()
