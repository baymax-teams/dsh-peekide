/**
 * Runs in the PeekIDE page before PeekIDE itself and keeps it in step with DSH around it: light or dark, the
 * language, and the values of the DSH variables that theme.css uses. It also hands over what client.js offers: files to
 * open and conversations to write to. Without DSH around it nothing happens and PeekIDE keeps its own look.
 */
(() => {
  const here = document.documentElement
  let outside
  try { outside = window.parent !== window && window.parent.document } catch { /* another origin */ }
  if (!outside?.body) return
  const link = window.frameElement?.peekideHost
  if (link) {
    window.peekideHost = link
    // This page may load anew; until it asks again, files wait.
    window.addEventListener('pagehide', () => link.onOpen(null))
  }

  let names
  const wanted = () => {
    if (names) return names
    const sheet = [...document.styleSheets].find((s) => /\/theme\.css/.test(s.href ?? ''))
    if (!sheet) return []
    const found = new Set()
    for (const rule of sheet.cssRules) for (const m of rule.cssText.matchAll(/var\((--(?:dsw|dsh|ds)-[\w-]+)/g)) found.add(m[1])
    return (names = [...found])
  }
  const sync = () => {
    const from = window.parent.getComputedStyle(outside.body)
    for (const n of wanted()) {
      const v = from.getPropertyValue(n).trim()
      if (v) here.style.setProperty(n, v); else here.style.removeProperty(n)
    }
    here.style.setProperty('--around-font', from.fontFamily)
    here.dataset.hostLang = outside.documentElement.lang
    here.dataset.hostScheme = outside.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light'
  }
  sync()
  window.addEventListener('DOMContentLoaded', sync)
  const watch = new MutationObserver(sync)
  // Themes, font settings and light or dark all arrive as attributes of these two; new rules as nodes of the head.
  watch.observe(outside.documentElement, { attributes: true }); watch.observe(outside.body, { attributes: true }); watch.observe(outside.head, { childList: true })
  window.addEventListener('pagehide', () => watch.disconnect())
})()
