/** What the page may ask of the backend. Checked here, on the host; hiding a button is not enough. */
import { lstatSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from 'node:path'
import { ALLOWED, HOST_PATHS, OUTSIDE, PROGRAMS } from './commands.js'

export class Refused extends Error {
  constructor(code, message) { super(message); this.code = code }
}

const WINDOWS = process.platform === 'win32'
const ABSENT = ['ENOENT', 'ENOTDIR']
/**
 * Where a path leads, spelled as the disk has it: on Windows and macOS `src` and `SRC` are one folder. Some Windows
 * drives, such as RAM disks, cannot tell; there Node follows the links itself.
 */
export function real(path) {
  try { return realpathSync.native(path) } catch (e) { if (ABSENT.includes(e.code)) throw e; return realpathSync(path) }
}
const parts = (path) => path.split(WINDOWS ? /[\\/]/ : '/')
const climbs = (path) => parts(path).includes('..')
/**
 * Spellings that Windows reads otherwise than Node: a dot or space at the end of a name is dropped when the file is
 * opened, so `link.` would be checked as a new file and then lead through `link`; `C:a` names a place on drive C;
 * `\a` is on the drive that the program reading it works on, and DSH and the backend may be on different ones.
 */
const tricky = (path) => WINDOWS && (/^[\\/]{2}[?.][\\/]/.test(path) || /^[\\/](?![\\/])/.test(path) || parts(path).some((p, i) => (p !== '.' && /[ .]$/.test(p)) || (/^[a-z]:/i.test(p) && !(i === 0 && p.length === 2 && isAbsolute(path)))))
/** Looking at `\\server\share` signs in to that server: only done for a share that a workspace is on. */
const share = (path) => (WINDOWS && /^[\\/]{2}/.test(path) ? parse(resolve(path)).root.toLowerCase() : null)

/** The real place of a path; for one that does not exist yet, of the folder it would be made in. */
function place(path) {
  for (let at = path, rest = ''; ; ) {
    try { return join(real(at), rest) } catch (e) {
      const up = dirname(at)
      if (!ABSENT.includes(e.code) || up === at) return null
      // A link to nowhere exists: writing through it would end somewhere else.
      if (e.code === 'ENOENT' && lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) return null
      rest = join(basename(at), rest); at = up
    }
  }
}
const under = (root, path) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep)
export function insideAny(roots, path) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0') || climbs(path) || tricky(path)) return false
  const on = share(path)
  if (on && !roots.some((root) => share(root) === on)) return false
  const target = place(path)
  return !!target && roots.some((root) => { try { return under(real(root), target) } catch { return false } })
}

/** Free text and program settings, not addresses of files in a project. */
const TEXT = new Set(['config', 'configs', 'env', 'text', 'message', 'value', 'patch', 'description'])
const RELATIVE = new Set(['path', 'localPath', 'paths', 'directoryName'])
/** Read from git or from PeekIDE's own store: where the path leads on disk does not matter. */
const STORED = new Set(['index', 'revision', 'shelf', 'local', 'text', 'empty'])
/** These look into the file or folder itself, so a link must not lead outside; the others act on the link. */
const THROUGH = /^(content\.|files\.list$|local\.list$|run\.(gutter|forFile)$|search\.)/

/**
 * "Go to definition" also leads into the standard library and installed packages, which lie outside the workspaces.
 * The files that a language server has named in its answers are remembered; they can be shown, and asked about further,
 * but not written: nothing else accepts them.
 */
export function seenOutside(most = 5000) {
  const files = new Set()
  return {
    asks: (cmd) => cmd === 'lang.definition' || cmd === 'lang.references',
    note(targets) {
      for (const t of Array.isArray(targets) ? targets : []) if (t?.external && typeof t.file?.root === 'string' && typeof t.file.path === 'string') {
        const p = join(t.file.root, t.file.path)
        files.delete(p); files.add(p)
      }
      for (const p of files) { if (files.size <= most) break; files.delete(p) }
    },
    allows: (cmd, value) => (cmd === 'content.load' || cmd.startsWith('lang.')) && typeof value.path === 'string' && !isAbsolute(value.path) && !climbs(value.path) && !tricky(value.path) && files.has(join(value.root, value.path)),
  }
}

export function check(call, workspaces, sources) {
  const { cmd, args } = call ?? {}
  if (typeof cmd !== 'string') throw new Refused('invalidArgs', 'no command')
  if (!ALLOWED.has(cmd)) throw new Refused('notAvailable', `${cmd} is not available in the web version`)
  if (cmd === 'app.patchSettings') for (const [part, names] of Object.entries(PROGRAMS)) for (const n of names) {
    // Empty is the default: back to the program that is found by itself.
    if (![undefined, null, ''].includes(args?.patch?.[part]?.[n])) throw new Refused('notAvailable', `${part}.${n} cannot be set in the web version`)
  }
  if (cmd in OUTSIDE) return
  const seen = new Map()
  const inside = (p) => { if (!seen.has(p)) seen.set(p, insideAny(workspaces, p)); return seen.get(p) }
  const need = (p) => { if (!inside(p)) throw new Refused('outsideWorkspace', `Outside the workspaces: ${String(p).slice(0, 300)}`) }
  const relative = (p) => { if (typeof p === 'string' && (isAbsolute(p) || p.includes('\0') || climbs(p) || tricky(p))) throw new Refused('outsideWorkspace', `Not a path inside the project: ${p.slice(0, 300)}`) }
  const named = HOST_PATHS[cmd] ?? []
  for (const key of named) for (const p of [args?.[key]].flat()) if (p != null || key !== 'dir') need(p)
  /** A folder that is a link may lead out of the workspace: what counts is where the file really lies. */
  const lies = (root, path, through) => { const p = join(root, path); need(through || p === join(root) ? p : dirname(p)) }
  const walk = (value, top, through = THROUGH.test(cmd)) => {
    if (Array.isArray(value)) return value.forEach((v) => walk(v, false, through))
    if (!value || typeof value !== 'object') return
    if (typeof value.root === 'string' && (value.kind ?? 'worktree') === 'worktree' && sources?.allows(cmd, value)) return
    if (typeof value.root === 'string' && !STORED.has(value.kind)) for (const key of ['path', 'localPath', 'paths']) for (const p of [value[key]].flat()) if (typeof p === 'string' && !isAbsolute(p) && !(top && named.includes(key))) lies(value.root, p, through)
    for (const [key, v] of Object.entries(value)) {
      if (TEXT.has(key) || (top && named.includes(key))) continue
      // `root: true` is also an option of rebase; a folder is always text.
      if (key === 'root') { if (typeof v === 'string') need(v) }
      else if (key === 'roots' && Array.isArray(v)) v.forEach((r) => (typeof r === 'string' ? need(r) : walk(r, false, through)))
      else if (RELATIVE.has(key) && (typeof v === 'string' || Array.isArray(v))) [v].flat().forEach((p) => (typeof p === 'string' ? relative(p) : walk(p, false, through)))
      // Copying reads what it copies.
      else walk(v, false, through || (cmd === 'files.copy' && key === 'from'))
    }
  }
  walk(args, true)
}
