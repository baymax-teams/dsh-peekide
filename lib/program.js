/** The backend program for this system, and a place to run it from. */
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { replaceFileSync } from './replace-file.js'

/** The folders to look in, best first. Windows on ARM runs x64 programs as well, and so does macOS with Rosetta. */
export function placesFor(platform = process.platform, arch = process.arch) {
  const own = `${platform}-${arch}`
  return arch === 'arm64' && (platform === 'win32' || platform === 'darwin') ? [own, `${platform}-x64`] : [own]
}
const nameFor = (platform) => (platform === 'win32' ? 'peekide-server.exe' : 'peekide-server')

export class NoProgram extends Error {}

/** `bin` is the folder with one subfolder per system, or already the program itself. */
export function findProgram(bin, { platform = process.platform, arch = process.arch } = {}) {
  if (existsSync(bin) && statSync(bin).isFile()) return bin
  const found = placesFor(platform, arch).map((d) => join(bin, d, nameFor(platform))).find((p) => existsSync(p))
  if (found) return found
  const have = existsSync(bin) ? readdirSync(bin).sort().join(', ') : ''
  throw new NoProgram(`This package of PeekIDE has no program for ${platform}-${arch}${have ? `, only for ${have}` : ''}`)
}

/**
 * Windows does not let go of a program file while it runs: DSH could neither update nor remove the plugin. So a copy
 * runs there, next to the data; copies of other versions go as soon as nothing runs from them.
 */
export function programToRun(bin, dataDir, options) {
  const program = findProgram(bin, options)
  if ((options?.platform ?? process.platform) !== 'win32') {
    try { chmodSync(program, 0o755) } catch { /* already executable, or read-only: starting it tells */ }
    return program
  }
  const store = join(dataDir, 'program'), key = createHash('sha256').update(readFileSync(program)).digest('hex').slice(0, 16)
  const file = join(store, key, 'peekide-server.exe')
  for (const old of existsSync(store) ? readdirSync(store) : []) if (old !== key) try { rmSync(join(store, old), { recursive: true, force: true }) } catch { /* still running */ }
  if (!existsSync(file)) {
    mkdirSync(join(store, key), { recursive: true })
    const part = `${file}.${process.pid}`
    try { copyFileSync(program, part); if (existsSync(file)) rmSync(part); else replaceFileSync(part, file) } catch (e) { rmSync(part, { force: true }); if (!existsSync(file)) throw e }
  }
  return file
}
