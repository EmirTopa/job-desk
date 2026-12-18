let profile = { revision: -1 }
const profileDialog = $('profileDialog'),
  profileForm = $('profileForm')
const sections = [...profileForm.querySelectorAll('.fields')]
const tabs = [...$('profileTabs').querySelectorAll('button')]
const inputFor = (k) => profileForm.elements.namedItem(k)
let sectionIndex = 0,
  pendingCv,
  savingProfile = false,
  profileEdited = false
profileForm.addEventListener('input', () => {
  profileEdited = true
})
profileDialog.addEventListener('close', () => {
  void sync()
})
function updateProfile(data) {
  if (data.revision < profile.revision) return
  const old = profile
  profile = data
  resetComparisons()
  $('profileButton').disabled = false
  $('profileButton').querySelector('span').textContent = data.name || 'Profile'
  if (data.currency && data.currency !== old.currency) {
    let remembered = false
    try {
      remembered =
        old.revision === -1 &&
        localStorage.getItem('jobdesk.profileCurrency') === data.currency &&
        !!localStorage.getItem('jobdesk.currency')
      localStorage.setItem('jobdesk.profileCurrency', data.currency)
      if (!remembered) localStorage.setItem('jobdesk.currency', data.currency)
    } catch {}
    if (!remembered) currency.value = data.currency
  }
  if (version >= 0) render()
}
async function syncProfile(revision) {
  if (savingProfile || profile.revision >= revision) return
  if (
    profileDialog.open &&
    (profileEdited || pendingCv !== undefined)
  ) {
    $('profileError').textContent =
      'Profile changed elsewhere. Your edits are still here. Copy them before closing and reopening the latest profile.'
    return
  }
  const data = await api('profile')
  if (savingProfile || data.revision <= profile.revision) return
  if (profileDialog.open) {
    if (profileEdited || pendingCv !== undefined) return
    profileDialog.close()
    toast('Profile updated')
  }
  updateProfile(data)
}
function selected(group) {
  return [
    ...profileForm.querySelectorAll('input[name="' + group + '"]:checked'),
  ].map((el) => el.value)
}
function showSection(index) {
  sectionIndex = index
  if (sectionIndex === sections.length - 1) scanRequest()
  sections.forEach((panel, i) => {
    panel.hidden = i !== sectionIndex
    tabs[i].setAttribute('aria-current', i === sectionIndex ? 'true' : 'false')
  })
  $('profileError').textContent = ''
  const f = inputFor
  const location = [...selected('work'), ...selected('contracts')].join(' · ')
  $('searchSummary').textContent = [
    f('roles').value || 'Open to any role',
    f('regions').value,
    location,
  ]
    .filter(Boolean)
    .join('\n')
  profileDialog.scrollTop = 0
}
function openProfile() {
  profileForm.reset()
  profileEdited = false
  pendingCv = undefined
  for (const el of profileForm.elements) {
    if (!el.name) continue
    if (el.type === 'checkbox')
      el.checked = profile[el.name]?.includes(el.value) || false
    else if (profile[el.name] !== undefined) el.value = profile[el.name]
  }
  if (!profile.currency && currency.value !== 'Original')
    inputFor('currency').value = currency.value
  updateCv()
  showSection(0)
  profileDialog.showModal()
  inputFor('name').focus()
}
function updateCv() {
  const file = pendingCv === undefined ? profile.hasCv : !!pendingCv
  $('cvName').textContent =
    pendingCv?.name || (file ? 'CV attached' : 'Add a CV')
  $('chooseCv').textContent = file ? 'Replace' : 'Choose PDF'
  $('viewCv').hidden = !file
  $('dropCv').hidden = !file
}
$('chooseCv').onclick = () => $('cvFile').click()
$('cvFile').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  if (
    file.size > 5 * 1024 * 1024 ||
    (await file.slice(0, 5).text()) !== '%PDF-' ||
    !(await file.slice(-1024).text()).includes('%%EOF')
  ) {
    $('profileError').textContent = 'Choose a PDF up to 5 MB.'
    return
  }
  $('profileError').textContent = ''
  pendingCv = file
  updateCv()
}
$('dropCv').onclick = () => {
  pendingCv = null
  updateCv()
}
async function downloadCv() {
  try {
    let blob = profileDialog.open && pendingCv
    if (!blob) {
      const response = await fetch('/api/profile/cv', {
        headers: { 'X-Job-Desk': '1' },
      })
      if (!response.ok) throw Error()
      blob = await response.blob()
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'CV.pdf'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  } catch {
    alert('Could not download the CV. Check the local server.')
  }
}
$('viewCv').onclick = downloadCv
function closeProfile() {
  if (savingProfile) return
  profileDialog.close()
  pendingCv = undefined
  profileForm.reset()
}
$('profileClose').onclick = closeProfile
profileDialog.oncancel = (e) => {
  e.preventDefault()
  closeProfile()
}
$('profileButton').onclick = openProfile

tabs.forEach((tab, i) => (tab.onclick = () => showSection(i)))
function encodeCv(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(Error('Could not read the PDF.'))
    reader.readAsDataURL(file)
  })
}
profileForm.onsubmit = async (e) => {
  e.preventDefault()
  if (savingProfile) return
  for (let i = 0; i < sections.length; i++) {
    for (const el of sections[i].querySelectorAll('input,textarea,select')) {
      if (el.name === 'name')
        el.setCustomValidity(el.value.trim() ? '' : 'Enter a display name.')
      if (!el.checkValidity()) {
        showSection(i)
        el.reportValidity()
        return
      }
    }
  }
  const data = Object.fromEntries(new FormData(profileForm))
  data.work = selected('work')
  data.contracts = selected('contracts')
  data.revision = profile.revision
  savingProfile = true
  $('profileSave').disabled = true
  try {
    if (pendingCv !== undefined)
      data.cv = pendingCv ? await encodeCv(pendingCv) : null
    const saved = await api('profile', 'PUT', data)
    updateProfile(saved)
    profileDialog.close()
    pendingCv = undefined
    profileForm.reset()
    toast('Profile saved')
  } catch (err) {
    $('profileError').textContent = err.message
    $('profileError').scrollIntoView({ block: 'nearest' })
  } finally {
    savingProfile = false
    $('profileSave').disabled = false
  }
}

function scanRequest() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  $('scanPrompt').value =
    'Please set up one daily Job Desk search at ' +
    ($('scanTime').value || '08:00') +
    ' (' +
    zone +
    '). Follow DAILY.md in this checkout. Use my local preferences to find and evaluate new openings. Save up to ' +
    $('scanLimit').value +
    ' strong new matches to Review. Never submit applications or send messages. Check for an existing task first and confirm the next run.'
  $('copyStatus').textContent = 'Nothing scheduled here.'
}
$('scanTime').oninput = $('scanLimit').onchange = scanRequest
$('copyScan').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('scanPrompt').value)
    $('copyStatus').textContent = 'Copied. Send it in your assistant chat.'
  } catch {
    $('scanPrompt').select()
    $('copyStatus').textContent = 'Copy the selected request.'
  }
}
