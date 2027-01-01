import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startHost } from './host.mjs'
import { real } from '../lib/gate.js'
import { findProgram } from '../lib/program.js'
import { link } from './link.mjs'

const exe = process.env.PEEKIDE_SERVER ?? fileURLToPath(new URL('../bin', import.meta.url)), WINDOWS = process.platform === 'win32'
const there = (() => { try { return !!findProgram(exe) } catch { return false } })()
/** What a process has started, by a word of the command line. */
const childOf = (pid, word) => {
  try {
    const out = WINDOWS ? execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*${word}*' } | ForEach-Object { $_.ProcessId }`]) : execFileSync('pgrep', ['-P', String(pid), '-f', word])
    return Number(out.toString().trim().split(/\s+/)[0])
  } catch { return 0 }
}
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

test('with the real backend', { skip: !there && 'needs the backend program: set PEEKIDE_SERVER' }, async (t) => {
  const base = real(mkdtempSync(join(tmpdir(), 'peek-host-'))); const ws = join(base, 'ws'); const other = join(base, 'other')
  const git = (dir, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a]).toString().trim()
  for (const d of [ws, other]) { mkdirSync(d); git(d, 'init', '-q', '-b', 'main'); git(d, 'config', 'user.name', 't'); git(d, 'config', 'user.email', 't@example.invalid'); writeFileSync(join(d, 'a.txt'), 'one\n'); git(d, 'add', '.'); git(d, 'commit', '-qm', 'first') }
  const linked = link(join(other, 'a.txt'), join(ws, 'link.txt'), 'file'); link(other, join(ws, 'link'))
  writeFileSync(join(ws, 'loop.js'), 'setInterval(() => {}, 1000)\n')
  const host = await startHost({ workspaces: [ws], dataDir: join(base, 'data'), exe })
  t.after(async () => { await host.unload(); host.close(); rmSync(base, { recursive: true, force: true }) })
  const ok = async (cmd, args) => { const r = await host.call(cmd, args); assert.ok('ok' in r, `${cmd}: ${JSON.stringify(r)}`); return r.ok }
  const no = async (cmd, args, code = 'outsideWorkspace') => assert.equal((await host.call(cmd, args)).err?.code, code, cmd)
  const p = await ok('project.open', { path: ws })

  await t.test('nothing outside the workspace is read, written or opened', async () => {
    const out = join(other, 'new.txt')
    await no('project.open', { path: other }); await no('project.init', { path: join(other, 'x') })
    await no('project.clone', { url: ws, parentDir: other, directoryName: 'c' }); await no('project.clone', { url: ws, parentDir: ws, directoryName: '../other/c' })
    await no('project.setRoots', { project: p.id, roots: [ws, other] })
    await no('patch.readFile', { path: '/etc/hostname' }); await no('patch.readFile', { path: join(ws, '..', 'other', 'a.txt') }); await no('patch.readFile', { path: join(ws, linked ? 'link.txt' : 'link/a.txt') })
    await no('patch.save', { path: out, text: 'x' }); await no('patch.save', { path: join(tmpdir(), 'peek-outside.txt'), text: 'x' })
    await no('content.load', { ref: { kind: 'worktree', root: other, path: 'a.txt' } }); await no('content.load', { ref: { kind: 'worktree', root: ws, path: '../other/a.txt' } }); for (const path of [linked ? 'link.txt' : 'link/a.txt', 'link/a.txt', ...(WINDOWS ? ['link./a.txt', '..\\other\\a.txt', join(other, 'a.txt')] : [])]) await no('content.load', { ref: { kind: 'worktree', root: ws, path } })
    await no('content.save', { file: { root: other, path: 'a.txt' }, text: 'x', encoding: 'UTF-8', bom: false, eol: 'lf', expectedHash: null })
    await no('content.copy', { from: { kind: 'worktree', root: other, path: 'a.txt' }, file: { root: ws, path: 'b.txt' }, expectedHash: null })
    await no('files.move', { project: p.id, items: [{ from: { root: ws, path: 'a.txt' }, to: { root: other, path: 'b.txt' } }] })
    await no('repo.info', { root: other }); await no('log.details', { commits: [{ root: other, hash: 'x' }] }); await no('changes.ignore', { files: [{ root: ws, path: 'a.txt' }], target: join(other, '.gitignore') })
    await no('worktree.add', { root: ws, path: join(base, 'tree'), ref: 'main', newBranch: 'n' }); await no('shelf.import', { project: p.id, paths: [out] }); await no('shelf.setLocation', { project: p.id, dir: other, moveExisting: false })
    assert.equal(existsSync(out), false); assert.equal(readFileSync(join(other, 'a.txt'), 'utf8'), 'one\n')
  })
  await t.test('what is left out stays out', async () => { for (const c of ['terminal.open', 'http.send', 'mcp.enable', 'app.testGit', 'ports.kill', 'sdk.approve', 'run.choices', 'run.choose', 'run.control']) await no(c, {}, 'notAvailable') })
  await t.test('Flutter is left out without a trace, the other suggestions are there', async () => {
    mkdirSync(join(ws, 'app', 'lib'), { recursive: true }); writeFileSync(join(ws, 'app', 'pubspec.yaml'), 'name: shop\ndependencies:\n  flutter:\n    sdk: flutter\n'); writeFileSync(join(ws, 'app', 'lib', 'main.dart'), 'void main() {}\n')
    writeFileSync(join(ws, 'package.json'), '{"name":"shop","scripts":{"dev":"node loop.js"}}'); await ok('files.list', { project: p.id, root: ws, path: '' })
    assert.deepEqual(await ok('ext.list', { project: p.id }), { extensions: [], projects: [] })
    const found = await ok('run.discover', { project: p.id }); assert.ok(found.some((x) => x.type === 'npm'), JSON.stringify(found)); assert.deepEqual(found.filter((x) => x.type === 'flutter'), [])
  })
  await t.test('the choices of the Maven window are kept, and only for this project', async () => {
    assert.equal(await ok('maven.options', { project: p.id }), null); const options = { profiles: ['dev', '-Dx=1'], skipTests: true, offline: false, alsoMake: true }
    await ok('maven.setOptions', { project: p.id, options }); assert.deepEqual(await ok('maven.options', { project: p.id }), options); await ok('maven.setOptions', { project: p.id, options: { ...options, profiles: [] } })
  })
  await t.test('the program used as Git cannot be changed, also not with a name given twice', async () => {
    const raw = (body) => fetch(`${host.url}/dsh-peekide/rpc`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-peekide': '1' }, body }).then((r) => r.text())
    const git = '"git":{"executable":"/x/git"}', call = (patch) => `{"cmd":"app.patchSettings","args":{"patch":${patch}}}`
    // The backend gets the body as it came: both have to read it alike.
    for (const body of [call(`{${git}}`), call(`{"git":{},${git}}`), call(`{${git},"git":{}}`), call('{"git":{"executable":"/x/git","executable":""}}'), call('{"git":{"executable":"","executable":"/x/git"}}'), call('{"git":{"\\u0065xecutable":"/x/git"}}'),
      `{"cmd":"app.patchSettings","cmd":"app.info","args":{"patch":{${git}}}}`, `{"cmd":"app.info","cmd":"app.patchSettings","args":{"patch":{${git}}}}`, `{"cmd":"app.patchSettings","args":{"patch":{${git}}},"args":{"patch":{}}}`, `{"cmd":"app.patchSettings","args":{"patch":{${git}},"patch":{}}}`]) {
      await raw(body); assert.equal((await ok('app.settings', {})).git.executable, '', body)
    }
    await no('app.patchSettings', { patch: { git: { executable: '/x/git' } } }, 'notAvailable')
    assert.equal((await ok('app.patchSettings', { patch: { git: { executable: '', fetchPrune: false } } })).git.fetchPrune, false)
  })
  await t.test('normal work inside the workspace goes through', async () => {
    const ref = { kind: 'worktree', root: ws, path: 'a.txt' }; const c = await ok('content.load', { ref })
    await ok('content.save', { file: { root: ws, path: 'a.txt' }, text: 'two\n', encoding: 'UTF-8', bom: false, eol: 'lf', expectedHash: c.hash })
    assert.equal(readFileSync(join(ws, 'a.txt'), 'utf8'), 'two\n')
    await ok('files.list', { project: p.id, root: ws, path: '' }); await ok('files.create', { project: p.id, file: { root: ws, path: 'new/b.txt' }, text: 'b' })
    await ok('patch.save', { path: join(ws, 'not-there-yet.patch'), text: 'x' }); await ok('patch.readFile', { path: join(ws, 'not-there-yet.patch') })
    await ok('branch.create', { roots: [ws], name: 'topic', checkout: false, mode: 'normal' }); assert.match(git(ws, 'branch'), /topic/)
    await ok('worktree.add', { root: ws, path: join(ws, 'tree'), ref: 'topic' }); await ok('repo.info', { root: ws }); await ok('shelf.setLocation', { project: p.id, dir: null, moveExisting: false })
    const v = await ok('log.open', { project: p.id, filter: { paths: [{ root: ws, path: 'a.txt' }] }, options: {} }).catch((e) => e); assert.ok(v.viewId ?? /missing field/.test(v.message), String(v))
  })
  await t.test('unloading only the plugin ends the backend and what it runs', async () => {
    const saved = await ok('run.save', { project: p.id, shared: false, config: { id: '', name: 'loop', type: 'node', program: 'loop.js' } })
    await ok('run.start', { project: p.id, id: saved.id })
    const { ok: backend } = await (await fetch(`${host.url}/dsh-peekide/status`)).json(); assert.ok(alive(backend.pid))
    let child = 0
    for (let i = 0; i < 40 && !child; i++) { await new Promise((r) => setTimeout(r, 100)); child = childOf(backend.pid, 'loop.js') }
    assert.ok(child && alive(child), 'the program runs')
    await host.unload(); assert.equal(alive(backend.pid), false); for (let i = 0; i < 20 && alive(child); i++) await new Promise((r) => setTimeout(r, 50)); assert.equal(alive(child), false)
  })
  await t.test('a second start does not lose its connection when the first one ends', async () => {
    const first = await startHost({ workspaces: [ws], dataDir: join(base, 'data'), exe }); assert.ok((await first.call('app.info')).ok)
    const next = await startHost({ workspaces: [ws], dataDir: join(base, 'data'), exe })
    const info = async () => (await next.call('app.info')).ok?.version
    assert.ok(await info()); await first.unload(); first.close(); assert.ok(await info())
    await next.unload(); next.close()
    if (WINDOWS) assert.equal(readdirSync(join(base, 'data', 'program')).length, 1, 'one copy of the program')
    else assert.ok(!existsSync(dirname(first.socket())) && !existsSync(dirname(next.socket())), 'no socket folder is left')
  })
})

test('when DSH is killed or just ends, the backend still finishes its programs and then itself', { skip: !there && 'needs the backend program: set PEEKIDE_SERVER' }, () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./killed.mjs', import.meta.url)), exe], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr)
})
