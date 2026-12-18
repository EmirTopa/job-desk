const fields = {
  name: 80,
  location: 120,
  headline: 160,
  experience: 4000,
  skills: 1000,
  roles: 500,
  regions: 500,
  eligibility: 500,
  avoid: 500,
  minimum: 12,
}
const choices = {
  currency: ['EUR', 'USD', 'GBP', 'PLN', 'CHF', 'BAM'],
  period: ['year', 'month', 'hour'],
  basis: ['Gross', 'Net'],
  seniority: [
    'Any',
    'Entry',
    'Junior',
    'Mid-level',
    'Senior',
    'Lead',
    'Principal',
    'Management',
  ],
}
const groups = {
  work: ['Remote', 'Hybrid', 'On-site'],
  contracts: ['Full-time', 'Part-time', 'Contract', 'Freelance', 'Internship'],
}
function invalid(field) {
  throw Object.assign(Error('Invalid ' + field), { status: 400 })
}
function validate(data) {
  const result = {}
  for (const [field, limit] of Object.entries(fields)) {
    const value = data[field] ?? ''
    if (typeof value !== 'string' || value.length > limit) invalid(field)
    result[field] = value.trim()
  }
  if (!result.name) invalid('display name')
  if (
    result.minimum &&
    (!/^\d+(\.\d{1,2})?$/.test(result.minimum) || Number(result.minimum) <= 0)
  )
    invalid('minimum pay')
  for (const [field, options] of Object.entries(choices)) {
    result[field] = data[field] ?? options[0]
    if (!options.includes(result[field])) invalid(field)
  }
  for (const [field, options] of Object.entries(groups)) {
    const list = data[field] ?? []
    if (!Array.isArray(list) || list.some((item) => !options.includes(item)))
      invalid(field)
    result[field] = [...new Set(list)]
  }
  return result
}
export function profileStore(db, snapshot) {
  db.exec(`CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL,
    body TEXT NOT NULL, cv BLOB
  )`)
  const read = () => {
    const row = db
      .prepare(
        'SELECT revision,body,cv IS NOT NULL AS attached FROM profile WHERE id=1',
      )
      .get()
    return row
      ? {
          ...JSON.parse(row.body),
          revision: row.revision,
          hasCv: !!row.attached,
        }
      : { revision: 0 }
  }
  const revision = () =>
    db.prepare('SELECT revision FROM profile WHERE id=1').get()?.revision ?? 0
  const cv = () => db.prepare('SELECT cv FROM profile WHERE id=1').get()?.cv
  function save(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data))
      invalid('profile')
    const body = JSON.stringify(validate(data))
    let pdf
    if (data.cv !== undefined && data.cv !== null) {
      if (typeof data.cv !== 'string') invalid('CV')
      pdf = Buffer.from(data.cv, 'base64')
      if (
        pdf.length > 5 * 1024 * 1024 ||
        pdf.toString('base64') !== data.cv ||
        pdf.subarray(0, 5).toString() !== '%PDF-' ||
        !pdf.subarray(-1024).includes('%%EOF')
      )
        invalid('PDF file (5 MB maximum)')
    }
    if (revision()) snapshot()
    db.exec('BEGIN IMMEDIATE')
    try {
      if (revision() !== data.revision)
        throw Object.assign(
          Error(
            'Your profile changed in another tab. Close and reopen it to see the latest version.',
          ),
          { status: 409 },
        )
      const file = data.cv === undefined ? cv() : pdf
      db.prepare('INSERT OR REPLACE INTO profile VALUES(1,?,?,?)').run(
        data.revision + 1,
        body,
        file ?? null,
      )
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    return read()
  }
  return { read, save, cv, revision }
}
