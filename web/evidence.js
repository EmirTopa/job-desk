const evidenceDialog = $('evidence')
const evidenceCache = new Map()
let batchActive = false,
  stopBatch = false,
  runMessage = '',
  lastRevision = -1,
  requestId = 0
const aiText = (j) => (j.description || '').slice(0, 16000)
const evidenceKey = (j) =>
  JSON.stringify([profile.revision, j.r, j.c, aiText(j)])
function comparisonFor(j) {
  return evidenceCache.get(evidenceKey(j))
}
function resetComparisons() {
  if (lastRevision === profile.revision) return
  lastRevision = profile.revision
  evidenceCache.clear()
  runMessage = ''
  stopBatch = true
  if (evidenceDialog.open) evidenceDialog.close()
}
function comparisonButton(j, i) {
  const entry = comparisonFor(j)
  const label = entry
    ? entry.matched + ' of ' + entry.total + ' related · See evidence'
    : 'Compare with CV'
  return (
    '<button class="compareOne" data-compare="' +
    i +
    '">' +
    icon('file') +
    label +
    '</button>'
  )
}
function updateComparisonBar(rows, loading) {
  resetComparisons()
  const n = rows.filter((x) => x.ai).length
  $('compareAll').disabled = loading || batchActive || !rows.length
  $('compareAll').textContent =
    n === rows.length && n
      ? 'Rank by CV'
      : 'Compare ' + (rows.length - n || '') + ' jobs'
  $('aiProgress').textContent =
    runMessage ||
    (n
      ? n + ' compared · ' + rows.length + ' results'
      : 'Compare CV and profile experience locally.')
  $('aiStop').hidden = !batchActive
}
async function requestMatches(rows) {
  const revision = profile.revision
  const result = await api('match', 'POST', {
    revision,
    roles: rows.map((j) => ({ title: j.r, text: aiText(j) })),
  })
  if (profile.revision !== result.revision)
    throw Error('Profile updated. Run the comparison again.')
  rows.forEach((j, i) => {
    if (evidenceCache.size >= 500)
      evidenceCache.delete(evidenceCache.keys().next().value)
    evidenceCache.set(evidenceKey(j), {
      ...result.matches[i],
      warning: result.warning,
    })
  })
}
async function compareAll(rows, draw) {
  if (batchActive) return
  const pending = rows.filter((j) => !comparisonFor(j))
  stopBatch = false
  batchActive = true
  const revision = profile.revision
  try {
    for (let i = 0; i < pending.length; i += 4) {
      if (stopBatch || revision !== profile.revision || page !== 'discover')
        break
      runMessage = 'Comparing locally · ' + i + ' of ' + pending.length
      $('aiProgress').textContent = runMessage
      $('aiStop').hidden = false
      $('compareAll').disabled = true
      await requestMatches(pending.slice(i, i + 4))
    }
    if (page === 'discover' && revision === profile.revision) {
      $('discoverySort').value = 'ai'
      runMessage = stopBatch
        ? 'Stopped. Completed comparisons are available.'
        : comparisonFor(rows[0])?.warning || ''
    }
  } catch (e) {
    runMessage = e.message
  } finally {
    batchActive = false
    draw()
  }
}
$('aiStop').onclick = () => {
  stopBatch = true
  $('aiProgress').textContent = 'Finishing the current group…'
}
function showEvidence(title, content) {
  $('evidenceTitle').textContent = title
  $('evidenceContent').innerHTML = content
  if (!evidenceDialog.open) evidenceDialog.showModal()
  evidenceDialog.scrollTop = 0
}
$('evidenceClose').onclick = () => evidenceDialog.close()
evidenceDialog.onclose = () => {
  requestId++
  $('evidenceContent').replaceChildren()
}
$('aiInfo').onclick = () => {
  showEvidence(
    'How CV matching works',
    '<p>Job Desk compares passages in your CV, headline, experience and skills with up to ten selected statements per listing. MiniLM runs on this computer. Text never goes to an AI service.</p><p>CV relevance ranks by the share of selected statements with related evidence. Each passage counts once. The original fit score still measures your preferences.</p><p>Examples are suggestions. Verify specific tools, qualifications, dates and seniority. English text works best. Scans need a text version in Profile.</p><p>Results stay in memory until you reload or change your profile.</p>',
  )
}
async function showComparison(j) {
  resetComparisons()
  const id = ++requestId
  if (!comparisonFor(j)) {
    if (batchActive)
      return showEvidence(
        'Comparison in progress',
        '<p>Finish or stop the current comparison first.</p>',
      )
    showEvidence(
      'Comparing locally…',
      '<p>Reading your profile and comparing it with this role.</p>',
    )
    try {
      await requestMatches([j])
    } catch (e) {
      if (id === requestId && evidenceDialog.open)
        showEvidence('CV comparison', '<p>' + esc(e.message) + '</p>')
      return
    }
    if (page === 'discover') window.renderDiscovery()
  }
  const item = comparisonFor(j)
  if (!item || id !== requestId) return
  const evidence = item.evidence
    .map(
      (pair) =>
        '<section><h4>' +
        esc(pair.skill) +
        '</h4><small>Role</small><p>' +
        esc(pair.need) +
        '</p><small>' +
        esc(pair.proof.origin) +
        '</small><blockquote>' +
        esc(pair.proof.text) +
        '</blockquote></section>',
    )
    .join('')
  const gaps = item.verify.map((line) => '<li>' + esc(line) + '</li>').join('')
  showEvidence(
    'CV comparison',
    '<h3>' +
      esc(j.r) +
      '</h3><p>' +
      esc(j.c) +
      '</p>' +
      (item.warning ? '<p class=aiWarning>' + esc(item.warning) + '</p>' : '') +
      (item.titleOnly
        ? '<p class=aiWarning>Only the title could be compared. Add job requirements in Notes for better results.</p>'
        : '') +
      '<div class=aiCount>' +
      item.matched +
      ' of ' +
      item.total +
      ' selected statements have related evidence</div>' +
      '<p>Check each connection. Related experience alone does not confirm qualifications or years of experience.</p>' +
      (evidence ? '<h4>Potentially transferable skills</h4>' + evidence : '') +
      (gaps ? '<h4>Check manually</h4><ul>' + gaps + '</ul>' : ''),
  )
}
