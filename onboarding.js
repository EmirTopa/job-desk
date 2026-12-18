import { readFile, writeFile, access, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const headings = {
  Skills:
    /^(?:(?:core|key|technical|professional|relevant) )?(?:skills|competencies|expertise|technologies)\b/i,
  Experience:
    /^(?:(?:relevant|work|professional|employment|career|industry) )?(?:experience|history|employment)\b/i,
  Projects: /^(?:(?:key|personal|selected|relevant|notable) )?projects\b/i,
  Education: /^(?:education|qualifications|academic background)\b/i,
}

export function checkResume(pages, includeText = false) {
  const text = pages.join('\n\n')
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const sections = Object.entries(headings).map(([section, re]) => ({
    section,
    line: lines.findIndex((line) => line.length < 70 && re.test(line)) + 1,
  }))
  const detected = sections
    .filter((s) => s.line)
    .sort((a, b) => a.line - b.line)
    .map((s) => s.section)
  const checks = []
  if (!text.trim())
    checks.push('No extractable text. Request a text PDF or pasted content.')
  else {
    if (pages.some((p) => p.trim().length < 60))
      checks.push(
        'Very little text on at least one page. Check for scans or missing content.',
      )
    if (!/[\w.+-]+@[\w.-]+\.\w+/.test(text))
      checks.push('Email not detected in extracted text.')
    if (!/\b(?:19|20)\d{2}\b/.test(text))
      checks.push('Check whether employment dates are readable.')
    if (text.includes('\uFFFD'))
      checks.push('Unreadable characters detected. Check font encoding.')
    for (const section of ['Skills', 'Experience', 'Education'])
      if (!detected.includes(section))
        checks.push(
          section +
            ' heading not recognised. Verify wording or equivalent evidence.',
        )
    if (
      detected.join() !==
      sections
        .filter((s) => s.line)
        .map((s) => s.section)
        .join()
    )
      checks.push(
        'Section order differs from the template. Verify the reading order.',
      )
  }
  return {
    pages: pages.length,
    characters: pages.map((p) => p.trim().length),
    detected,
    checks,
    ...(includeText === true ? { text } : {}),
  }
}

export async function audit(input, profile) {
  const bytes = input.cvPath ? await readFile(input.cvPath) : profile.cv()
  if (
    !bytes ||
    bytes.length > 5 * 1024 * 1024 ||
    Buffer.from(bytes.subarray(0, 5)).toString() !== '%PDF-'
  )
    throw Error('Supply a PDF up to 5 MB.')
  const { getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(bytes), {
    isEvalSupported: false,
  })
  try {
    const pages = []
    for (let i = 1; i <= Math.min(12, pdf.numPages); i++) {
      const page = await pdf.getPage(i)
      const { items } = await page.getTextContent()
      let text = ''
      for (const item of items) {
        if (typeof item.str !== 'string') continue
        text += item.str + (item.hasEOL ? '\n' : ' ')
        if (text.length > 30000)
          throw Error('Page too large for review. Provide a shorter version.')
      }
      pages.push(text.trim())
    }
    return {
      ...checkResume(pages, input.includeText),
      totalPages: pdf.numPages,
    }
  } finally {
    await pdf.loadingTask.destroy()
  }
}

const topics = [
  [
    'Who I am',
    'What do people come to you for at work? Which languages do you use and where can you work?',
  ],
  [
    'Where I am heading',
    'Which roles do you want next? What would you like to do more of, and what would you turn down?',
  ],
  [
    'Job search',
    'What work arrangements, locations, sponsorship or notice periods should I account for? You may keep pay limits private.',
  ],
  [
    'Achievements',
    'Pick two results you are proud of. What changed, how do you know and what was the starting point? What can be shared?',
  ],
  [
    'Work history',
    'For each relevant role, what was the problem, what did you personally own, what did the team do and what trade-off did you make? Check dates and titles.',
  ],
  [
    'Projects',
    'Which project shows you can do the work you want next? Who used it and what did you build or change?',
  ],
  [
    'Skills',
    'Where have you used each important skill in practice? Which skills carry over to your target role? What are you still learning?',
  ],
  [
    'How I write applications',
    'In your own words, why would you want this kind of job? What would sound unlike you? What should stay confidential?',
  ],
  [
    'Applications so far',
    'Which roles have you tried, and what feedback or interview patterns have you noticed?',
  ],
  [
    'Things to check',
    'What dates, claims or results need confirmation? Which examples must stay anonymous?',
  ],
  [
    'Supporting material',
    'Which public portfolio links or work samples can you share? Leave out secrets and private client files.',
  ],
]
export async function career(dir, input = {}) {
  const path = join(dir, 'career.md')
  try {
    await access(path)
    return { path, exists: true, created: false }
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  if (input.create !== true) return { path, exists: false, created: false }
  const questions = input.questions ?? {}
  if (
    !questions ||
    typeof questions !== 'object' ||
    Array.isArray(questions) ||
    Object.entries(questions).some(
      ([id, q]) =>
        !topics.some(([name]) => name === id) ||
        typeof q !== 'string' ||
        !q.trim() ||
        q.length > 1200 ||
        /[\r\n]/.test(q),
    )
  )
    throw Error('Use a single question per named career section.')
  const body = [
    '# Career notes',
    'Write these answers yourself, in your own words. Please do not use AI to write them. Rough notes are enough. You can skip questions, but I recommend answering what you can so your résumé reflects real examples. Mark anything private or uncertain.',
    ...topics.map(
      ([name, q]) =>
        '## ' + name + '\n\n' + (questions[name] || q) + '\n\nAnswer\n\n',
    ),
  ].join('\n\n')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await writeFile(path, body, { flag: 'wx', mode: 0o600 })
  return { path, exists: true, created: true }
}
