// What is left when the program that runs the plugin ends without a word, as DSH does when it is killed; whether the backend had time to finish. usage: node tools/killed.mjs <backend program or bin folder>
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const WINDOWS = process.platform === 'win32', me = fileURLToPath(import.meta.url), wait = (ms) => new Promise((r) => setTimeout(r, ms)), alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
if (process.argv[2] === 'host') {
  const [, , , exe, box, how] = process.argv, { startHost } = await import('./host.mjs'), ws = join(box, 'ws')
  const host = await startHost({ workspaces: [ws], dataDir: join(box, 'data'), exe }), ok = async (c, a) => { const r = await host.call(c, a); if (!r.ok) throw new Error(c + JSON.stringify(r)); return r.ok }
  const p = await ok('project.open', { path: ws }), { ok: b } = await (await fetch(`${host.url}/dsh-peekide/status`)).json()
  const s = await ok('run.start', { project: p.id, config: { name: 'loop', type: 'node', program: 'loop.js' }, options: {} })
  for (let i = 0; i < 100 && !existsSync(join(box, 'pid')); i++) await wait(100)
  console.log(JSON.stringify({ backend: b.pid, program: Number(readFileSync(join(box, 'pid'), 'utf8')), child: Number(readFileSync(join(box, 'child'), 'utf8')), session: s.sessions[0] }))
  if (how === 'exit') setTimeout(() => process.exit(0), 300); else setInterval(() => {}, 1000)
} else {
  let bad = 0
  for (const how of ['killed', 'exit']) {
    const box = realpathSync.native(mkdtempSync(join(tmpdir(), 'peek-killed-'))), ws = join(box, 'ws'); mkdirSync(ws); execFileSync('git', ['init', '-q', ws])
    const q = (f) => JSON.stringify(join(box, f))
    writeFileSync(join(ws, 'loop.js'), `const fs=require('fs');const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});fs.writeFileSync(${q('child')},String(c.pid));fs.writeFileSync(${q('pid')},String(process.pid));setInterval(()=>console.log('tick'),200)`)
    const h = spawn(process.execPath, [me, 'host', process.argv[2], box, how], { stdio: ['ignore', 'pipe', 'inherit'] }); let out = ''; h.stdout.on('data', (d) => (out += d))
    while (!/\{"backend.*\}/.test(out)) { if (h.exitCode !== null) throw new Error(out); await wait(50) }
    const ids = JSON.parse(/\{"backend.*\}/.exec(out)[0]); if (how === 'killed') h.kill('SIGKILL'); await new Promise((r) => (h.exitCode !== null || h.signalCode ? r() : h.once('exit', r)))
    const t = Date.now(), gone = {}; while (Date.now() - t < 20000 && Object.keys(gone).length < 3) { for (const k of ['backend', 'program', 'child']) if (!(k in gone) && !alive(ids[k])) gone[k] = Date.now() - t; await wait(10) }
    const left = ['backend', 'program', 'child'].filter((k) => !(k in gone)); if (left.length || !(gone.backend > 0)) bad++
    for (const k of left) try { process.kill(ids[k], 'SIGKILL') } catch {}
    console.log(how.padEnd(7), 'gone after ms', JSON.stringify(gone), left.length ? 'STILL THERE: ' + left.join(', ') : gone.backend > 0 ? '' : 'THE BACKEND HAD NO TIME TO FINISH'); await wait(300); rmSync(box, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  process.exit(bad ? 1 : 0)
}
