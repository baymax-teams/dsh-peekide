/** Starts the PeekIDE backend when it is first needed, and ends it with the plugin. */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, rmdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { childEnv } from './env.js'
import { programToRun } from './program.js'

/** The longest path of a socket file that the system allows, in bytes. */
const MOST = process.platform === 'darwin' ? 103 : 107
/**
 * A new folder for one socket file. Only this user can enter it, and nothing listens on the network. Each start has its
 * own, so a backend that is still finishing cannot take away the file of its successor. The system allows too few
 * characters for a file next to the data of a deep DSH home. The backend first makes the file in a folder of its own in
 * there, named after its process, so that needs to fit as well.
 */
export function socketRoom(places = [process.env.XDG_RUNTIME_DIR, tmpdir(), '/tmp']) {
  let last
  for (const p of places) {
    if (!p || Buffer.byteLength(join(p, 'peek-xxxxxx', '.4194304', 's')) > MOST) continue
    try { return mkdtempSync(join(p, 'peek-')) } catch (e) { last = e }
  }
  throw last ?? new Error('no folder with a short enough path for the socket file')
}
/** macOS clears its folders for temporary files of what is some days old, also under a running program: the data folder comes first. */
function besideTheData(dataDir) {
  // Left behind when DSH was ended by force; a room in use is not empty and stays.
  for (const d of readdirSync(dataDir)) if (/^peek-\w{6}$/.test(d)) try { rmdirSync(join(dataDir, d)) } catch { /* in use */ }
  return [dataDir, tmpdir(), '/tmp']
}

/**
 * Where the backend listens, new for each start. On Windows that is a pipe, which is not a file and vanishes with the
 * backend; its name cannot be guessed, and the backend lets only this user in.
 */
function meetingPoint(dataDir) {
  if (process.platform === 'win32') return { socketPath: `\\\\.\\pipe\\peekide-${randomBytes(16).toString('hex')}`, clear() {} }
  const room = process.platform === 'darwin' ? socketRoom(besideTheData(dataDir)) : socketRoom()
  return { socketPath: join(room, 's'), clear: () => rmSync(room, { recursive: true, force: true }) }
}

const RETRY = 3000

export function createBackend({ exe, dataDir, env, path, log = () => {} }) {
  let running = null
  let closed = false
  /** The last start that came to nothing: the page asks many times a second, a new try is made every few seconds. */
  let failed = null
  function start() {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 })
    const program = programToRun(exe, dataDir)
    const { socketPath, clear } = meetingPoint(dataDir)
    // The open stdin tells the backend that DSH is alive. It ends itself, and what it started, when that closes. On
    // Windows Node would have its children killed together with it; a detached one has the time to finish.
    const child = spawn(program, [socketPath, dataDir], { cwd: dataDir, windowsHide: true, detached: process.platform === 'win32', stdio: ['pipe', 'pipe', 'pipe'], env: childEnv(process.env, { env, path }) })
    const entry = { child, ready: null, up: false }; let said = ''
    entry.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('the backend did not start in 20 seconds')) }, 20000)
      child.stdout.on('data', (d) => { if (!entry.up && String(d).includes('ready')) { clearTimeout(timer); entry.up = true; log(`backend ready, pid ${child.pid}, ${socketPath}`); resolve({ socketPath }) } })
      child.stderr.on('data', (d) => { said = String(d).trim().slice(0, 500); log(said) })
      child.stdin.on('error', () => {})
      child.once('error', (e) => { clearTimeout(timer); clear(); if (running === entry) running = null; reject(e) })
      child.once('exit', (code, signal) => { clearTimeout(timer); clear(); if (running === entry) running = null; log(`backend ended (${signal ?? code})`); reject(new Error(`the backend ended (${signal ?? code})${said && `: ${said}`}`)) })
    })
    entry.ready.catch(() => {})
    return entry
  }
  return {
    get() {
      if (closed) return Promise.reject(new Error('the plugin is stopping'))
      if (!running && failed && Date.now() - failed.at < RETRY) return Promise.reject(failed.error)
      if (!running) {
        try { running = start() } catch (error) { failed = { at: Date.now(), error }; log(`the backend cannot be started: ${error.message}`); return Promise.reject(error) }
        running.ready.then(() => { failed = null }, (error) => { failed = { at: Date.now(), error }; log(`the backend cannot be started: ${error.message}`) })
      }
      return running.ready
    },
    status: () => ({ running: !!running?.up, pid: running?.child.pid ?? null }),
    async stop() {
      closed = true
      const child = running?.child
      if (!child || child.exitCode !== null || child.signalCode !== null) return
      const gone = new Promise((r) => child.once('exit', r))
      // On Windows a signal would end it at once, and the programs it has started would stay.
      if (process.platform === 'win32') child.stdin.end(); else child.kill('SIGTERM')
      const timer = setTimeout(() => child.kill('SIGKILL'), 18000)
      await gone
      clearTimeout(timer)
    },
  }
}
