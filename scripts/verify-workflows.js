// Optional local browser smoke test. Requires puppeteer-core and an installed Chrome.
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'
const puppeteer = createRequire(import.meta.url)('puppeteer-core')
const probe = createServer()
probe.listen(0, '127.0.0.1')
await once(probe, 'listening')
const port = probe.address().port
probe.close()
const home = mkdtempSync(join(tmpdir(), 'desk-browser-'))
const env = { ...process.env, JOB_DESK_HOME: home, PORT: String(port) }
const cli = (cmd, data = {}) =>
  JSON.parse(
    execFileSync(process.execPath, ['desk.js', cmd], {
      env,
      input: JSON.stringify(data),
      encoding: 'utf8',
    }),
  )
let server, browser
try {
  const ids = []
  for (const c of ['Example A', 'Example B'])
    ids.push(
      cli('add', { c, r: 'Designer', url: 'https://example.org/' + ids.length })
        .job.id,
    )
  cli('research', {
    action: 'save',
    revision: 0,
    jobId: ids[0],
    scope: 'client',
    entity: 'Example A',
    topic: 'Funding',
    type: 'unknown',
    text: 'Pending verification',
  })
  server = spawn(process.execPath, ['server.js'], { env, windowsHide: true })
  await once(server.stdout, 'data')
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH,
    headless: true,
  })
  const p = await browser.newPage(),
    errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.setRequestInterception(true)
  const root = 'http://127.0.0.1:' + port
  p.on('request', (req) =>
    req.url().startsWith(root + '/') ? req.continue() : req.abort(),
  )
  p.setDefaultTimeout(5000)
  await p.goto(root)
  const click = async (label) => {
    await p.waitForFunction(
      (s) =>
        [...document.querySelectorAll('button')].some(
          (b) => b.textContent === s && b.offsetWidth,
        ),
      {},
      label,
    )
    await p.evaluate(
      (s) =>
        [...document.querySelectorAll('button')]
          .find((b) => b.textContent === s && b.offsetWidth)
          .click(),
      label,
    )
  }
  const wait = (s) =>
    p.waitForFunction(
      (s) => document.querySelector('#toolBody').innerText.includes(s),
      {},
      s,
    )
  const close = () => p.click('#closeTool')
  try {
    await click('Review queue')
    await click('Move down')
    await p.waitForFunction(() =>
      document
        .querySelector('#toolBody h4')
        .textContent.startsWith('Example B'),
    )
    await p.reload()
    await click('Review queue')
    assert.equal(cli('review').cards[0].id, ids[1])
    assert.match(
      await p.$eval('#toolBody h4', (el) => el.textContent),
      /^Example B/,
    )
    await close()
    await click('Interview rounds')
    await click('Add round')
    await p.type('#toolBody [name=title]', 'Screening')
    await click('Save round')
    await wait('Screening')
    await click('Call sheet')
    await wait('90 days')
    assert.equal(cli('rounds').items.length, 1)
    await close()
    await click('Compare employers')
    await wait('Pending verification')
    await close()
    await click('Compare pay')
    await wait('Billable hours')
    await p.evaluate(() => {
      const set = (name, i, value) =>
        (document.querySelectorAll('#toolBody [name=' + name + ']')[i].value =
          value)
      set('amount', 0, 48000)
      set('amount', 1, 40)
      set('hoursPerWeek', 1, 30)
      set('unpaidWeeks', 1, 4)
    })
    await click('Compare')
    await wait('Monthly')
    assert.match(
      (await p.$eval('#toolBody', (el) => el.innerText)).replace(/[, .]/g, ''),
      /57600/,
    )
    await close()
    await click('Private library')
    await wait('Reusable answers')
    await close()
    for (const width of [1280, 375]) {
      await p.setViewport({ width, height: 820 })
      for (const theme of ['light', 'dark']) {
        if ((await p.$eval('html', (el) => el.dataset.theme)) !== theme)
          await p.click('#themeToggle')
        for (const [panel, content] of [
          ['Review queue', 'Example B'],
          ['Interview rounds', 'Screening'],
          ['Compare employers', 'Pending verification'],
          ['Compare pay', 'Billable hours'],
          ['Private library', 'Reusable answers'],
          ['Setup & schedule', 'last recorded'],
        ]) {
          console.log(width, theme, panel)
          await click(panel)
          await wait(content)
          assert.equal(
            await p.$eval(
              '#toolbox',
              (el) => el.scrollWidth <= el.clientWidth + 1,
            ),
            true,
          )
          if (process.env.DESK_SCREENSHOTS && panel === 'Setup & schedule')
            await p.screenshot({
              path: join(process.env.DESK_SCREENSHOTS, theme + width + '.png'),
            })
          await close()
        }
      }
    }
    assert.deepEqual(errors, [])
    console.log('Browser workflow passed')
  } catch (e) {
    console.error(errors, await p.$eval('#toolError', (el) => el.textContent))
    throw e
  }
} finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    server.kill()
    await once(server, 'exit')
  }
  rmSync(home, { recursive: true, force: true })
}
