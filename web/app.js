const $ = (id) => document.getElementById(id),
  paths = {
    pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    casejob:
      'M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2 M8 7V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3 M2 12q10 5 20 0 M12 13v3',
    notice: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6 M12 7v.2',
    calendar: 'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M9 15l2 2 4-4',
    layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
    board: 'M3 4h18v16H3zM9 4v16M15 4v16',
    list: 'M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13',
    plus: 'M12 5v14M5 12h14',
    x: 'M5 5l14 14M5 19L19 5',
    star: 'M12 2l3.1 6.4 7 .9-5.1 5 1.2 7L12 18l-6.2 3.3 1.2-7-5.1-5 7-.9z',
    search: 'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
    link: 'M6 18L18 6M7 6h11v11',
    download: 'M12 3v12m-5-5 5 5 5-5M3 15v6h18v-6',
    file: 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h6',
    money: 'M2 5h20v14H2zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 12h.2M19 12h.2',
    bookmark: 'M6 3h12v18l-6-4-6 4z',
    send: 'M2 10l20-8-8 20-3-9zM11 13 22 2',
    archive: 'M2 4h20v5H2zM4 9v12h16V9M9 13h6',
    edit: 'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4',
  }
const icon = (k) =>
  '<svg aria-hidden="true" class="i" viewBox="0 0 24 24"><path d="' +
  paths[k] +
  '"/></svg>'
document
  .querySelectorAll('[data-i]')
  .forEach((e) => (e.outerHTML = icon(e.dataset.i)))
const lanes = [
  ['Review', 'search', '#935818', '#ffe6bf', '#faf1e5', ['Review']],
  ['To apply', 'bookmark', '#6341c2', '#e5ddff', '#efecfc', ['To apply']],
  ['Applied', 'send', '#166a58', '#ceefe3', '#e6f4f1', ['Applied', 'Referred']],
  [
    'Interviews',
    'calendar',
    '#174793',
    '#c6defd',
    '#e9f2ff',
    ['Interview', 'Scheduled'],
  ],
  [
    'Offers',
    'casejob',
    '#80408e',
    '#efd6fa',
    '#f7edfa',
    ['Offer', 'Onboarding'],
  ],
  ['Backup', 'bookmark', '#6341c2', '#e5ddff', '#efecfc', ['Backup']],
  ['Paused', 'calendar', '#5a6176', '#dfe3ed', '#eceef4', ['Paused']],
  ['Rejected', 'x', '#a33350', '#f8cdda', '#fbeef2', ['Rejected']],
  [
    'Closed',
    'archive',
    '#5a6176',
    '#dfe3ed',
    '#eceef4',
    ['Withdrawn', 'Discarded', 'Skipped'],
  ],
]
const indexOfStage = (s) => lanes.findIndex((l) => l[5].includes(s))
const scope = (s) => (indexOfStage(s) < 5 ? 0 : indexOfStage(s) < 7 ? 1 : 2)
const colors = [
  '#6956df',
  '#27786d',
  '#b1522e',
  '#325bb1',
  '#313247',
  '#9a4676',
  '#306a86',
]
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (x) => '&#' + x.charCodeAt(0) + ';')
const valid = (url) => /^https?:\/\/[^\s]+$/i.test(url)
const now = () => new Date().toLocaleDateString('sv-SE'),
  short = (d) =>
    d
      ? new Date(d + 'T12:00').toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
        })
      : ''
