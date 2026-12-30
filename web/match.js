const clean = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/front[\s-]end/g, 'frontend')
    .replace(/back[\s-]end/g, 'backend')
    .replace(/full[\s-]stack/g, 'fullstack')
    .replace(/\.js\b/g, 'js')
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim()
const has = (text, term) =>
  !!term && (' ' + text + ' ').includes(' ' + term + ' ')
const parts = (v) => [
  ...new Set(
    String(v || '')
      .split(/[,;\n|]/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
]
const levels = [
  ['Principal', /\b(principal|staff)\b/],
  ['Management', /\b(manager|director|head of)\b/],
  ['Lead', /\blead\b/],
  ['Senior', /\b(senior|sr)\b/],
  ['Junior', /\b(junior|jr)\b/],
  ['Entry', /\b(entry|intern|graduate)\b/],
  ['Mid-level', /\b(mid|intermediate)\b/],
]
const annual = { year: 1, month: 12, week: 52, fortnight: 26, hour: 2080 }
export function listingKey(value) {
  try {
    const url = new URL(value)
    for (const key of [...url.searchParams.keys()])
      if (/^(utm_|ref$|source$|gclid$|fbclid$)/i.test(key))
        url.searchParams.delete(key)
    url.searchParams.sort()
    return (
      url.hostname.replace(/^www\./, '') +
      url.pathname.replace(/\/+$/, '') +
      url.search
    )
  } catch {
    return ''
  }
}
export function searchText(job) {
  return clean(
    [
      job.r,
      job.c,
      job.place,
      job.mode,
      job.kind,
      job.tags,
      job.description,
    ].join(' '),
  )
}
export function containsKeywords(job, q) {
  const text = searchText(job)
  return clean(q)
    .split(' ')
    .every((word) => text.includes(word))
}
export function assess(job, p, rates) {
  const title = clean(job.r),
    text = searchText(job),
    good = [],
    checks = [],
    miss = []
  const exclusions = parts(p.avoid).filter((s) => has(text, clean(s)))
  const roles = parts(p.roles || p.headline),
    skills = parts(p.skills)
  let total = 0,
    points = 0
  function weigh(weight, value, reason) {
    total += weight
    points += weight * (value ?? 0.45)
    if (reason)
      (value === null ? checks : value >= 0.6 ? good : miss).push(reason)
  }
  if (roles.length) {
    let top = 0
    for (const role of roles) {
      const words = clean(role)
        .split(' ')
        .filter(
          (x) =>
            x &&
            !/^(senior|junior|sr|jr|mid|level|lead|principal|staff|and|or|the)$/.test(
              x,
            ),
        )
      if (!words.length) continue
      const hits = words.filter(
        (w) =>
          has(title, w) ||
          (['developer', 'engineer'].includes(w) &&
            /\b(developer|engineer)\b/.test(title)),
      )
      // A shared modifier such as "product" cannot establish the occupation.
      const profession = words.find((w) =>
        /^(developer|engineer|designer|manager|analyst|scientist|architect|specialist|consultant|accountant|writer|recruiter|nurse|researcher)$/.test(
          w,
        ),
      )
      const overlap = hits.length / words.length
      top = Math.max(
        top,
        profession && !hits.includes(profession) ? 0 : overlap,
      )
    }
    weigh(
      40,
      top,
      top === 1
        ? 'Role matches'
        : top > 0
          ? 'Partial title match'
          : 'Different role',
    )
  }
  for (const rule of p.rules || []) {
    const raw = job[rule.field] || ''
    const terms = rule.terms.map(clean)
    const matched = terms.some((t) => has(clean(raw), t))
    const conflict = rule.reject?.some((t) => has(clean(raw), clean(t)))
    const reason = rule.field + ' · ' + (raw.slice(0, 140) || 'unknown')
    if (rule.required) {
      if (conflict && !matched) exclusions.push(reason)
      else if (!matched || conflict) checks.push('Verify ' + reason)
      else good.push(reason)
    } else
      weigh(
        rule.weight,
        conflict && matched ? null : conflict ? 0 : matched ? 1 : null,
        reason,
      )
  }
  const hits = skills.filter((s) => has(text, clean(s)))
  if (skills.length)
    weigh(
      25,
      Math.min(1, hits.length / Math.min(skills.length, 4)),
      hits.length ? null : 'No listed skill overlap',
    )
  if (hits.length) good.push(hits.slice(0, 5).join(', '))
  if (p.seniority && p.seniority !== 'Any') {
    const found = job.levels?.length
      ? job.levels
      : levels.filter(([, re]) => re.test(title)).map(([level]) => level)
    weigh(
      12,
      found.length
        ? Number(found.some((s) => clean(s) === clean(p.seniority)))
        : null,
      found.length ? found.join(' / ') + ' level' : 'Check level',
    )
  }
  if (p.work?.length)
    weigh(
      12,
      job.mode ? Number(p.work.includes(job.mode)) : null,
      job.mode || 'Check work setup',
    )
  if (p.contracts?.length) {
    const types = p.contracts.filter((s) => has(clean(job.kind), clean(s)))
    const known = /full time|part time|contract|freelance|internship/.test(
      clean(job.kind),
    )
    weigh(
      8,
      types.length ? 1 : known ? 0 : null,
      types.join(', ') || (known ? 'Different contract' : 'Check contract'),
    )
  }
  const regions = parts(p.regions || p.location)
  if (regions.length) {
    const worldwide = job.place === 'Worldwide'
    const area = clean(job.place)
    const aligned = regions.some((s) => has(area, clean(s)))
    weigh(
      16,
      aligned || worldwide ? 1 : null,
      worldwide ? 'Worldwide' : aligned ? 'Location listed' : 'Check location',
    )
  }
  if (job.zones?.length) checks.push('Check time zone')
  if (p.eligibility) checks.push('Confirm work eligibility')
  if (p.minimum) {
    const c = job.comp
    if (!c) weigh(15, null, 'Pay unknown')
    else if (
      p.basis === 'Net' ||
      p.period === 'hour' ||
      c.period === 'hour' ||
      !rates[c.code] ||
      !rates[p.currency] ||
      !annual[c.period]
    )
      weigh(15, null, 'Check pay basis')
    else {
      const threshold =
        (((Number(p.minimum) * annual[p.period]) / rates[p.currency]) *
          rates[c.code]) /
        annual[c.period]
      if (c.high && c.high < threshold) weigh(15, 0, 'Below pay target')
      else if (c.low >= threshold) weigh(15, 1, 'Meets pay target')
      else weigh(15, null, 'Confirm pay range')
    }
  }
  if (exclusions.length) miss.unshift('Excluded · ' + exclusions.join(', '))
  const score = total ? Math.round((100 * points) / total) : null
  return { score, good, checks, miss, exclusions, hits }
}
