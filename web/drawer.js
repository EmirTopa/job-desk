function openJob(j = {}, s = 'To apply') {
  editing = j
  form.reset()
  $('mail').hidden = !valid(j.mail)
  $('mail').href = valid(j.mail) ? j.mail : '#'
  $('heading').textContent = j.id ? 'Edit job' : 'Add job'
  for (let k of [
    'c',
    'r',
    's',
    'date',
    'follow',
    'n',
    'url',
    'apply',
    'prep',
    'pay',
    'place',
    'requisition',
    'mode',
    'relocation',
    'kind',
    'stack',
    'watch',
  ])
    field(k).value = j[k] || { date: now(), s }[k] || ''
  $('visit').hidden = !valid(j.url)
  $('visit').href = valid(j.url) ? j.url : '#'
  modal.showModal()
}
field('url').oninput = () => {
  let u = field('url').value
  $('visit').hidden = !valid(u)
  $('visit').href = valid(u) ? u : '#'
}
form.onsubmit = async (e) => {
  e.preventDefault()
  const j = Object.fromEntries(new FormData(form))

  if (j.s !== editing.s && j.date === editing.date) j.date = now()
  const patch = Object.fromEntries(
    Object.entries(j).filter(([k, x]) => x !== (editing[k] ?? null)),
  )
  if (!(await save(editing, patch))) return
  modal.close()
  if (kit.open) inspectJob(find(editing.id))
  toast(j.c + ' · ' + j.s)
}
$('cancel').onclick = $('closeBtn').onclick = () => modal.close()
function toggleButton(id, active) {
  $(id).classList.toggle('active', active)
  $(id).setAttribute('aria-pressed', String(active))
}
for (let k of ['list', 'kanban'])
  $(k).onclick = () => {
    board.classList.toggle('list', k === 'list')
    for (let b of ['list', 'kanban']) $(b).classList.toggle('active', b === k)
  }
const find = (id) => jobs.find((j) => j.id === id)
$('views').onclick = (e) => {
  if (!e.target.matches('button')) return
  if (e.target.dataset.page) {
    page = e.target.dataset.page
    render()
  } else changeView(+e.target.dataset.view)
}
$('stats').onclick = (e) => {
  const b = e.target.closest('button')
  if (!b) return
  if (page !== 'board') {
    jump(b.dataset.jump)
    return
  }
  const a = +b.dataset.stage,
    ss = lanes[a][5]
  resetFilters()
  fold.delete(a)
  render()
  board.querySelector('[data-a="' + a + '"]').scrollIntoView({ block: 'start' })
}
$('add').onclick = () => openJob({}, ['To apply', 'Backup', 'Rejected'][view])
$('q').oninput =
  filter.onchange =
  $('region').onchange =
  $('setup').onchange =
  $('sort').onchange =
    render
$('sort').title =
  'Salary compares starting amounts in EUR per year, assuming 12 months or 2,080 hours'
for (const id of toggles)
  $(id).onclick = () => {
    toggleButton(id, !pressed(id))
    render()
  }
