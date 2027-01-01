import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startHost } from './host.mjs'
import { troublePage } from '../index.js'
import { createBackend } from '../lib/backend.js'

test('a backend that cannot start is not tried again for every call, and says why', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'peek-start-')); t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const lines = []; const b = createBackend({ exe: join(dataDir, 'not-there'), dataDir, log: (m) => lines.push(m) })
  for (let i = 0; i < 5; i++) await assert.rejects(b.get())
  assert.equal(lines.filter((l) => /cannot be started/.test(l)).length, 1, lines.join('\n'))
  assert.deepEqual(b.status(), { running: false, pid: null }); await b.stop(); await assert.rejects(b.get(), /stopping/)
})

test('the page says why PeekIDE does not start', { skip: !existsSync(fileURLToPath(new URL('../app/index.html', import.meta.url))) && 'needs the built interface in app/' }, async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'peek-why-')), bin = join(base, 'bin'); mkdirSync(join(bin, 'plan9-mips'), { recursive: true }); writeFileSync(join(bin, 'plan9-mips', 'x'), '')
  const host = await startHost({ workspaces: [base], dataDir: join(base, 'data'), exe: bin }); t.after(async () => { await host.unload(); host.close(); rmSync(base, { recursive: true, force: true }) })
  const page = async (lang) => (await fetch(`${host.url}/dsh-peekide/app/index.html`, { headers: { 'accept-language': lang } })).text()
  assert.match(await page('zh-CN,zh;q=0.9'), /没有适合这台电脑的程序[^]*only for plan9-mips/); assert.match(await page('en-US'), /no program for this computer/)
})
test('the reason is shown as text, with advice for the system', () => {
  const p = troublePage(new Error('<img src=x>'), 'zh', 'win32'); assert.ok(!p.includes('<img') && p.includes('杀毒软件')); assert.match(troublePage(new Error('x'), 'zh', 'linux'), /glibc 2\.28/); assert.match(troublePage(new Error('x'), '', 'darwin'), /DSH log/)
})
