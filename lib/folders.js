/** The DSH workspaces as PeekIDE sees them: which folders may be chosen, and the list of projects. */
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { insideAny, real as realOrFail, Refused } from './gate.js'

const real = (p) => { try { return realOrFail(p) } catch { return p } }
const MOST = 2000

/** One folder for the picker; the empty path lists the workspaces. */
export function listFolder(workspaces, path) {
  if (!path) return { path: '', parent: null, entries: workspaces.filter((w) => existsSync(w.path)).map((w) => ({ name: w.title, path: w.path, directory: true })) }
  const roots = workspaces.map((w) => w.path)
  if (!insideAny(roots, path)) throw new Refused('outsideWorkspace', `Outside the workspaces: ${path}`)
  let found
  try { found = readdirSync(path, { withFileTypes: true }) } catch (e) { throw e.code === 'ENOTDIR' ? new Refused('notFolder', 'This is a file, not a folder') : e.code === 'ENOENT' ? new Refused('notFound', 'There is no such folder') : new Refused('unreadable', 'This folder cannot be read') }
  const entries = found.filter((e) => e.name !== '.git').map((e) => {
    const full = join(path, e.name); let directory = e.isDirectory()
    if (e.isSymbolicLink()) { try { directory = statSync(full).isDirectory() } catch { return null } if (!insideAny(roots, full)) return null }
    return { name: e.name, path: full, directory }
  }).filter(Boolean).sort((a, b) => b.directory - a.directory || a.name.localeCompare(b.name)).slice(0, MOST)
  const top = roots.some((r) => real(r) === real(path)); const up = dirname(path)
  return { path, parent: top || !insideAny(roots, up) ? '' : up, entries }
}

/** The project to open for one file named in a conversation: its innermost workspace. Null when it is no text file in one. */
export function projectOf(workspaces, path) {
  const home = workspaces.map((w) => w.path).filter((r) => insideAny([r], path)).sort((a, b) => real(b).length - real(a).length)[0]
  if (!home) return null
  try {
    if (!statSync(path).isFile()) return null
    const start = Buffer.alloc(8000), f = openSync(path, 'r')
    try { return start.subarray(0, readSync(f, start)).includes(0) ? null : home } finally { closeSync(f) }
  } catch { return null }
}

/** Only HEAD is read, no git is started. */
function branchOf(path) {
  try {
    let git = join(path, '.git')
    if (statSync(git).isFile()) git = resolve(path, readFileSync(git, 'utf8').replace(/^gitdir:\s*/, '').trim())
    const head = readFileSync(join(git, 'HEAD'), 'utf8').trim()
    return head.startsWith('ref: refs/heads/') ? head.slice(16) : head.slice(0, 8)
  } catch { return undefined }
}

/** Recent projects that may still be opened, then the workspaces that were never opened. */
export function withWorkspaces(recent, workspaces) {
  const roots = workspaces.map((w) => w.path)
  const known = recent.filter((r) => insideAny(roots, r.path)); const have = new Set(known.map((r) => real(r.path)))
  const more = []
  for (const w of workspaces) {
    const at = real(w.path)
    if (have.has(at) || !existsSync(w.path)) continue
    have.add(at); const branch = branchOf(w.path)
    more.push({ path: w.path, name: w.title || basename(w.path), lastOpened: 0, exists: true, ...(branch ? { branch } : {}) })
  }
  return [...known, ...more]
}
