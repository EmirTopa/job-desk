import { move, reviewState } from './desk.js'
import { schedule, setup } from './setup.js'
import { notebook } from './notebook.js'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { dataHome } from './data-home.js'
import { openStore } from './storage.js'
import { createMatcher } from './ai.js'

const port = Number(process.env.PORT || 4179)
const host = '127.0.0.1'
const origin = 'http://' + host + ':' + port
const store = openStore(dataHome())
const matchRoles = createMatcher(store.profile)
const files = new Map(
  [
    'index.html',
    'favicon.svg',
    'style.css',
    'app.js',
    'sync.js',
    'tools.js',
    'tools.css',
    'dashboard.js',
    'currency.js',
    'drawer.js',
    'profile-ui.js',
    'profile.css',
    'evidence.js',
    'evidence.css',
    'dark.css',
    'theme.js',
  ].map((name) => [
    name === 'index.html' ? '/' : '/' + name,
    {
      body: readFileSync(new URL('./web/' + name, import.meta.url)),
      type: name.endsWith('.js')
        ? 'text/javascript'
        : name.endsWith('.css')
          ? 'text/css'
          : name.endsWith('.svg')
            ? 'image/svg+xml'
            : 'text/html',
    },
  ]),
)
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://api.frankfurter.dev; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  )
  const json = (status, value) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(value))
  }
  try {
    if (
      req.headers.host !== origin.slice(7) ||
      (req.headers.origin && req.headers.origin !== origin)
    )
      return json(403, { error: 'Local access only' })
    const file = files.get(req.url)
    if (file && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': file.type + '; charset=utf-8' })
      return res.end(file.body)
    }
    if (req.headers['x-job-desk'] !== '1')
      return json(403, { error: 'Missing client header' })
    if (req.url === '/api/version' && req.method === 'GET')
      return json(200, {
        version: store.version(),
        plan: schedule(store).fingerprint,
        profileRevision: store.profile.revision(),
        workspace: store.workspace(),
      })
    if (req.url === '/api/profile' && req.method === 'GET')
      return json(200, store.profile.read())
    if (req.url === '/api/profile/cv' && req.method === 'GET') {
      const pdf = store.profile.cv()
      if (!pdf) return json(404, { error: 'No CV attached' })
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="CV.pdf"',
      })
      return res.end(pdf)
    }
    const state = () =>
      json(200, {
        version: store.version(),
        jobs: store.list(),
        review: reviewState(store),
        setup: setup(store),
        schedule: schedule(store),
        rounds: notebook(store, 'rounds', {}),
        digest: store.readSection('digest').data,
      })
    if (req.url === '/api/jobs' && req.method === 'GET') return state()
    const id = req.url.match(/^\/api\/jobs\/([a-f0-9-]{36})$/)?.[1]
    if (
      !(
        req.method === 'POST' &&
        [
          '/api/tools',
          '/api/jobs',
          '/api/import',
          '/api/backup',
          '/api/match',
        ].includes(req.url)
      ) &&
      !(id && req.method === 'PATCH') &&
      !(req.url === '/api/profile' && req.method === 'PUT')
    )
      return json(404, { error: 'Unknown endpoint' })
    if (req.headers['content-type'] !== 'application/json')
      return json(415, { error: 'Expected JSON' })
    let body = '',
      bytes = 0
    req.setEncoding('utf8')
    for await (const chunk of req) {
      bytes += Buffer.byteLength(chunk)
      if (bytes > 8 * 1024 * 1024)
        return json(413, { error: 'Request too large' })
      body += chunk
    }
    if (req.url === '/api/backup') {
      store.snapshot(true)
      return json(200, { ok: true })
    }
    const input = JSON.parse(body)
    if (req.url === '/api/tools') {
      const { command, args } = input
      if (command === 'move') {
        move(store, args)
        return state()
      }
      if (
        ![
          'rounds',
          'researchCompare',
          'compensation',
          'pay',
          'prep',
          'answers',
          'evidence',
          'resumes',
        ].includes(command) ||
        !args ||
        (args.action && command !== 'rounds') ||
        args.items
      )
        return json(400, { error: 'Unsupported action' })
      if (command === 'prep' && args.localExamples) {
        const entry = store.list().find((j) => j.id === args.jobId)
        const terms = new Set(
          (entry?.r + ' ' + entry?.stack + ' ' + entry?.n)
            .toLowerCase()
            .match(/[\p{L}\p{N}+#]{3,}/gu),
        )
        args.evidence = (store.readSection('evidence').data.items || [])
          .filter((e) => e.approved)
          .map((e) => ({
            id: e.id,
            score: [...terms].filter((w) =>
              [e.role, e.claim, e.technologies]
                .join(' ')
                .toLowerCase()
                .includes(w),
            ).length,
          }))
          .filter((e) => e.score)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3)
          .map((e) => e.id)
      }
      return json(200, notebook(store, command, args))
    }
    if (req.url === '/api/match') return json(200, await matchRoles(input))
    if (req.url === '/api/profile') return json(200, store.profile.save(input))
    if ((req.url === '/api/import') !== Array.isArray(input))
      return json(400, { error: 'Unexpected payload' })
    store.write(input, id)
    state()
  } catch (e) {
    json(e.status || (e instanceof SyntaxError ? 400 : 500), {
      error: e.status ? e.message : 'Could not complete request',
    })
  }
})
server.listen(port, host, () => console.log('Job Desk running at ' + origin))
