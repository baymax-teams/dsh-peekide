import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { pageFor } from '../index.js'
import { socketRoom } from '../lib/backend.js'
import { childEnv } from '../lib/env.js'
import { listFolder, projectOf, withWorkspaces } from '../lib/folders.js'
import { real } from '../lib/gate.js'
import { link } from './link.mjs'

test('credentials and DSH facts stay with DSH', () => {
  const e = childEnv({ PATH: '/bin', HOME: '/h', LANG: 'C', SSH_AUTH_SOCK: '/s', HTTPS_PROXY: 'p', MOARK_API_KEY: 'x', GITHUB_TOKEN: 'x', DB_PASSWORD: 'x', my_secret: 'x', DSH_HOME: '/d', dsh_x: '1', NODE_OPTIONS: '--import x', JOURNAL_STREAM: '1' })
  assert.deepEqual(Object.keys(e).sort(), ['HOME', 'HTTPS_PROXY', 'LANG', 'PATH', 'SSH_AUTH_SOCK'])
  // What is set for PeekIDE on purpose is passed on, also under such a name.
  const own = childEnv({ PATH: 'a', LANG: 'C' }, { path: ['x', 'y'], env: { LANG: 'zh', MY_TOKEN: 1 } })
  assert.deepEqual(own, { PATH: ['x', 'y', 'a'].join(delimiter), LANG: 'zh', MY_TOKEN: '1' })
  // On Windows the name is written `Path`, and there must be only one of it.
  assert.deepEqual(childEnv({ Path: 'a', Temp: 't' }, { path: ['x'], env: { TEMP: 'u' }, platform: 'win32' }), { Path: 'x;a', Temp: 'u' })
  assert.deepEqual(childEnv({ Path: 'a' }, { path: ['x'], platform: 'linux' }), { Path: 'a', PATH: 'x' })
})

test('the socket file gets a short path of its own', (t) => {
  const deep = mkdtempSync(join(tmpdir(), 'peek-deep-')); t.after(() => rmSync(deep, { recursive: true, force: true }))
  const long = join(deep, 'x'.repeat(100)); mkdirSync(long); const short = tmpdir()
  const a = socketRoom([undefined, long, join(short, 'not-there'), short]); const b = socketRoom([short])
  t.after(() => [a, b].forEach((d) => rmSync(d, { recursive: true, force: true })))
  assert.notEqual(a, b); assert.ok(a.startsWith(short) && Buffer.byteLength(join(a, 's')) <= 107)
  if (process.platform !== 'win32') assert.equal(statSync(a).mode & 0o777, 0o700)
  assert.throws(() => socketRoom([long]), /short enough/)
})

test('the page is told where it is, and the text cannot break out of the attribute', () => {
  const p = pageFor('<html><head></head></html>', `/home/o'brien"><x>`)
  const text = p.match(/content='([^']*)'/)[1]
  assert.ok(!text.includes('<')); assert.equal(JSON.parse(text.replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&amp;/g, '&')).home, `/home/o'brien"><x>`)
})

test('the picker and the project list show the workspaces and nothing else', (t) => {
  const base = real(mkdtempSync(join(tmpdir(), 'peek-folders-'))); t.after(() => rmSync(base, { recursive: true, force: true }))
  for (const d of ['ws/src', 'ws/.git', 'other/x']) mkdirSync(join(base, d), { recursive: true })
  writeFileSync(join(base, 'ws/a.txt'), ''); writeFileSync(join(base, 'ws/.git/HEAD'), 'ref: refs/heads/feature/one\n'); link(join(base, 'other'), join(base, 'ws/out')); link(join(base, 'nowhere'), join(base, 'ws/dead'))
  const W = [{ title: 'one', path: join(base, 'ws') }, { title: 'same', path: join(base, 'ws') }, { title: 'gone', path: join(base, 'gone') }]
  assert.deepEqual(listFolder(W, '').entries.map((e) => e.name), ['one', 'same'])
  const f = listFolder(W, join(base, 'ws')); assert.deepEqual(f.entries.map((e) => e.name), ['src', 'a.txt']); assert.equal(f.parent, '')
  assert.equal(listFolder(W, join(base, 'ws/src')).parent, join(base, 'ws'))
  for (const p of [base, join(base, 'other'), join(base, 'ws/out'), '/etc', join(base, 'ws/../other')]) assert.throws(() => listFolder(W, p), { code: 'outsideWorkspace' }, p)
  assert.throws(() => listFolder(W, join(base, 'ws/a.txt')), { code: 'notFolder' })
  assert.throws(() => listFolder(W, join(base, 'ws/none')), { code: 'notFound' })
  const r = withWorkspaces([{ path: join(base, 'other'), name: 'other' }], W); assert.deepEqual(r.map((x) => [x.name, x.branch]), [['one', 'feature/one']])
  assert.equal(withWorkspaces([{ path: join(base, 'ws'), name: 'ws', lastOpened: 5 }], W).length, 1)
})

test('a file named in a conversation: its innermost workspace, or nothing', (t) => {
  const base = real(mkdtempSync(join(tmpdir(), 'peek-where-'))); t.after(() => rmSync(base, { recursive: true, force: true }))
  mkdirSync(join(base, 'ws/in/src'), { recursive: true }); mkdirSync(join(base, 'other'))
  for (const [f, v] of [['ws/a.txt', 'a'], ['ws/empty', ''], ['ws/in/src/b c.ts', 'b'], ['ws/bin', Buffer.from([1, 0, 2])], ['other/x.ts', 'x']]) writeFileSync(join(base, f), v)
  link(join(base, 'other/x.ts'), join(base, 'ws/out.ts'), 'file')
  const at = (p) => projectOf([{ path: join(base, 'ws') }, { path: join(base, 'ws/in') }, { path: join(base, 'gone') }], p.startsWith('/') || !p ? p : join(base, p))
  assert.equal(at('ws/a.txt'), join(base, 'ws')); assert.equal(at('ws/empty'), join(base, 'ws')); assert.equal(at('ws/in/src/b c.ts'), join(base, 'ws/in'))
  for (const p of ['ws/bin', 'ws/in/src', 'ws/none.ts', 'other/x.ts', 'ws/out.ts', '/etc/passwd', '']) assert.equal(at(p), null, p)
  assert.equal(projectOf([{ path: join(base, 'ws') }], `${base}/ws/../other/x.ts`), null)
})