$('chips').onclick = (e) => {
  const id = e.target.dataset.remove
  if (!id) return
  if (toggles.includes(id)) toggleButton(id, false)
  else $(id).value = ''
  render()
}
$('clearFilters').onclick = () => {
  resetFilters()
  render()
}
$('filters').onclick = $('done').onclick = () => {
  $('options').hidden = !$('options').hidden
  $('filters').setAttribute('aria-expanded', !$('options').hidden)
}
$('density').onclick = () => {
  expanded = !expanded
  toggleButton('density', expanded)
  $('density').textContent = expanded ? 'Detailed' : 'Compact'
  render()
}
function inspectJob(j, tab = 0) {
  const link = (url, label) =>
    valid(url)
      ? '<a class=btn target=_blank rel=noreferrer href="' +
        esc(url) +
        '">' +
        label +
        icon('link') +
        '</a>'
      : ''
  const paragraph = (label, value) =>
    value ? '<h4>' + label + '</h4><p>' + esc(value) + '</p>' : ''
  const drafts = j.drafts || []
  const activity = [...(j.history || [])]
    .reverse()
    .map(
      (h) =>
        '<div class=entry>' +
        esc(h.date) +
        ' · ' +
        esc(h.from ? h.from + ' → ' + h.s : h.s) +
        '</div>',
    )
    .join('')
  let content
  if (tab === 0)
    content =
      link(j.prep, 'Preparation notes') +
      details(j, true) +
      '<button class="btn compareOne" id=compareSaved>Compare with CV</button>' +
      paragraph('Match score', j.score) +
      paragraph('Follow up', j.follow) +
      paragraph('Notes', j.n)
  if (tab === 1)
    content =
      (profile.hasCv
        ? '<div class="flex actions"><button class=btn id=jobCv>Download CV</button></div>'
        : '') +
      paragraph('Before sending', j.check) +
      (drafts.length
        ? drafts
            .map(
              ([label, t], i) =>
                '<div class=answer><div class=flex><strong id="a' +
                i +
                '">' +
                esc(label) +
                '</strong><button class="btn push" aria-live=polite>Copy</button></div><textarea readonly aria-labelledby="a' +
                i +
                '" rows=2>' +
                esc(t) +
                '</textarea></div>',
            )
            .join('')
        : '<p>No drafts saved for this job.</p>')
  if (tab === 2)
    content =
      paragraph('Record date', j.date) +
      paragraph('Follow up', j.follow) +
      link(j.mail, 'View email in Gmail') +
      '<h4>Status history</h4>' +
      (activity || '<p>No changes recorded in this preview yet.</p>') +
      paragraph('Notes', j.n)
  kit.innerHTML =
    '<div class="flex bar"><h3 id=kitTitle>' +
    esc(j.c) +
    '</h3><button id=editJob class=btn>Edit job</button><button aria-label="Close details" id=exitKit>' +
    icon('x') +
    '</button></div><div class=role>' +
    esc(j.r) +
    '</div><div class="flex actions"><select id=stage aria-label="Job status">' +
    statuses
      .map(
        (s) =>
          '<option ' + (j.s === s ? 'selected' : '') + '>' + s + '</option>',
      )
      .join('') +
    '</select>' +
    link(j.apply, 'Open application') +
    (j.url !== j.apply
      ? link(j.url, valid(j.apply) ? 'Original listing' : 'Open listing')
      : '') +
    '</div><div class="flex tabs">' +
    [
      'Overview',
      'Application' + (drafts.length ? ' · ' + drafts.length : ''),
      'Activity',
    ]
      .map(
        (t, i) =>
          '<button data-tab="' +
          i +
          '" class="' +
          (tab === i ? 'active' : '') +
          '">' +
          t +
          '</button>',
      )
      .join('') +
    '</div>' +
    content
  if (!kit.open) kit.showModal()
  if ($('compareSaved'))
    $('compareSaved').onclick = () =>
      showComparison({
        ...j,
        description: [j.stack, j.n].filter(Boolean).join('\n'),
      })
  if ($('jobCv')) $('jobCv').onclick = downloadCv
  kit.scrollTop = 0
  $('exitKit').onclick = () => kit.close()
  $('editJob').onclick = () => openJob(j)
  $('stage').onchange = async (e) => {
    const s = e.target.value
    if (!(await save(j, { s, date: now() }))) {
      e.target.value = j.s
      return
    }
    inspectJob(find(j.id), tab)
  }
  kit
    .querySelectorAll('[data-tab]')
    .forEach((b) => (b.onclick = () => inspectJob(j, +b.dataset.tab)))
  for (const area of kit.querySelectorAll('textarea')) {
    area.style.height = Math.min(area.scrollHeight + 4, 360) + 'px'
    const b = area.previousElementSibling.querySelector('button')
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(area.value)
        b.textContent = 'Copied'
      } catch {
        area.focus()
        area.select()
        b.textContent = 'Press Ctrl+C'
      }
      setTimeout(() => (b.textContent = 'Copy'), 2000)
    }
  }
}
kit.onclick = (e) => {
  if (e.target === kit && e.clientX < kit.getBoundingClientRect().left)
    kit.close()
}
kit.onclose = () => kit.replaceChildren()
board.onclick = (e) => {
  if (e.target.closest('a')) return
  const el = e.target.closest('article'),
    lane = e.target.closest('section')
  if (el) {
    const j = find(el.dataset.id)
    if (e.target.closest('.star')) save(j, { star: !j.star })
    else if (e.target.closest('.editJob')) openJob(j)
    else inspectJob(j, e.target.closest('.draft') ? 1 : 0)
  } else if (lane) {
    const a = +lane.dataset.a
    if (e.target.closest('.push')) openJob({}, lanes[a][5][0])
    else if (e.target.closest('.collapse')) {
      fold.has(a) ? fold.delete(a) : fold.add(a)
      render()
    }
  }
}
board.onkeydown = (e) => {
  if (e.target.matches('article') && ['Enter', ' '].includes(e.key)) {
    e.preventDefault()
    e.target.click()
  }
}
board.ondragstart = (e) => {
  if (e.target.matches('article')) {
    drag = e.target.dataset.id
    e.dataTransfer.setData('text/plain', drag)
  }
}
board.ondragover = (e) => {
  let l = e.target.closest('.lane')
  if (l && drag) {
    e.preventDefault()
    document
      .querySelectorAll('.over')
      .forEach((x) => x.classList.remove('over'))
    l.classList.add('over')
  }
}
board.ondragend = () => {
  drag = ''
  document.querySelectorAll('.over').forEach((x) => x.classList.remove('over'))
}
board.ondrop = (e) => {
  e.preventDefault()
  let l = e.target.closest('.lane'),
    j = find(drag)
  board.ondragend()
  if (!l || !j) return
  let ss = lanes[l.dataset.a][5]
  if (ss.includes(j.s)) return
  openJob(j)
  field('s').value = ss[0]
  field('date').value = now()
  field('s').focus()
}
