import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const load = (primitives = {}) => {
  let module; globalThis.window = { __ModuleLoader__: { load: (m) => { module = m } } }
  new Function(readFileSync(new URL('../client.js', import.meta.url), 'utf8'))()
  return { id: module.id, ...module.factory((n) => (n === 'react' ? { createElement: () => null } : primitives)) }
}
/** Stands in for DSH: `has` names the services it offers. */
function start(plugin, has = {}) {
  const seen = {}, ends = []
  const ctx = { ...has, locale: { bind: () => (k) => k, register: () => () => {} }, effect: (f) => { const end = f(); if (typeof end === 'function') ends.push(end) }, slots: { inject: (_, f) => f(), register: (o, c) => { seen[o.name] = { ...o, c } } } }
  ctx.inject = (names, f) => { if (names.every((n) => n.split('.').reduce((o, k) => o?.[k], ctx))) f(ctx) }
  plugin.apply(ctx)
  return { seen, stop: () => ends.reverse().forEach((f) => f()) }
}
const settled = () => new Promise((r) => setTimeout(r, 5))

test('the page half registers a row, a page and the frame that outlives it', () => {
  const plugin = load(); const { __test } = plugin
  assert.equal(plugin.id, '@baymax-teams/dsh-peekide'); assert.deepEqual(plugin.inject, ['slots', 'locale'])
  const { seen } = start(plugin)
  assert.deepEqual(Object.keys(seen).sort(), ['main', 'shell.overlay', 'sidebar.panellist'])
  assert.equal(seen.main.key, seen['sidebar.panellist'].id); assert.equal(__test.link.chats, undefined)
  // The place is only announced when it changes, and is taken back when the page closes.
  let n = 0; const stop = __test.store.watch(() => n++); const at = { left: 1, top: 2, width: 3, height: 4 }
  __test.store.set(at); __test.store.set({ ...at }); assert.equal(n, 1); __test.store.set(null); assert.equal(n, 2); stop()
})

test('file addresses of DSH', () => {
  const { fileOf } = load().__test; const in1 = (id) => (id === 's 1' ? '/w/one/' : undefined)
  assert.equal(fileOf('dsh-resource://file/session/s1//w/a%20b/%E4%B8%AD.ts'), '/w/a b/中.ts')
  assert.equal(fileOf('dsh-resource://file/session/s%201/src/a%23.ts', in1), '/w/one/src/a#.ts')
  assert.equal(fileOf('dsh-resource://file/session/s2/src/a.ts', in1), null)
  assert.equal(fileOf('dsh-resource://file/absolute/w/a.ts?x#y'), '/w/a.ts')
  for (const no of ['dsh-resource://plan/1/2', 'sidebar://guide', 'dsh-resource://file/session/s1', 'dsh-resource://file/session/s1/%E4%zz']) assert.equal(fileOf(no), null, no)
})

test('file addresses of a DSH on Windows', () => {
  const { fileOf } = load().__test; const at = (dir) => () => dir
  assert.equal(fileOf('dsh-resource://file/absolute/C:/a%20b/%E4%B8%AD.ts'), 'C:\\a b\\中.ts')
  assert.equal(fileOf('dsh-resource://file/absolute//server/share/a.ts'), '\\\\server\\share\\a.ts')
  assert.equal(fileOf('dsh-resource://file/session/s/D:/w/a.ts', at('C:\\w')), 'D:\\w\\a.ts')
  for (const dir of ['C:\\w', 'C:\\w\\', 'C:/w']) assert.equal(fileOf('dsh-resource://file/session/s/src/a.ts', at(dir)), 'C:\\w\\src\\a.ts', dir)
  assert.equal(fileOf('dsh-resource://file/session/s/a.ts', at('D:\\')), 'D:\\a.ts')
})