$('today').textContent = new Date().toLocaleDateString('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})
const form = $('edit'),
  field = (k) => form.elements.namedItem(k),
  modal = $('editor'),
  board = $('board'),
  filter = $('filter'),
  kit = $('kit')
const statuses = lanes.flatMap((l) => l[5])
for (const s of statuses) field('s').add(new Option(s, s))
let jobs = [],
  editing,
  drag = '',
  timer,
  fold = new Set(),
  view = 0,
  expanded = false
const toggles = ['paid', 'prepared', 'due', 'direct', 'fav']
const pressed = (id) => $(id).getAttribute('aria-pressed') === 'true'
function toast(msg) {
  $('toast').textContent = msg
  clearTimeout(timer)
  timer = setTimeout(() => ($('toast').textContent = ''), 2800)
}
const payKnown = (j) =>
  /\d/.test(j.pay || '') && !/undisclosed|not listed/i.test(j.pay)
const regions = {
  eu: (j) =>
    /europe|emea|^eu$|germany|greece|poland|cologne|london|vienna|^DE,/i.test(
      j.place || '',
    ),
  global: (j) => j.place === 'Worldwide',
  none: (j) => !j.place,
}
const due = (j) => j.follow && j.follow <= now()
const remotePlace = /remote|worldwide|anywhere|home ?office/i
// City/country label for jobs that need presence on site (Hybrid, On-site or
// an unspecified setup at a concrete place). Remote jobs get no label.
const onSite = (j) =>
  j.mode
    ? j.mode !== 'Remote'
    : Boolean((j.place || '').trim()) && !remotePlace.test(j.place)
const locationLabel = (j) => (onSite(j) ? (j.place || '').trim() : '')
const relocationLabels = {
  Offered: ['Relocation offered', 'yes'],
  'Not offered': ['No relocation', 'no'],
  '': ['Relocation not stated', 'unknown'],
}
function relocationTag(j) {
  if (!onSite(j)) return ''
  const [text, kind] =
    relocationLabels[j.relocation || ''] || relocationLabels['']
  return '<span class="tag reloc ' + kind + '">' + esc(text) + '</span>'
}
function details(j, full = false) {
  const pay = displayPay(j.pay)
  const tags = (j.stack || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
  const chips = full ? tags : tags.slice(0, 3)
  if (!full && tags.length > 3) chips.push('+' + (tags.length - 3))
  const interview = indexOfStage(j.s) === 3
  // Compact cards show the place as a footer label instead, so skip it here.
  const place = full || !locationLabel(j) ? j.place : ''
  return (
    (chips.length
      ? '<div class=chips>' +
        chips.map((t) => '<span>' + esc(t) + '</span>').join('') +
        '</div>'
      : '') +
    '<div class=summary>' +
    (interview && j.watch
      ? '<div class=event>' + icon('calendar') + esc(j.watch) + '</div>'
      : '') +
    (full || place || j.mode
      ? '<div class=detail>' +
        (place || full ? icon('pin') : '') +
        '<span class=geo>' +
        esc(place || (full ? 'Location unknown' : '')) +
        '</span>' +
        (j.mode
          ? '<span class="mode ' +
            esc(j.mode.toLowerCase()) +
            '">' +
            esc(j.mode) +
            '</span>'
          : '') +
        '</div>'
      : '') +
    (payKnown(j) || full
      ? '<div class="detail rate" title="' +
        esc(j.pay || '') +
        '">' +
        icon('money') +
        esc(pay || 'Pay not listed') +
        '</div>'
      : '') +
    (full && j.kind
      ? '<div class=detail>' + icon('casejob') + esc(j.kind) + '</div>'
      : '') +
    '</div>' +
    (full && j.watch && !interview
      ? '<div class=watch>' + icon('notice') + esc(j.watch) + '</div>'
      : '')
  )
}
function card(j) {
  const color =
    colors[
      Array.from(j.c).reduce((v, x) => v + x.charCodeAt(0), 0) % colors.length
    ]
  const letters =
    j.c
      .replace(/[^A-Za-z0-9 ]/g, '')
      .trim()
      .split(/ +/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '•'
  const label =
    j.s === 'To apply'
      ? 'Priority ' + j.order
      : j.s === 'Review'
        ? j.deferUntil > now()
          ? 'Deferred to ' + short(j.deferUntil)
          : j.score
        : [
              'Applied',
              'Interview',
              'Offer',
              'Backup',
              'Paused',
              'Rejected',
            ].includes(j.s)
          ? ''
          : j.s
  const destination = valid(j.apply) ? j.apply : j.url
  const where = expanded ? '' : locationLabel(j)
  const time = j.follow
    ? 'Due ' + short(j.follow)
    : j.s === 'Applied'
      ? 'Applied ' + short(j.date)
      : j.s === 'To apply'
        ? ''
        : short(j.date)
  return (
    '<article tabindex="0" draggable=true class=card data-id="' +
    esc(j.id) +
    '" aria-label="Details for ' +
    esc(j.c + ' ' + j.r) +
    '"><div class=top><div class=logo style="background:' +
    color +
    ';color:white">' +
    esc(letters) +
    '</div><span class=company>' +
    esc(j.c) +
    '</span><button class="star ' +
    (j.star ? 'on' : '') +
    '" aria-label="Star ' +
    esc(j.c) +
    '" aria-pressed="' +
    !!j.star +
    '">' +
    icon('star') +
    '</button></div><div class=role>' +
    esc(j.r) +
    '</div>' +
    details(j, expanded) +
    (onSite(j)
      ? '<div class=labels>' +
        (where
          ? '<span class="tag loc" title="' +
            esc(where) +
            '">' +
            icon('pin') +
            '<span>' +
            esc(where) +
            '</span></span>'
          : '') +
        relocationTag(j) +
        '</div>'
      : '') +
    '<footer>' +
    (label ? '<span class=tag>' + esc(label) + '</span>' : '') +
    (j.drafts?.length
      ? '<button class=draft title="Application drafts">' +
        icon('file') +
        j.drafts.length +
        '</button>'
      : '') +
    (!expanded && j.watch && indexOfStage(j.s) !== 3
      ? '<button class=flag aria-label="Things to check" title="' +
        esc(j.watch) +
        '">' +
        icon('notice') +
        '</button>'
      : '') +
    '<time class="push ' +
    (due(j) ? 'due' : '') +
    '">' +
    esc(time) +
    '</time>' +
    (valid(destination)
      ? '<a target=_blank rel=noreferrer href="' +
        esc(destination) +
        (valid(j.apply)
          ? '" title="Open application">'
          : '" title="Open listing">') +
        icon('link') +
        '</a>'
      : '<button aria-label="Edit job" class=editJob>' +
        icon('edit') +
        '</button>') +
    '</footer></article>'
  )
}
function resetFilters() {
  for (const id of ['filter', 'q', 'region', 'setup']) $(id).value = ''
  for (const id of toggles) toggleButton(id, false)
}
function changeView(v) {
  page = 'board'
  view = v
  resetFilters()
  render()
}
function render() {
  let count = 0
  for (const j of jobs) if (j.s === 'To apply') j.order = ++count
  const available = lanes.filter((l) => scope(l[5][0]) === view)
  const v = filter.value
  filter.replaceChildren(new Option('All statuses', ''))
  for (const s of available.flatMap((l) => l[5])) filter.add(new Option(s, s))
  filter.value = v
  document.querySelectorAll('[data-view]').forEach((b, i) => {
    b.classList.toggle('active', page === 'board' && view === i)
    b.setAttribute('aria-pressed', page === 'board' && view === i)
    b.dataset.label = ['Applications', 'Saved', 'Archive'][i]
    b.textContent =
      b.dataset.label + ' ' + jobs.filter((j) => scope(j.s) === i).length
  })
  $('quick').hidden = page === 'board'
  $('workspace').hidden = page !== 'board'
  $('dashboard').hidden = page === 'board'
  $('start').hidden = jobs.length > 0
  for (const b of document.querySelectorAll('[data-page]')) {
    b.classList.toggle('active', page === b.dataset.page)
    b.setAttribute('aria-pressed', page === b.dataset.page)
  }
  if (page !== 'board') {
    board.replaceChildren()
    renderDashboard()
    return
  }
  document.querySelector('h1').textContent = [
    'Application board',
    'Saved jobs',
    'Archive',
  ][view]
  $('stats').innerHTML =
    available
      .map(
        ([name, , , , , ss]) =>
          '<span><button data-stage="' +
          indexOfStage(ss[0]) +
          '" aria-pressed="' +
          ss.includes(v) +
          '"><b>' +
          jobs.filter((j) => ss.includes(j.s)).length +
          '</b> ' +
          name.toLowerCase() +
          '</button></span>',
      )
      .join('') +
    '<span><b>' +
    jobs.length +
    '</b> total</span>'
  const region = $('region').value,
    setup = $('setup').value,
    q = $('q').value.toLowerCase().trim()
  const selected = ['filter', 'region', 'setup', ...toggles].filter((id) =>
    toggles.includes(id) ? pressed(id) : $(id).value,
  )
  $('chips').innerHTML = selected
    .map(
      (id) =>
        '<button data-remove="' +
        id +
        '">' +
        esc($(id).selectedOptions?.[0]?.text || $(id).textContent) +
        ' ×</button>',
    )
    .join('')
  $('clearFilters').hidden = !(selected.length || q)
  $('filters').textContent =
    'Filters' + (selected.length ? ' (' + selected.length + ')' : '') + ' ▾'
  const subset = jobs.filter((j) => scope(j.s) === view)
  const results = subset.filter(
    (j) =>
      (!v || j.s === v) &&
      (!region || regions[region](j)) &&
      (!setup || (setup === 'none' ? !j.mode : j.mode === setup)) &&
      (!pressed('paid') || payKnown(j)) &&
      (!pressed('prepared') || j.drafts?.length) &&
      (!pressed('due') || due(j)) &&
      (!pressed('direct') || j.direct) &&
      (!pressed('fav') || j.star) &&
      [j.c, j.r, j.n, j.pay, j.s, j.place, j.mode, j.kind, j.stack, j.watch]
        .join(' ')
        .toLowerCase()
        .includes(q),
  )
  $('results').textContent = results.length + ' of ' + subset.length + ' jobs'
  const columns = []
  board.innerHTML =
    available
      .map(([name, i, ink, tint, wash, ss]) => {
        const a = indexOfStage(ss[0]),
          group = results.filter((j) => ss.includes(j.s)),
          sort = $('sort').value
        if (!group.length && (selected.length || q)) return ''
        const closed = fold.has(a)
        columns.push(closed ? '48px' : 'minmax(0,1fr)')
        const newest = (x, y) => y.date.localeCompare(x.date)
        if (sort === 'Salary') group.sort((x, y) => salary(y) - salary(x))
        else if (sort === 'Match score')
          group.sort(
            (x, y) => (parseFloat(y.score) || 0) - (parseFloat(x.score) || 0),
          )
        else if (sort === 'Oldest') group.sort((x, y) => -newest(x, y))
        else if (sort === 'Newest') group.sort(newest)
        else if (a === 0)
          group.sort((x, y) => tools.position(x) - tools.position(y))
        else if (a !== 1)
          group.sort(
            (x, y) => Number(!!due(y)) - Number(!!due(x)) || newest(x, y),
          )
        return (
          '<section class="lane ' +
          (closed ? 'fold' : '') +
          '" data-a="' +
          a +
          '" style="--ink:' +
          ink +
          ';--wash:' +
          wash +
          ';--tint:' +
          tint +
          '"><h2><button class=collapse aria-expanded="' +
          !closed +
          '">' +
          icon(i) +
          name +
          '<span class=count>' +
          group.length +
          '</span></button><button class=push aria-label="Add to ' +
          name +
          '">' +
          icon('plus') +
          '</button></h2><div class=cards>' +
          (group.map(card).join('') ||
            '<div class=empty>' +
              (a === 4 ? 'Offers and onboarding' : 'No jobs here yet') +
              '</div>') +
          '</div></section>'
        )
      })
      .join('') ||
    '<p class=empty>No matches in this view. Try another search or filter.</p>'
  board.style.setProperty('--columns', columns.join(' '))
}
