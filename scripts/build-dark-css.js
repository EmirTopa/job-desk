// Generates web/dark.css from the light stylesheets.
// Every declaration that uses a colour is copied under
// :root[data-theme='dark'] with the colour remapped for a dark surface.
// Run `npm run build:dark` after changing colours in the light CSS.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const sources = ['web/style.css', 'web/profile.css', 'web/evidence.css']
const target = 'web/dark.css'
const scope = ":root[data-theme='dark']"
const colorPattern =
  /#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{3,4}\b|rgba?\([^)]*\)|\b(?:white|black)\b/gi
const hasColor = new RegExp(colorPattern.source, 'i')

export function parseColor(text) {
  const t = text.toLowerCase()
  if (t === 'white') return [255, 255, 255, 1]
  if (t === 'black') return [0, 0, 0, 1]
  if (t.startsWith('#')) {
    let h = t.slice(1)
    if (h.length <= 4) h = [...h].map((c) => c + c).join('')
    const n = (i) => parseInt(h.slice(i, i + 2), 16)
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1]
  }
  const parts = t
    .replace(/rgba?\(|\)/g, '')
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number)
  return [parts[0], parts[1], parts[2], parts[3] ?? 1]
}
function toHsl([r, g, b]) {
  const [R, G, B] = [r, g, b].map((v) => v / 255)
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h =
    max === R
      ? (G - B) / d + (G < B ? 6 : 0)
      : max === G
        ? (B - R) / d + 2
        : (R - G) / d + 4
  return [h * 60, s, l]
}
const round = (v, digits = 1) => Number(v.toFixed(digits))
function hsl(h, s, l, a) {
  const body = `${round(h)} ${round(s * 100)}% ${round(l * 100)}%`
  return a < 1 ? `hsl(${body} / ${round(a, 3)})` : `hsl(${body})`
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// Remap one colour for the role it plays in a declaration.
export function remap(text, role) {
  const rgba = parseColor(text)
  const [h, s, l] = toHsl(rgba)
  const a = rgba[3]
  if (role === 'shadow')
    return `rgba(0, 0, 0, ${round(clamp(a * 2, 0.2, 0.6), 3)})`
  if (role === 'text') {
    // Dark text becomes light; light text (e.g. on accent buttons) stays.
    if (l >= 0.62) return text
    return hsl(h, Math.min(s, 0.75), clamp(1 - l, 0.72, 0.92), a)
  }
  if (role === 'border') {
    if (l < 0.6) return hsl(h, s, clamp(l + 0.12, 0.45, 0.7), a)
    return hsl(h, s * 0.35, clamp(0.13 + (1 - l) * 1.1, 0.2, 0.34), a)
  }
  // Backgrounds: light surfaces become dark, mid-tone accents stay.
  if (l > 0.7)
    return hsl(h, s * 0.45, clamp(0.105 + (1 - l) * 0.85, 0.105, 0.3), a)
  if (l < 0.3) return hsl(h, s * 0.5, clamp(l + 0.1, 0.16, 0.3), a)
  return text
}
function roleOf(property) {
  if (/shadow/.test(property)) return 'shadow'
  if (/^(color|fill|stroke|caret-color|text-decoration-color)$/.test(property))
    return 'text'
  if (/^(border|outline|column-rule)/.test(property)) return 'border'
  if (/^background/.test(property)) return 'background'
  return null
}

// Minimal parser for the prettier-formatted stylesheets in web/.
function rules(css) {
  const out = []
  const stack = []
  let buffer = ''
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '{') {
      stack.push(buffer.trim())
      buffer = ''
    } else if (ch === '}') {
      const selector = stack.pop()
      if (buffer.trim() && !selector.startsWith('@'))
        out.push({
          at: stack.filter((s) => s.startsWith('@')),
          selector,
          body: buffer,
        })
      buffer = ''
    } else buffer += ch
  }
  return out
}
function convert(rule) {
  const decls = []
  for (const raw of rule.body.split(';')) {
    const i = raw.indexOf(':')
    if (i < 0) continue
    const property = raw.slice(0, i).trim()
    const value = raw.slice(i + 1).trim()
    const role = roleOf(property)
    if (!role || !hasColor.test(value)) continue
    decls.push(
      `  ${property}: ${value.replace(colorPattern, (c) => remap(c, role))};`,
    )
  }
  if (!decls.length) return ''
  const selector = rule.selector
    .split(',')
    .map((s) => s.trim())
    .map((s) =>
      /^(html|:root)\b/.test(s)
        ? s.replace(/^(html|:root)/, scope)
        : `${scope} ${s}`,
    )
    .join(',\n')
  const block = `${selector} {\n${decls.join('\n')}\n}\n`
  return rule.at.reduceRight((inner, at) => `${at} {\n${inner}}\n`, block)
}

// Hand-written parts the generator cannot derive: native controls, the
// per-lane colours set inline by app.js and accent text on light tints.
const manual = `${scope} {
  color-scheme: dark;
}
${scope} :is(input, textarea)::placeholder {
  color: #a4a9bb;
  opacity: 1;
}
${scope} :is(.search, input, select, textarea) {
  border-color: #72778b;
}
${scope} .search:focus-within,
${scope} :focus-visible {
  outline-color: #b6a6ff;
}
${scope} #views .active {
  border-color: #b6a6ff;
}
${scope} .lane .collapse::after {
  color: currentColor;
}
${scope} .lane,
${scope} .lane h2 {
  background: color-mix(in srgb, var(--wash) 9%, #15161f) !important;
}
${scope} .lane h2 .i,
${scope} .lane .count,
${scope} .lane .tag:not(.loc, .reloc) {
  color: color-mix(in srgb, var(--ink) 45%, white) !important;
}
${scope} .lane .count,
${scope} .lane .tag:not(.loc, .reloc) {
  background: color-mix(in srgb, var(--ink) 28%, #1b1c26) !important;
}
${scope} .hero .scene {
  opacity: 0.55;
}
${scope} img {
  filter: brightness(0.9);
}
`

export function build() {
  const parts = sources.map(
    (file) =>
      `/* From ${file} */\n` +
      rules(readFileSync(file, 'utf8')).map(convert).join(''),
  )
  return (
    '/* Generated by scripts/build-dark-css.js. Do not edit by hand. */\n' +
    parts.join('\n') +
    '\n/* Manual overrides */\n' +
    manual
  )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  writeFileSync(target, build())
  console.log('Wrote ' + target)
}
