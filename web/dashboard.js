let page = 'home',
  dashboardDay = now()
const desk = $('dashboard')
const interviewJob = (j) => indexOfStage(j.s) === 3

function jump(target) {
  if (target === 'interviews') {
    page = 'interviews'
    render()
  } else {
    page = 'board'
    view = 0
    resetFilters()
    fold.clear()
    render()
    if (target === 'due') toggleButton('due', true)
    else if (statuses.includes(target)) filter.value = target
    $('sort').value = target === 'Review' ? 'Newest' : 'Priority'
    render()
  }
  window.scrollTo(0, 0)
}
desk.onclick = (e) => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.jump) return jump(b.dataset.jump)
  const j = find(b.dataset.job)
  if (j) inspectJob(j, Number(b.dataset.tab || 0))
}
function logo(j) {
  const color =
    colors[
      Array.from(j.c).reduce((v, x) => v + x.charCodeAt(0), 0) % colors.length
    ]
  const letters = j.c
    .trim()
    .split(/ +/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
  return (
    '<span class=logo style="background:' +
    color +
    '">' +
    esc(letters) +
    '</span>'
  )
}
function jobRow(j, label, style = '', tab = 0) {
  return (
    '<button class="task ' +
    style +
    '" data-job="' +
    esc(j.id) +
    '" data-tab="' +
    tab +
    '">' +
    logo(j) +
    '<span class=subject><strong>' +
    esc(j.c) +
    '</strong><small>' +
    esc(j.r) +
    '</small></span><span class=action>' +
    esc(label) +
    '</span><span class=arrow>›</span></button>'
  )
}
function panel(title, symbol, content, link = '', target = '', style = '') {
  return (
    '<section class="panel ' +
    style +
    '"><div class=panelHead>' +
    icon(symbol) +
    '<h2>' +
    esc(title) +
    '</h2>' +
    (link
      ? '<button data-jump="' + target + '">' + esc(link) + ' →</button>'
      : '') +
    '</div>' +
    content +
    '</section>'
  )
}
const empty = (text) => '<p class=quiet>' + text + '</p>'
function callInfo(j) {
  // A record date alone is not a scheduled meeting.
  const note = j.watch || ''
  const match = note.match(
    /\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b(?: (\d{4}))?[^\n]*?\d{1,2}:\d{2}/i,
  )
  let day = ''
  if (match) {
    const month =
      'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(match[2].toLowerCase()) /
        3 +
      1
    let year = Number(match[3] || j.date.slice(0, 4))
    if (!match[3] && month === 1 && j.date.slice(5, 7) === '12') year++
    day =
      year +
      '-' +
      String(month).padStart(2, '0') +
      '-' +
      match[1].padStart(2, '0')
  }
  const pending = /awaiting|arrange a time|to be confirmed/i.test(note)
  const past = day ? day < now() : !pending && /outcome unconfirmed/i.test(j.n)
  return {
    j,
    day,
    group: past ? 2 : day ? 0 : 1,
    text: past
      ? 'Check outcome · ' + (day ? short(day) : short(j.date))
      : note || 'Confirm interview details',
  }
}
function callRow({ j, group, text }) {
  const prep = valid(j.prep)
    ? '<a class=prep target=_blank rel=noreferrer href="' +
      esc(j.prep) +
      '">Call notes ' +
      icon('link') +
      '</a>'
    : ''
  return (
    '<div class="call group' +
    group +
    '"><button data-job="' +
    esc(j.id) +
    '">' +
    logo(j) +
    '<span class=subject><strong>' +
    esc(j.c) +
    '</strong><small>' +
    esc(text) +
    '</small></span></button>' +
    prep +
    '<button class=prep data-job="' +
    esc(j.id) +
    '" data-tab="0">Details ›</button></div>'
  )
}
function weekly() {
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now() + 'T12:00')
    d.setDate(d.getDate() + i - 6)
    return {
      key: d.toLocaleDateString('sv-SE'),
      label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
      count: 0,
    }
  })
  for (const j of jobs) {
    const applied =
      j.history?.find((h) => h.s === 'Applied')?.date ||
      (j.s === 'Applied' ? j.date : null)
    const d = dates.find((x) => x.key === applied)
    if (d) d.count++
  }
  const max = Math.max(1, ...dates.map((d) => d.count))
  return (
    '<div class=weekTotal><b>' +
    dates.reduce((n, d) => n + d.count, 0) +
    '</b> applications · ' +
    short(dates[0].key) +
    ' – ' +
    short(now()) +
    '</div><div class=week>' +
    dates
      .map(
        (d) =>
          '<div title="' +
          short(d.key) +
          '"><b>' +
          d.count +
          '</b><i style="height:' +
          Math.max(3, (76 * d.count) / max) +
          'px"></i>' +
          d.label +
          '</div>',
      )
      .join('') +
    '</div>' +
    empty(
      'Uses recorded application dates. Earlier submissions may be missing.',
    )
  )
}
function pipeline() {
  const stages = [
    ['Applied', 0, '#8975e9'],
    ['Interviews', 0, '#649ada'],
    ['Offers & onboarding', 0, '#41ad95'],
    ['Rejected', 0, '#e597ac'],
  ]
  for (const j of jobs) {
    const pos = ['Applied', 'Interview', 'Offer', 'Rejected'].indexOf(
      { Scheduled: 'Interview', Onboarding: 'Offer' }[j.s] || j.s,
    )
    if (pos >= 0) stages[pos][1]++
  }
  const total = stages.reduce((n, s) => n + s[1], 0)
  const pct = (n) => (total ? Math.round((n * 100) / total) + '%' : '—')
  return (
    '<div class=distribution>' +
    stages
      .map(([, n, c]) => '<i style="flex:' + n + ';background:' + c + '"></i>')
      .join('') +
    '</div>' +
    stages
      .map(
        ([label, n, c]) =>
          '<div class=legend><i style="background:' +
          c +
          '"></i>' +
          label +
          '<b>' +
          n +
          '</b></div>',
      )
      .join('') +
    '<div class=ratios><span><b>' +
    pct(total - stages[0][1]) +
    '</b> response</span><span><b>' +
    pct(stages[1][1] + stages[2][1]) +
    '</b> interview or later</span></div>' +
    empty('Estimates from these four statuses. Rejections count as responses.')
  )
}
function renderDashboard() {
  dashboardDay = now()
  $('today').textContent = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const calls = jobs
    .filter(interviewJob)
    .map(callInfo)
    .sort((a, b) => a.group - b.group || a.day.localeCompare(b.day))
  const follow = jobs
    .filter((j) => scope(j.s) === 0 && due(j))
    .sort((a, b) => a.follow.localeCompare(b.follow))
  const todo = jobs
    .filter((j) => j.s === 'To apply')
    .sort((a, b) => Number(!!b.star) - Number(!!a.star) || a.order - b.order)
  const recent = jobs
    .filter((j) => j.s === 'Review')
    .sort((a, b) => b.date.localeCompare(a.date))
  const metric = (n, label, target) =>
    '<span><button data-jump="' +
    target +
    '"><b>' +
    n +
    '</b> ' +
    label +
    '</button></span>'
  if (page === 'interviews') {
    document.querySelector('h1').textContent = 'Interviews'
    $('stats').innerHTML =
      '<span><b>' +
      calls.length +
      '</b> tracked</span>' +
      metric(todo.length, 'to apply', 'To apply')
    desk.innerHTML = ['Upcoming', 'Awaiting confirmation', 'Check outcome']
      .map((title, i) => {
        const rows = calls.filter((c) => c.group === i)
        return panel(
          title + ' · ' + rows.length,
          'calendar',
          rows.map(callRow).join('') || empty('Nothing here right now.'),
        )
      })
      .join('')
    return
  }
  document.querySelector('h1').textContent = profile.name
    ? 'Hello, ' + profile.name
    : 'Today’s dashboard'
  $('stats').innerHTML =
    metric(todo.length, 'to apply', 'To apply') +
    metric(calls.length, 'interviews', 'interviews') +
    metric(follow.length, 'due for follow-up', 'due') +
    metric(recent.length, 'to review', 'Review')
  const reminders = follow
    .slice(0, 3)
    .map((j) => jobRow(j, 'Follow up · ' + short(j.follow), 'reminder', 2))
  const picks = todo
    .filter((j) => !follow.includes(j))
    .slice(0, 4 - reminders.length)
    .map((j) =>
      jobRow(
        j,
        j.drafts?.length ? 'Review drafts' : 'View role',
        '',
        j.drafts?.length ? 1 : 0,
      ),
    )
  const tasks = reminders.concat(picks).join('')
  desk.innerHTML =
    panel(
      'Today’s priorities',
      'bookmark',
      tasks || empty('No applications or follow-ups due.'),
      'Applications',
      'all',
      'tasks',
    ) +
    panel(
      'Interview schedule',
      'calendar',
      calls.slice(0, 4).map(callRow).join('') ||
        empty('No interviews tracked yet.'),
      'All interviews',
      'interviews',
      'schedule',
    ) +
    panel('Application activity', 'send', weekly(), '', '', 'activity') +
    panel('Pipeline', 'layers', pipeline(), '', '', 'pipeline') +
    panel(
      'Latest to review',
      'search',
      recent
        .slice(0, 4)
        .map((j) => jobRow(j, short(j.date)))
        .join('') || empty('No roles waiting for review.'),
      'Review all',
      'Review',
      'recent',
    )
}
setInterval(() => {
  if (page !== 'board' && dashboardDay !== now()) renderDashboard()
}, 60000)
