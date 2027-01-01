// Every command the interface knows, read from its contract. usage: node tools/contract.mjs [folder of the PeekIDE source]
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
export function contractCommands(source) {
  const dir = join(source, 'src', 'api', 'contract'); const found = new Set()
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
    const text = readFileSync(join(dir, f), 'utf8'); const heads = [...text.matchAll(/^  '([a-z]+\.[a-zA-Z0-9]+)':/gm)]
    heads.forEach((m, i) => { if (/\bargs:/.test(text.slice(m.index, heads[i + 1]?.index).split(/\bresult:/)[0])) found.add(m[1]) })
  }
  return [...found].sort()
}
/** The same list read from the backend, where every command is one arm of a match: a second look, so that a slip in either shows. */
export function backendCommands(source) {
  const dir = join(source, 'crates', 'core', 'src', 'modules'); const found = new Set()
  for (const f of readdirSync(dir, { recursive: true })) if (String(f).endsWith('.rs')) {
    for (const [, arms] of readFileSync(join(dir, String(f)), 'utf8').matchAll(/^\s*((?:"[^"\n]+"\s*\|?\s*)+)(?:if [^\n]*)?=>/gm)) for (const [, c] of arms.matchAll(/"([a-z]+\.\w+)"/g)) found.add(c)
  }
  return [...found].sort()
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const g = {}; for (const c of contractCommands(process.argv[2] ?? 'upstream')) { const [m, n] = c.split('.'); (g[m] ??= []).push(n) } for (const m in g) console.log(`${m}: '${g[m].join(' ')}',`) }
