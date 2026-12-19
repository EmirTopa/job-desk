import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build, remap, parseColor } from '../scripts/build-dark-css.js'

const lightness = (hsl) => Number(/\s([\d.]+)%\)?\s*(?:\/|\)|$)/.exec(hsl)[1])

test('dark theme turns light surfaces dark and dark text light', () => {
  assert.ok(lightness(remap('white', 'background')) < 20)
  assert.ok(lightness(remap('#f7f8fc', 'background')) < 20)
  assert.ok(lightness(remap('#232539', 'text')) > 70)
  assert.equal(remap('white', 'text'), 'white')
  assert.equal(remap('#5838d4', 'background'), '#5838d4')
  assert.match(remap('#1d203342', 'shadow'), /^rgba\(0, 0, 0, /)
  assert.deepEqual(parseColor('#fff'), [255, 255, 255, 1])
  assert.deepEqual(parseColor('rgba(0, 0, 0, 0.18)'), [0, 0, 0, 0.18])
})

test('dark.css is generated from the current stylesheets', () => {
  // Windows checkouts may convert line endings, so compare normalised text.
  const lf = (s) => s.replace(/\r\n/g, '\n')
  assert.equal(
    lf(readFileSync('web/dark.css', 'utf8')),
    lf(build()),
    'Run npm run build:dark after changing colours',
  )
})