test('conversations of a project on Windows are found in any spelling', async () => {
  const plugin = load(), s = (id, cwd) => ({ id, cwd, displayTitle: id, updatedAt: 1, origin: 'user' }), all = [s('same', 'c:/Work/P'), s('below', 'C:\\work\\p\\sub'), s('above', 'C:\\Work'), s('other', 'C:\\Work\\P2'), s('drive', 'D:\\Work\\P')]
  const scope = { sessions: { list: { getSnapshot: () => ({ ids: all.map((x) => x.id), byId: Object.fromEntries(all.map((x) => [x.id, x])) }) } }, workspaces: { list: { getSnapshot: () => ({ archivedSessionIds: [], items: [] }) } } }
  assert.deepEqual((await plugin.__test.conversations(scope, (k) => k).list('C:\\Work\\P')).map((x) => x.id).sort(), ['below', 'same'])
})

test('a click on a code file goes to PeekIDE, everything else stays with DSH', async () => {
  const kept = new Map(); globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  const asked = []; globalThis.fetch = async (u) => { const path = new URL(u, 'http://x').searchParams.get('path'); asked.push(path); if (path.includes('broken')) throw new Error('offline'); return { ok: !path.includes('guest'), json: async () => ({ ok: path.startsWith('/w/') ? '/w' : null }) } }
  const dsh = []; class Bar { openResource(...a) { if (this !== bar) throw new Error('lost its this'); dsh.push(a) } } const bar = new Bar(); const shown = []
  const plugin = load(); const { link, choice } = plugin.__test
  const app = start(plugin, { sidebarRight: bar, sessions: { list: { getSnapshot: () => ({ byId: { s: { cwd: '/w/p' } } }) } }, layout: { selectPanel: (p) => shown.push(p) } })
  const a = (p) => `dsh-resource://file/session/s/${p}`
  bar.openResource(a('/w/p/a.ts'), { params: { line: 7 } }); await settled()
  assert.deepEqual(shown, ['peekide']); assert.deepEqual(dsh, [])
  // The page was not there yet: the file waits for it, and only the last one.
  bar.openResource(a('b.py')); await settled()
  const got = []; link.onOpen((f) => got.push(f)); assert.deepEqual(got, [{ project: '/w', path: '/w/p/b.py', line: undefined }])
  bar.openResource(a('/w/p/a.ts'), { params: { line: 7 } }); await settled(); assert.deepEqual(got[1], { project: '/w', path: '/w/p/a.ts', line: 7 })
  // Shown as they look, outside, a visitor who may not, no connection, another kind of address, a place of its own.
  const rest = [[a('/w/p/README.md')], [a('/w/p/x.PNG')], [a('/etc/passwd')], [a('/w/guest.ts')], [a('/w/broken.ts')], [a('/w/p/far.ts?host=box')], ['dsh-resource://plan/x', { params: { a: 1 } }], [a('/w/p/a.ts'), { paneId: 'p' }]]
  for (const r of rest) bar.openResource(...r); await settled()
  assert.deepEqual(dsh.map(([x]) => x).sort(), rest.map(([x]) => x).sort()); assert.equal(got.length, 2); assert.ok(!asked.includes('/w/p/README.md') && !asked.includes('/w/p/far.ts'))
  dsh.length = 0; choice.set('sidebar'); bar.openResource(a('/w/p/a.ts')); assert.equal(dsh.length, 1); choice.set('peekide')
  // Unloaded, DSH is as it was; also when somebody wrapped it after us, theirs stays.
  app.stop(); assert.ok(!Object.hasOwn(bar, 'openResource'))
  const again = start(load(), { sidebarRight: bar, sessions: {}, layout: {} }); const theirs = () => {}; bar.openResource = theirs; again.stop(); assert.equal(bar.openResource, theirs)
})

test('the last calls of a page that goes away are sent until the host half takes them', async () => {
  const { link } = load().__test, sent = []; let answers = [new Error('gone'), { ok: false }, { ok: true }]
  globalThis.fetch = async (u, o) => { sent.push([u, JSON.parse(o.body), o.keepalive, o.headers['x-peekide']]); const a = answers.shift(); if (a instanceof Error) throw a; return a }
  await link.keep({ cmd: 'content.save', args: { text: 'x' } })
  assert.equal(sent.length, 3); assert.deepEqual(sent[2], ['/dsh-peekide/rpc', { cmd: 'content.save', args: { text: 'x' } }, true, '1'])
  // A browser refuses to go on with a large one after the page is gone.
  answers = [{ ok: true }]; await link.keep({ cmd: 'content.save', args: { text: '中'.repeat(21000) } }); assert.equal(sent[3][2], false)
  answers = [{ ok: false, status: 400 }]; await link.keep({ cmd: 'x' }); assert.equal(sent.length, 5)
})

