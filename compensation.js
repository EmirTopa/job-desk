import { requireValue as check, filled, dateOk } from './setup.js'
const amount = (n) => Number.isFinite(n) && n >= 0
function pay(x) {
  check(
    filled(x.agreement) &&
      /^[A-Z]{3}$/.test(x.currency) &&
      ['year', 'month', 'hour'].includes(x.period) &&
      ['Gross', 'Net', 'Invoice'].includes(x.basis),
    'Specify agreement, currency, period and basis',
  )
}
export function targets(store, x = {}) {
  if (x.items) {
    check(Array.isArray(x.items))
    const seen = new Set()
    const items = x.items.map((t) => {
      pay(t)
      check(
        !seen.has(t.agreement) &&
          (amount(t.minimum) || amount(t.target)) &&
          [t.minimum, t.target].every((v) => v == null || amount(v)),
        'Supply a unique agreement and valid amounts',
      )
      seen.add(t.agreement)
      const { agreement, currency, period, basis, minimum, target } = t
      return { agreement, currency, period, basis, minimum, target }
    })
    store.change('pay', x.revision, () => ({ items }))
  }
  const { data, revision } = store.readSection('pay')
  const { minimum, currency, period, basis } = store.profile.read()
  const legacy = minimum
    ? [
        {
          agreement: 'Unspecified',
          minimum: Number(minimum),
          currency,
          period,
          basis,
        },
      ]
    : []
  return {
    revision,
    items: data.items ?? legacy,
    legacy: !data.items && !!legacy.length,
  }
}
function factor(x, a) {
  if (x.period === 'year') return 1
  if (x.period === 'month') return 12
  return Number.isFinite(a.hoursPerWeek) &&
    a.hoursPerWeek > 0 &&
    a.hoursPerWeek <= 168 &&
    amount(a.unpaidWeeks) &&
    a.unpaidWeeks < 52
    ? a.hoursPerWeek * (52 - a.unpaidWeeks)
    : null
}
export function comparePay(terms, { offers }) {
  check(Array.isArray(offers), 'Supply offers')
  return offers.flatMap((o) => {
    pay(o)
    check(
      amount(o.amount) &&
        ['advertised', 'estimate', 'negotiation'].includes(o.source),
      'Specify amount and source',
    )
    const target = terms.find((t) => t.agreement === o.agreement)
    return (o.scenarios?.length ? o.scenarios : [{}]).map((a) => {
      const annualFactor = factor(o, a)
      const annual = annualFactor ? o.amount * annualFactor : null
      const adjusted =
        annual !== null && amount(a.expenses) && amount(a.benefits)
          ? annual - a.expenses + a.benefits
          : null
      const rate = a.rate
      const conversion =
        o.currency === target?.currency
          ? 1
          : rate?.to === target?.currency &&
              dateOk(rate?.date) &&
              filled(rate?.source) &&
              Number.isFinite(rate.value) &&
              rate.value > 0
            ? rate.value
            : null
      const period = target && factor(target, a)
      const comparable =
        target && o.basis === target.basis && conversion
          ? o.period === target.period
            ? o.amount * conversion
            : annual !== null && period
              ? (annual * conversion) / period
              : null
          : null
      const tax = a.tax
      const takeHome =
        annual !== null &&
        o.basis !== 'Net' &&
        filled(tax?.jurisdiction) &&
        filled(tax?.source) &&
        dateOk(tax?.date) &&
        amount(tax?.deductions) &&
        amount(a.expenses)
          ? annual - tax.deductions - a.expenses
          : null
      return {
        agreement: o.agreement,
        source: o.source,
        amount: o.amount,
        currency: o.currency,
        basis: o.basis,
        period: o.period,
        assumptions: a,
        annual,
        monthly: annual === null ? null : annual / 12,
        adjustedAnnual: adjusted,
        estimatedAnnualTakeHome: takeHome,
        target,
        comparable,
        meetsMinimum:
          comparable !== null && amount(target.minimum)
            ? comparable >= target.minimum
            : null,
        meetsTarget:
          comparable !== null && amount(target.target)
            ? comparable >= target.target
            : null,
      }
    })
  })
}
