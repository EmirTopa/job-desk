const evidenceDialog = $('evidence')
const evidenceCache = new Map()
let lastRevision = -1,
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
  if (evidenceDialog.open) evidenceDialog.close()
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
async function showComparison(j) {
  resetComparisons()
  const id = ++requestId
  if (!comparisonFor(j)) {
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
