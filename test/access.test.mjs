import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitted } from '../index.js'
import { check, insideAny, real, seenOutside } from '../lib/gate.js'
import { link } from './link.mjs'

const owner = { principal: { kind: 'owner' } }
const post = (h = {}) => ({ method: 'POST', headers: { 'content-type': 'application/json', 'x-peekide': '1', ...h } })

test('only the signed-in owner, only from our own page', () => {
  assert.equal(admitted(post(), owner, 'POST'), null)
  assert.equal(admitted(post(), undefined, 'POST')[0], 401)
  for (const kind of ['guest', 'liveshare', 'member']) assert.equal(admitted(post(), { principal: { kind } }, 'POST')[0], 403)
  assert.equal(admitted(post({ 'sec-fetch-site': 'cross-site' }), owner, 'POST')[0], 403)
  assert.equal(admitted(post({ 'sec-fetch-site': 'same-site' }), owner, 'POST')[0], 403)
  assert.equal(admitted({ method: 'POST', headers: { 'content-type': 'application/json' } }, owner, 'POST')[0], 403)
  assert.equal(admitted({ method: 'POST', headers: { 'content-type': 'text/plain', 'x-peekide': '1' } }, owner, 'POST')[0], 403)
  assert.equal(admitted({ method: 'GET', headers: {} }, owner, 'POST')[0], 405)
})

test('terminal, HTTP client, MCP and desktop commands are refused on the host', () => {
  for (const cmd of ['terminal.open', 'terminal.write', 'http.send', 'mcp.enable', 'app.openTerminal', 'app.openInEditor', 'app.installCommandLineTools', 'ports.kill', 'something.new']) assert.throws(() => check({ cmd, args: {} }, []), { code: 'notAvailable' })
  for (const cmd of ['commit.run', 'run.start', 'debug.step', 'app.settings', 'content.save']) assert.doesNotThrow(() => check({ cmd, args: {} }, []))
})

test('no setting names a program to run', () => {
  const patch = (patch) => () => check({ cmd: 'app.patchSettings', args: { patch } }, [])
  for (const p of [{ git: { executable: '/bin/sh' } }, { git: { fetchPrune: true, executable: 'C:\\x.exe' } }, { git: { executable: ['x'] } }, { appearance: { externalEditor: 'sh {file}' } }]) assert.throws(patch(p), { code: 'notAvailable' }, JSON.stringify(p))
  for (const p of [{ git: { executable: '' } }, { git: { executable: null } }, { git: null }, { git: { fetchPrune: false } }, { appearance: { theme: 'dark' } }, { ui: { left: 300 } }]) assert.doesNotThrow(patch(p), JSON.stringify(p))
})

test('options that share their name with a folder go through', () => {
  assert.doesNotThrow(() => check({ cmd: 'rebase.start', args: { options: { root: true } } }, []))
  assert.throws(() => check({ cmd: 'rebase.start', args: { root: '/etc', options: { root: true } } }, []), { code: 'outsideWorkspace' })
})

test('library sources: only what a language server named, and only to read', () => {
  const sources = seenOutside(3); const lib = { root: '/usr/lib/go/src/strings', path: 'strings.go' }; const no = { code: 'outsideWorkspace' }
  const load = (f) => check({ cmd: 'content.load', args: { ref: { kind: 'worktree', ...f } } }, [], sources)
  assert.throws(() => load(lib), no)
  sources.note([{ file: lib, external: true }, { file: { root: '/ws/p', path: 'a.go' } }, null, { external: true }]); load(lib)
  check({ cmd: 'lang.definition', args: { project: 'p', file: lib, text: '', line: 0, column: 0 } }, [], sources); check({ cmd: 'lang.close', args: { project: 'p', file: lib } }, [], sources)
  // What was inside the project is judged as ever; neighbours, detours and every other command stay out.
  for (const f of [{ root: '/ws/p', path: 'a.go' }, { ...lib, path: 'builder.go' }, { root: '/usr/lib/go/src/strings/x', path: '../strings.go' }, { root: '/usr/lib/go', path: 'src/strings/other.go' }, { ...lib, path: '/strings.go' }]) assert.throws(() => load(f), no, JSON.stringify(f))
  for (const [cmd, args] of [['content.save', { file: lib, text: '' }], ['files.trash', { files: [lib] }], ['files.copy', { items: [{ from: lib, to: { root: '/ws', path: 'x' } }] }], ['diff.load', { left: { kind: 'empty' }, right: { kind: 'worktree', ...lib } }], ['content.copy', { from: { kind: 'worktree', ...lib }, file: lib }], ['history.open', { ...lib, isDirectory: false }]]) assert.throws(() => check({ cmd, args }, [], sources), no, cmd)
  // The oldest are forgotten first; one that is named again counts as new.
  const at = (i) => ({ root: '/l', path: `${i}.go` }); sources.note([1, 2].map((i) => ({ file: at(i), external: true }))); sources.note([{ file: lib, external: true }, { file: at(3), external: true }])
  load(lib); load(at(3)); assert.throws(() => load(at(1)), no)
  assert.ok(sources.asks('lang.references') && !sources.asks('lang.hover')); sources.note(undefined); sources.note({})
})

