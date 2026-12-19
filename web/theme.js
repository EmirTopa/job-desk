// Applies the colour theme before the page paints and wires the header toggle.
// The choice is kept in localStorage; until the user picks one, the board
// follows the operating system's light or dark setting.
;(() => {
  const key = 'jobdesk-theme'
  const root = document.documentElement
  const media = matchMedia('(prefers-color-scheme: dark)')
  const saved = () => {
    try {
      const v = localStorage.getItem(key)
      return v === 'dark' || v === 'light' ? v : null
    } catch {
      return null
    }
  }
  const system = () => (media.matches ? 'dark' : 'light')
  const svg = (d) =>
    '<svg class=i viewBox="0 0 24 24" stroke-width=2 stroke-linecap=round stroke-linejoin=round aria-hidden=true><path d="' +
    d +
    '"/></svg>'
  const moon = svg('M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z')
  const sun = svg(
    'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M12 1v2 M12 21v2 M4.2 4.2l1.4 1.4 M18.4 18.4l1.4 1.4 M1 12h2 M21 12h2 M4.2 19.8l1.4-1.4 M18.4 5.6l1.4-1.4',
  )
  function label() {
    const button = document.getElementById('themeToggle')
    if (!button) return
    const dark = root.dataset.theme === 'dark'
    const text = dark ? 'Switch to light mode' : 'Switch to dark mode'
    button.innerHTML = dark ? sun : moon
    button.setAttribute('aria-label', text)
    button.setAttribute('aria-pressed', String(dark))
    button.title = text
  }
  function apply(theme) {
    root.dataset.theme = theme
    label()
  }
  apply(saved() || system())
  media.addEventListener('change', () => {
    if (!saved()) apply(system())
  })
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('themeToggle')
    if (!button) return
    label()
    button.addEventListener('click', () => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem(key, next)
      } catch {
        // Private windows may block storage; the theme still applies now.
      }
      apply(next)
    })
  })
})()
