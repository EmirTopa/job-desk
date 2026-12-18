import { assess, listingKey, containsKeywords } from './match.js'

const area = $('discover'),
  list = $('openings')
let results = null,
  activeQuery = '',
  loading = false,
  limit = 12,
  error = '',
  updated = 0
let scored = [],
  pending = false
const visibleAt = (j) => !j.expires || j.expires > Date.now()
const byDate = (a, b) => b.job.published - a.job.published
function draw() {
  if (page !== 'discover') return
  const tracked = new Set(
    jobs
      .flatMap((j) => [listingKey(j.url), listingKey(j.apply)])
      .filter(Boolean),
  )
  const queue = new Set()
  let hidden = 0,
    trackedCount = 0
  scored = []
  for (const job of results?.jobs || []) {
    const key = listingKey(job.url)
    if (!key || queue.has(key) || !visibleAt(job)) continue
    queue.add(key)
    if (tracked.has(key)) {
      trackedCount++
      continue
    }
    const history = $('historyFilter').value
    if (
      Boolean(job.skipped) !== (history === 'skip') ||
      (history === 'new' && !job.firstSeen) ||
      (history === 'week' &&
        (!job.published || job.published < Date.now() - 7 * 86400000))
    )
      continue
    if ($('sourceFilter').value && job.source !== $('sourceFilter').value)
      continue
    if (
      $('localSearch').value &&
      !containsKeywords(job, $('localSearch').value)
    )
      continue
    const match = assess(job, profile, rates)
    if (match.exclusions.length && !$('showExcluded').checked) {
      hidden++
      continue
    }
    if (
      $('matchFilter').value === 'strong' &&
      (match.score < 70 || match.miss.length)
    )
      continue
    if ($('matchFilter').value === 'paid' && !job.pay) continue
    if ($('matchFilter').value === 'remote' && job.mode !== 'Remote') continue
    scored.push({ job, match, ai: comparisonFor(job) })
  }
  scored.sort(
    (a, b) =>
      Number(!!a.match.exclusions.length) -
        Number(!!b.match.exclusions.length) ||
      ($('discoverySort').value === 'ai'
        ? (b.ai?.coverage ?? -1) - (a.ai?.coverage ?? -1)
        : 0) ||
      ($('discoverySort').value === 'new'
        ? 0
        : (b.match.score ?? 0) - (a.match.score ?? 0)) ||
      byDate(a, b),
  )
  $('stats').innerHTML =
    '<span><b>' +
    scored.length +
    '</b> results</span><span><b>' +
    trackedCount +
    '</b> already tracked</span><span><b>' +
    hidden +
    '</b> excluded</span>'
  const summary = [
    profile.roles || profile.headline,
    profile.regions,
    profile.work?.join(' · '),
  ]
    .filter(Boolean)
    .join(' · ')
  $('matchSummary').textContent =
    summary ||
    (profile.skills
      ? 'Matching your skills'
      : 'Add target roles and skills to personalise results.')
  $('discoveryStatus').textContent =
    error ||
    (loading
      ? 'Looking for openings…'
      : (activeQuery ? 'Himalayas search for “' + activeQuery + '” · ' : '') +
        (results?.sources || [])
          .map(
            (s) =>
              (s.company || s.source) +
              ' ' +
              (s.failed
                ? 'unavailable'
                : (s.stale
                    ? 'offline copy · '
                    : s.partial
                      ? 'partial · '
                      : '') +
                  new Date(s.time).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })),
          )
          .join('   /   '))
  $('resetFeed').hidden = !activeQuery
  $('showMore').hidden = scored.length <= limit
  $('loadFeed').disabled = loading
  $('onlineSubmit').disabled = loading
  $('sourceFilter').disabled = !!activeQuery
  updateComparisonBar(scored, loading)
  list.innerHTML = scored
    .slice(0, limit)
    .map(({ job: j, match: m }, i) => {
      const score = m.score === null ? 'Unranked' : m.score + '% fit'
      const reasons = [
        [m.good, 'yes', 'Matches'],
        [m.miss, 'no', 'Mismatch'],
        [m.checks, 'maybe', 'Check'],
      ]
        .map(([values, kind, title]) =>
          values.length
            ? '<div class="' +
              kind +
              '"><b>' +
              title +
              '</b> ' +
              esc(values.join(' · ')) +
              '</div>'
            : '',
        )
        .join('')
      const posted = !j.published
        ? 'Date unknown'
        : new Date(j.published).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'short',
          })
      return (
        '<article class=opening><div class=flex>' +
        logo(j) +
        '<strong>' +
        esc(j.c) +
        '</strong><span class="fit push ' +
        (m.miss.length ? 'caution' : '') +
        '">' +
        score +
        '</span></div>' +
        '<h3>' +
        esc(j.r) +
        '</h3><div class=location>' +
        esc(
          [j.mode, j.place, j.kind].filter(Boolean).join(' · ') ||
            'Location unspecified',
        ) +
        '</div>' +
        (j.pay
          ? '<div class=payline title="' +
            esc(j.pay) +
            '">' +
            esc(displayPay(j.pay)) +
            '</div>'
          : '') +
        '<div class=reasons>' +
        reasons +
        '</div>' +
        comparisonButton(j, i) +
        '<details><summary>Job details</summary><p>' +
        esc(j.description || 'See the original listing for details.') +
        '</p>' +
        (j.zones.length
          ? '<p>UTC offsets · ' + esc(j.zones.join(', ')) + '</p>'
          : '') +
        '</details>' +
        '<div class="flex openingFoot"><a target=_blank rel=noreferrer href="' +
        esc(j.url) +
        '">' +
        esc(j.source) +
        ' ' +
        icon('link') +
        '</a><small>' +
        esc(posted) +
        (j.possibleRepost
          ? ' · Possible repost'
          : j.firstSeen
            ? ' · New'
            : '') +
        '</small>' +
        '<button class="btn push" data-skip="' +
        i +
        '">' +
        (j.skipped ? 'Restore' : 'Skip') +
        '</button><button class="btn" data-save="' +
        i +
        '" data-status="Review">Review</button><button class="btn primary" data-save="' +
        i +
        '" data-status="To apply">To apply</button></div></article>'
      )
    })
    .join('')
  if (!scored.length && !loading) {
    const offline = !results || results.sources.every((s) => s.failed)
    list.innerHTML =
      '<div class="panel empty">' +
      (offline
        ? 'Could not reach the job sources. Try again shortly.'
        : 'No new roles match these filters. Try a broader search or check excluded jobs.') +
      '</div>'
  }
}
async function load(q = '') {
  if (loading) return
  loading = true
  error = ''
  draw()
  try {
    const data = await api('discover', 'POST', { q })
    if (data.sources.every((s) => s.failed))
      throw Error('Job sources unavailable. Try again soon.')
    $('sourceFilter').replaceChildren(
      new Option('All sources', ''),
      ...Array.from(
        new Set(data.sources.map((s) => s.source)),
        (name) => new Option(name, name),
      ),
    )
    results = data
    activeQuery = q
    updated = Date.now()
    limit = 12
    $('sourceFilter').value = ''
    $('localSearch').value = ''
    $('matchFilter').value = ''
  } catch (e) {
    error = e.message + (results ? ' Showing previous results.' : '')
  } finally {
    loading = false
    draw()
  }
}
window.renderDiscovery = () => {
  document.querySelector('h1').textContent = 'Discover jobs'
  if (!loading && (!results || Date.now() - updated >= 3600000))
    load(activeQuery)
  else draw()
}
$('searchOnline').onsubmit = (e) => {
  e.preventDefault()
  const q = $('keywords').value.trim()
  if (q) load(q)
}
$('loadFeed').onclick = () => load(activeQuery)
$('resetFeed').onclick = () => {
  $('keywords').value = ''
  load()
}
$('profileMatch').onclick = openProfile
$('showMore').onclick = () => {
  limit += 12
  draw()
}
for (const id of [
  'sourceFilter',
  'matchFilter',
  'historyFilter',
  'discoverySort',
  'showExcluded',
  'localSearch',
]) {
  $(id).oninput = () => {
    limit = 12
    draw()
  }
}
list.onclick = async (e) => {
  const compare = e.target.closest('[data-compare]')
  if (compare)
    return showComparison(scored[Number(compare.dataset.compare)].job)
  const skip = e.target.closest('[data-skip]')
  if (skip && !pending) {
    const job = scored[Number(skip.dataset.skip)]?.job
    if (!job) return
    pending = true
    skip.disabled = true
    try {
      const result = await api('skip', 'POST', {
        url: job.url,
        skipped: !job.skipped,
      })
      job.skipped = result.skipped
      toast(job.skipped ? 'Skipped · Find it under Skipped' : 'Restored')
    } catch (e) {
      toast(e.message)
    } finally {
      pending = false
      draw()
    }
    return
  }
  const btn = e.target.closest('[data-save]')
  if (!btn || pending) return
  const entry = scored[Number(btn.dataset.save)]
  if (!entry || !visibleAt(entry.job)) {
    draw()
    return
  }
  const { job: j, match: m } = entry
  pending = true
  btn.disabled = true
  try {
    const ok = await save(
      {},
      {
        c: j.c,
        r: j.r,
        s: btn.dataset.status,
        url: j.url,
        place: j.place,
        kind: j.kind,
        mode: j.mode,
        stack: j.tags.slice(0, 160),
        pay: j.pay || '',
        score: m.score === null ? '' : m.score + '%',
        n:
          j.source +
          ' · ' +
          (j.published
            ? new Date(j.published).toISOString().slice(0, 10)
            : 'Date unknown') +
          '\n' +
          j.description,
        watch: [
          ...m.miss.filter((reason) => !reason.startsWith('Excluded · ')),
          ...m.checks,
        ]
          .join(' · ')
          .slice(0, 150),
      },
    )
    if (ok) toast(j.c + ' · ' + btn.dataset.status)
  } finally {
    pending = false
    btn.disabled = false
  }
}
setInterval(() => {
  if (page === 'discover' && scored.some(({ job }) => !visibleAt(job))) draw()
}, 60000)
if (page === 'discover') window.renderDiscovery()
$('compareAll').onclick = () =>
  compareAll(
    scored.map((entry) => entry.job),
    draw,
  )