test('only folders inside a workspace can be opened', (t) => {
  const base = real(mkdtempSync(join(tmpdir(), 'peek-gate-'))); t.after(() => rmSync(base, { recursive: true, force: true })); const ws = join(base, 'ws'); mkdirSync(join(ws, 'a'), { recursive: true }); mkdirSync(join(base, 'ws-other')); link(join(base, 'ws-other'), join(ws, 'link'))
  assert.ok(insideAny([ws], ws)); assert.ok(insideAny([ws], join(ws, 'a')))
  for (const p of [base, join(base, 'ws-other'), join(ws, '..', 'ws-other'), join(ws, 'link'), join(ws, 'link', 'new'), 'a', '/etc', '/nowhere/x']) assert.ok(!insideAny([ws], p), p)
  // A file or folder about to be made counts by the folder it goes into.
  assert.ok(insideAny([ws], join(ws, 'missing', 'new.txt')))
})

test('links inside a project do not lead out of the workspace', (t) => {
  const base = real(mkdtempSync(join(tmpdir(), 'peek-gate-'))); t.after(() => rmSync(base, { recursive: true, force: true })); const root = join(base, 'ws/p'), out = join(base, 'out')
  mkdirSync(join(root, 'src'), { recursive: true }); mkdirSync(out); writeFileSync(join(out, 'secret'), ''); writeFileSync(join(root, 'a'), '')
  for (const [to, name] of [[out, 'link'], [join(out, 'not-yet'), 'void'], [join(root, 'src'), 'near']]) link(to, join(root, name))
  // Windows may refuse links to files; what goes through them is then left out below.
  const one = link(join(out, 'secret'), join(root, 'one'), 'file')
  const f = (path) => ({ root, path }); const go = (cmd, args) => check({ cmd, args }, [join(base, 'ws')]); const no = { code: 'outsideWorkspace' }
  for (const [cmd, args] of [
    ['files.create', { file: f('link/new') }], ['files.create', { file: f('void/new') }], ['files.list', f('link')], ['files.trash', { files: [f('a'), f('link/secret')] }],
    ['files.copy', { items: [{ from: f('a'), to: f('link/x') }] }], ['files.copy', { items: [{ from: f('one'), to: f('b') }] }], ['files.move', { items: [{ from: f('a'), to: f('link/x') }] }],
    ['diff.load', { left: { kind: 'empty' }, right: { kind: 'worktree', ...f('link/secret') } }], ['history.get', { root, rev: 'HEAD', path: 'a', localPath: 'link/a' }], ['changes.rollback', { items: [{ file: f('link/secret') }] }],
    ['search.text', { query: { text: 'x', dir: f('link') } }], ['search.replace', { files: [{ file: f('one') }] }], ['content.save', { file: f('void') }], ['content.load', { ref: { kind: 'worktree', ...f('one') } }], ['patch.apply', { files: [{ target: f('link/x') }] }],
  ]) if (one || !JSON.stringify(args).includes('"one"')) assert.throws(() => go(cmd, args), no, `${cmd} ${JSON.stringify(args)}`)
  // Links that stay inside, the links themselves, and what git has stored are ordinary work; so is what is long gone from the disk.
  for (const [cmd, args] of [
    ['files.create', { file: f('near/new') }], ['content.load', { ref: { kind: 'worktree', ...f('near/x') } }], ['files.trash', { files: [f('one')] }], ['files.move', { items: [{ from: f('link'), to: f('renamed') }] }], ['changes.addToVcs', { files: [f('one')] }], ['conflict.load', { file: f('void') }],
    ['diff.load', { left: { kind: 'revision', rev: 'HEAD', ...f('link/old') }, right: { kind: 'empty' } }], ['history.open', { ...f('gone/dir/file'), isDirectory: false }], ['history.open', { ...f('a/was/a/folder'), isDirectory: false }], ['files.list', f('')], ['search.text', { query: { text: 'x' } }],
  ]) go(cmd, args)
})