test('conversations: which are offered, and what is sent', async () => {
  const s = (id, cwd, updatedAt, more = {}) => [id, { id, cwd, updatedAt, displayTitle: `T${id}`, running: false, blank: false, retainedBy: {}, ...more }]
  const byId = Object.fromEntries([s('old', '/w/p', 1), s('new', '/w/p', 9, { running: true }), s('up', '/w', 5), s('down', '/w/p/sub', 4), s('here', '/w/p', 2, { retainedBy: { mainView: 1 } }), s('other', '/w/pp', 8), s('blank', '/w/p', 8, { blank: true }), s('child', '/w/p', 8, { origin: 'subagent' }), s('away', '/w/p', 8), s('nowhere', undefined, 8)])
  const calls = []; let answer = { ok: true, value: { accepted: true } }
  const plugin = load(); const app = start(plugin, {
    sessions: { list: { getSnapshot: () => ({ ids: Object.keys(byId), byId }) } }, workspaces: { list: { getSnapshot: () => ({ archivedSessionIds: ['away'], items: [{ workspaceId: 'W', path: '/w' }, { workspaceId: 'P', path: '/w/p/' }, { workspaceId: 'X', path: '/w/pp' }] }) } },
    uiWorkspace: { connectWorkspace: async (w) => { calls.push(['new', w]); return 'fresh' }, openSession: (id) => calls.push(['show', id]) }, remote: { session: { prompt: async (r) => { calls.push(['prompt', r]); return answer } } },
  })
  const { chats } = plugin.__test.link
  assert.deepEqual((await chats.list('/w/p')).map((c) => c.id), ['here', 'new', 'down', 'old'])
  assert.deepEqual((await chats.list('/w/p/none')).map((c) => c.id), ['here', 'new', 'up', 'old'], 'no conversation of its own')
  assert.deepEqual((await chats.list('/w/p')).slice(0, 2), [{ id: 'here', title: 'There', busy: false, current: true }, { id: 'new', title: 'Tnew', busy: true, current: false }])
  assert.deepEqual(await chats.send('/w/p', 'hello', 'old'), { id: 'old', title: 'Told' })
  assert.deepEqual({ ...calls[0][1], requestId: 0, clientTimeZone: 0 }, { requestId: 0, sessionId: 'old', mode: 'queue', content: [{ type: 'text', text: 'hello' }], clientTimeZone: 0 })
  assert.match(calls[0][1].requestId, /^[0-9a-f]{32}$/)
  assert.deepEqual(await chats.send('/w/p/sub', 'hi'), { id: 'fresh', title: 'newChat' }); assert.deepEqual(calls[1], ['new', 'P']); assert.equal(calls[2][1].sessionId, 'fresh')
  answer = { ok: false, error: { message: 'busy' } }; await assert.rejects(chats.send('/w/p', 'x', 'old'), /busy/); await assert.rejects(chats.send('/z', 'x'), /noWorkspace/)
  app.stop(); assert.equal(plugin.__test.link.chats, undefined)
})

test('the package names everything it ships', () => {
  const p = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  for (const f of ['bin', 'app', 'lib', 'docs', 'licenses', 'LICENSE', 'NOTICE', 'cordis.patch.yml', 'client.js', 'index.js']) assert.ok(p.files.includes(f), f)
  const text = (f) => readFileSync(new URL(`../licenses/${f}`, import.meta.url), 'utf8')
  for (const f of ['inter-OFL.txt', 'geist-mono-OFL.txt']) assert.match(text(f), /SIL OPEN FONT LICENSE/i); assert.match(text('interface.txt'), /^react \d/m); assert.match(text('backend.txt'), /^tokio \d/m)
  assert.equal(p.dsh.client.platform, 'web'); assert.match(p.engines.dsh, /<0\.5\.0-0/)
  for (const l of ['zh', 'en']) assert.ok(JSON.parse(readFileSync(new URL(`../locale/${l}.json`, import.meta.url), 'utf8')).meta.detail)
})
