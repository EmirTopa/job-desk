let version = -1,
  writing = false
async function api(path, method = 'GET', data) {
  const res = await fetch('/api/' + path, {
    method,
    headers: { 'X-Job-Desk': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(path === 'match' ? 65000 : 10000),
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Request failed')
  return result
}
function accept(state) {
  if (state.version < version) return
  version = state.version
  jobs = state.jobs
  tools.update(state)
  $('warning').textContent = ''
  $('importBtn').hidden = jobs.length > 0
  $('start').hidden = jobs.length > 0
  render()
}
async function sync() {
  if (writing || document.hidden || drag || modal.open || kit.open) return
  try {
    const current = await api('version')
    if (
      current.version !== version ||
      current.profileRevision !== profile.revision ||
      current.plan !== tools.plan()
    ) {
      const state = await api('jobs')
      if (!writing && !modal.open && !kit.open && !drag) accept(state)
    } else $('warning').textContent = ''
    await syncProfile(current.profileRevision)
  } catch {
    $('warning').textContent =
      'Disconnected. Check the local server before editing.'
  }
}
async function save(j, patch) {
  if (writing) return false
  writing = true
  try {
    const state = j.id
      ? await api('jobs/' + j.id, 'PATCH', { ...patch, revision: j.revision })
      : await api('jobs', 'POST', patch)
    if (patch.s && patch.s !== j.s) {
      view = scope(patch.s)
      resetFilters()
      fold.delete(indexOfStage(patch.s))
    }
    accept(state)
    return true
  } catch (e) {
    alert('Could not confirm save. ' + e.message)
    return false
  } finally {
    writing = false
  }
}
$('newJob').onclick = () => openJob({}, 'Review')
$('backup').onclick = async () => {
  try {
    await api('backup', 'POST', {})
    toast('Local backup created')
  } catch (e) {
    alert(e.message)
  }
}
$('export').onclick = async () => {
  try {
    const { jobs: rows } = await api('jobs')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' }),
    )
    a.download = 'job-desk-' + now() + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  } catch (e) {
    alert(e.message)
  }
}
$('importBtn').onclick = () => $('upload').click()
$('upload').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    const text = await file.text()
    const block = text.match(
      /<script\s+id=["']?data["']?\s+type=["']?application\/json["']?[^>]*>([\s\S]*?)<\/script>/i,
    )
    const rows = JSON.parse(block ? block[1] : text)
    if (!Array.isArray(rows) || !rows.length)
      throw Error('Choose a Job Desk export')
    if (confirm('Import ' + rows.length + ' jobs into the local database?'))
      accept(await api('import', 'POST', rows))
  } catch (e) {
    alert(
      'Import failed. ' +
        (e instanceof SyntaxError ? 'Invalid export' : e.message),
    )
  }
}
setInterval(sync, 2500)
document.addEventListener('visibilitychange', sync)
kit.addEventListener('close', sync)
modal.addEventListener('close', sync)
sync()
refreshRates()