test('capitals and links in front of a workspace do not matter where the disk does not care', { skip: process.platform === 'linux' && 'capitals matter here' }, (t) => {
  const base = mkdtempSync(join(tmpdir(), 'Peek-Case-')); t.after(() => rmSync(base, { recursive: true, force: true })); const ws = join(base, 'Work'); mkdirSync(join(ws, 'Src'), { recursive: true }); mkdirSync(join(base, 'Work-2')); link(ws, join(base, 'also'))
  for (const p of [join(base, 'work', 'src'), ws.toUpperCase(), join(base, 'also', 'SRC', 'new.txt')]) assert.ok(insideAny([ws], p), p)
  assert.ok(insideAny([join(base, 'also')], join(ws, 'Src'))); assert.ok(insideAny([ws.toLowerCase()], join(ws, 'Src')))
  assert.ok(!insideAny([ws], join(base, 'work-2')))
})

test('what Windows reads otherwise than it is written', { skip: process.platform !== 'win32' && 'needs Windows' }, (t) => {
  const base = real(mkdtempSync(join(tmpdir(), 'peek-win-'))); t.after(() => rmSync(base, { recursive: true, force: true })); const ws = join(base, 'ws'); mkdirSync(join(ws, 'a'), { recursive: true }); mkdirSync(join(base, 'out')); writeFileSync(join(base, 'out', 'secret'), ''); link(join(base, 'out'), join(ws, 'link'))
  const w = ws.replace(/\\/g, '/')
  // A path without a drive belongs to the drive of the current folder: once from there, once from the drive of the workspace.
  const from = process.cwd()
  for (const here of [from, base]) try {
    process.chdir(here)
    for (const p of [ws, w, `${w}/a/new.txt`, `${ws}\\a\\.hidden`, `${ws}\\`, `${ws}\\.\\a`]) assert.ok(insideAny([ws], p), p)
    for (const p of [`${ws}\\link.`, `${ws}\\link \\secret`, `${ws}\\link.\\secret`, `${ws}\\a\\..\\..\\out`, `${w}/a/../../out`, `${ws}\\link::$INDEX_ALLOCATION\\secret`, `\\\\?\\${ws}\\a`, `//./${w}/a`, `\\\\server\\share\\x`, '//server/share/x', ws.slice(2), w.slice(2), '\\', '/', `${ws.slice(0, 2)}a`, 'C:', `${ws}\\C:\\Windows`]) assert.ok(!insideAny([ws], p), p)
    for (const path of [ws.slice(2), w.slice(2)]) assert.throws(() => check({ cmd: 'project.open', args: { path } }, [ws]), { code: 'outsideWorkspace' }, `${path} from ${here}`)
  } finally { process.chdir(from) } // a folder that somebody is in cannot be removed
  const no = { code: 'outsideWorkspace' }
  for (const path of ['C:', 'C:x', 'c:\\Windows\\win.ini', '\\Windows', '/Windows', '\\', '/', '\\a\\x.txt', '/a/x.txt', '..\\out', 'a\\..\\..\\out', 'a/..\\../out', 'link.\\secret', 'link./secret', 'link /secret', '\\\\server\\share\\x']) for (const cmd of ['content.save', 'files.create', 'changes.rollback']) assert.throws(() => check({ cmd, args: { file: { root: ws, path } } }, [ws]), no, `${cmd} ${path}`)
  check({ cmd: 'content.save', args: { file: { root: w, path: 'a/x.txt' } } }, [ws]); check({ cmd: 'content.save', args: { file: { root: ws, path: 'a\\x.txt' } } }, [ws])
})
