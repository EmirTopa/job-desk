const families = [
  [
    'Coaching and training',
    /\b(mentor\w*|teach\w*|taught|coaching|coached|onboard\w*|train(?:ed|ing)|workshops?|tutor\w*)\b/i,
  ],
  [
    'Customer support',
    /\b(customer support|client support|customer service|tickets?|help ?desk|customer inquiries|client issues|resolving complaints)\b/i,
  ],
  [
    'Project delivery',
    /\b(projects?|deadlines?|milestones?|delivery schedules?|roadmaps?|sprints?|timelines?|rollouts?)\b/i,
  ],
  [
    'Data analysis',
    /\b(data analysis|analy[sz]\w*|reporting|dashboards?|metrics|spreadsheet\w*|sql|excel|insights?|analytics)\b/i,
  ],
  [
    'Team leadership',
    /\b(led|managed|supervised|oversaw|leading|managing|leadership|supervising)\b.{0,45}\b(team\w*|staff|people|engineers|employees|developers|designers)\b/i,
  ],
  [
    'Process improvement',
    /\b(automat\w+|streamlin\w+|process improvement|workflow\w*|optimis\w+|optimiz\w+)\b/i,
  ],
  [
    'Cross-team collaboration',
    /\b(cross[ -]functional|stakeholders?|partnered|collaborat\w*|liais\w+|coordinat\w+)\b/i,
  ],
  [
    'Software delivery',
    /\b(software|programming|developer\w*|apis?|typescript|javascript|react|vue|angular|python|backend|frontend|full.stack)\b/i,
  ],
  [
    'Research and design',
    /\b(user research|usability|prototyp\w*|user interviews|design systems?|wireframes?)\b/i,
  ],
  [
    'Writing and documentation',
    /\b(documentation|writing|wrote|authored|manuals?|technical guides?|copywriting)\b/i,
  ],
  [
    'Quality assurance',
    /\b(quality assurance|quality control|testing|test cases|inspections?|audits?|validat\w+)\b/i,
  ],
]
function split(text) {
  const sentences = text
    .replace(
      /[\w.+-]+@[\w.-]+\.\w+|https?:\/\/\S+|(?:\+?\d[\d ()-]{8,}\d)/g,
      ' ',
    )
    .split(/[\n•●▪►]+|(?<=[.!?;])\s+(?=[A-Z0-9])/u)
  const out = []
  for (const sentence of sentences) {
    let s = sentence.replace(/\s+/g, ' ').trim()
    while (s.length > 320) {
      const cut = Math.max(180, s.lastIndexOf(' ', 320))
      out.push(s.slice(0, cut))
      s = s.slice(cut).trim()
    }
    if (s.length >= 12) out.push(s)
  }
  return [...new Set(out)]
}
export async function extractEvidence({ cv, headline, skills, experience }) {
  const passages = []
  let warning = ''
  if (cv) {
    try {
      const { getDocumentProxy, extractText } = await import('unpdf')
      const pdf = await getDocumentProxy(new Uint8Array(cv), {
        isEvalSupported: false,
      })
      try {
        const pages = Array.from(
          { length: Math.min(12, pdf.numPages) },
          (_, i) => i + 1,
        )
        const { text } = await extractText(pdf, { pages })
        text.forEach((page, i) => {
          for (const s of split(page.slice(0, 30000)))
            passages.push({ origin: 'CV · p. ' + (i + 1), text: s })
        })
        if (pdf.numPages > 12 || passages.length > 80)
          warning = 'CV analysis covers the first 12 pages and 80 passages.'
        if (!passages.length)
          warning = 'No readable CV text. Using profile fields only.'
      } finally {
        await pdf.loadingTask.destroy()
      }
    } catch {
      warning = 'CV unreadable. Using profile fields only.'
    }
  }
  passages.splice(80)
  for (const text of split(experience || '').slice(0, 24))
    passages.push({ origin: 'Experience', text })
  for (const [origin, value] of [
    ['Skills', skills],
    ['Headline', headline],
  ]) {
    if (value?.trim())
      passages.push({ origin, text: value.trim().slice(0, 500) })
  }
  return { passages, warning }
}
function requirements({ title, text }) {
  const items = split(text).filter(
    (s) =>
      !/\b(equal opportunity|discrimination|privacy policy|employee benefits|paid time off|apply now|sexual orientation|protected veteran|race|religion|gender identity)\b/i.test(
        s,
      ),
  )
  const weight = (s) =>
    Number(
      /\b(require\w*|must|experience|proficien\w*|knowledge|responsible|you will|you'll|ability|skills?|years?)\b/i.test(
        s,
      ),
    ) *
      3 +
    Number(families.some(([, re]) => re.test(s))) +
    Number(s.length > 35)
  const lines = items
    .map((s) => ({ s, w: weight(s) }))
    .filter((x) => x.w >= 2)
    .sort((a, b) => b.w - a.w)
    .slice(0, 10)
    .map((x) => x.s)
  return lines.length ? lines : [title]
}
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
export async function analyse(role, source, encode) {
  const needs = requirements(role)
  const vectors = await encode(needs)
  const pairs = []
  for (const [i, need] of needs.entries()) {
    for (const [k, proof] of source.passages.entries()) {
      const family = families.find(
        ([, re]) => re.test(need) && re.test(proof.text),
      )?.[0]
      const similarity = dot(vectors[i], source.vectors[k])
      const strength = similarity + (family && similarity >= 0.25 ? 0.09 : 0)
      pairs.push({
        i,
        k,
        strength,
        skill: family || 'Related experience',
        need,
        proof,
      })
    }
  }
  pairs.sort((a, b) => b.strength - a.strength)
  const used = new Set(),
    matched = new Set(),
    evidence = []
  for (const p of pairs) {
    if (p.strength < 0.39 || matched.has(p.i) || used.has(p.k)) continue
    used.add(p.k)
    matched.add(p.i)
    if (evidence.length < 3)
      evidence.push({ skill: p.skill, need: p.need, proof: p.proof })
  }
  const verify = [
    ...new Set([
      ...needs.filter((s) =>
        /\b(licen[cs]\w*|certifi\w*|degree\w*|security clearance|visa|authori[sz]ation|\w+\+? years?)\b/i.test(
          s,
        ),
      ),
      ...needs.filter((_, i) => !matched.has(i)).slice(0, 2),
    ]),
  ]
  const coverage = Math.round((matched.size * 100) / needs.length)
  const titleOnly = needs.length === 1 && needs[0] === role.title
  return {
    coverage: titleOnly ? 0 : coverage,
    titleOnly,
    matched: matched.size,
    total: needs.length,
    evidence,
    verify,
  }
}
