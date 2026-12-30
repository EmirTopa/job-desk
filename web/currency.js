// Units per EUR, ECB 17 Dec 2026 and CBBH fixed parity. Offline snapshot.
const rates = {
  EUR: 1,
  BAM: 1.95583,
  USD: 1.0711,
  GBP: 0.83848,
  PLN: 4.4565,
  CHF: 0.9302,
}
const symbols = { '€': 'EUR', $: 'USD', '£': 'GBP' }
const currency = $('currency')
const rateKey = 'jobdesk.ecb.v1'
const quotes = ['USD', 'GBP', 'PLN', 'CHF']
let rateDate = '2026-12-17',
  checking = false
function loadRates(rows) {
  const date = rows?.[0]?.date
  if (
    !Array.isArray(rows) ||
    rows.length !== quotes.length ||
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    date < rateDate ||
    date > now() ||
    !Number.isFinite(Date.parse(date))
  )
    return false
  const next = {}
  for (const { base, quote, rate, date: d } of rows) {
    if (
      base !== 'EUR' ||
      d !== date ||
      !quotes.includes(quote) ||
      next[quote] ||
      !Number.isFinite(rate) ||
      rate <= 0
    )
      return false
    next[quote] = rate
  }
  Object.assign(rates, next)
  rateDate = date
  return true
}
try {
  loadRates(JSON.parse(localStorage.getItem(rateKey)))
} catch {}
function rateStatus(state) {
  currency.title =
    'Salary currency · ' + state + ' · ECB ' + rateDate + ' · fixed BAM rate'
  $('refreshRates').title = currency.title + ' · Click to refresh'
  $('refreshRates').textContent = checking
    ? '…'
    : state === 'Offline fallback'
      ? '↻ Offline'
      : '↻'
}
async function refreshRates() {
  if (checking) return
  checking = true
  rateStatus('Checking online')
  let ok = false
  try {
    const res = await fetch(
      'https://api.frankfurter.dev/v2/rates?base=EUR&quotes=USD,GBP,PLN,CHF&providers=ECB',
      {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      },
    )
    if (res.ok) {
      const rows = await res.json()
      ok = loadRates(rows)
      if (ok) localStorage.setItem(rateKey, JSON.stringify(rows))
    }
  } catch {
  } finally {
    checking = false
    rateStatus(ok ? 'Checked online' : 'Offline fallback')
  }
  if (!ok) return
  if ($('sort').value === 'Salary' && !drag) render()
  for (const el of document.querySelectorAll('.rate[title]')) {
    if (el.title && el.lastChild?.nodeType === 3)
      el.lastChild.textContent = displayPay(el.title)
  }
}
$('refreshRates').onclick = refreshRates
window.addEventListener('online', refreshRates)
setInterval(() => {
  if (!document.hidden) refreshRates()
}, 3600000)
try {
  const pref = localStorage.getItem('jobdesk.currency')
  if (Object.hasOwn(rates, pref) || pref === 'Original') currency.value = pref
} catch {}
currency.onchange = () => {
  try {
    localStorage.setItem('jobdesk.currency', currency.value)
  } catch {
    toast('Currency preference could not be saved in this browser.')
  }
  render()
}
function parsePay(raw) {
  const m = raw?.match(
    /^(~|≈\s*|Up to\s+|From\s+)?(?:([$€£]|EUR|USD|GBP|CHF|PLN|BAM)\s*)?(\d[\d,.]*)(k)?(?:\s*[-–—]\s*([$€£])?(\d[\d,.]*)(k)?)?(?:\s*(EUR|USD|GBP|CHF|PLN|BAM)\b)?(.*)$/i,
  )
  if (!m) return
  const [
    ,
    prefix = '',
    lead = '',
    low,
    k1,
    repeat,
    high,
    k2,
    trail = '',
    suffix,
  ] = m
  const code = symbols[lead] || (lead || trail).toUpperCase()
  if (
    !rates[code] ||
    (repeat && symbols[repeat] !== code) ||
    (trail && trail.toUpperCase() !== code) ||
    /^\s*[–—-]|[$€£]/.test(suffix)
  )
    return
  const amount = (s, k) =>
    (Number(s.replace(/,(?=\d{3}\b)/g, '').replace(',', '.')) *
      (k ? 1000 : 1)) /
    rates[code]
  const amounts = [amount(low, k1 || k2)]
  if (high) amounts.push(amount(high, k2 || k1))
  if (amounts.every(Number.isFinite)) return { code, amounts, suffix, prefix }
}
function displayPay(raw) {
  const p = parsePay(raw),
    target = currency.value
  if (!p || target === 'Original' || target === p.code) return raw
  const unit = { EUR: '€', USD: '$', GBP: '£' }[target] || target + ' '
  const format = (x) =>
    (x * rates[target]).toLocaleString('en-GB', { maximumFractionDigits: 0 })
  return (
    '≈ ' +
    p.prefix.replace(/^[~≈]\s*/, '') +
    unit +
    p.amounts.map(format).join('–') +
    p.suffix
  )
}
function salary(j) {
  const p = parsePay(j.pay)
  if (!p) return 0
  const factor = /\/h|per hour/i.test(p.suffix)
    ? 0 // Unknown annual hours. Compare explicit scenarios in Compare pay.
    : /\/mo|per month/i.test(p.suffix)
      ? 12
      : 1
  return p.amounts[0] * factor
}
