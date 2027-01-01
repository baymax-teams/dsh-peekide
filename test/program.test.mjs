import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findProgram, NoProgram, programToRun } from '../lib/program.js'

test('each system gets its own program, and one that has none is told so', (t) => {
  const bin = mkdtempSync(join(tmpdir(), 'peek-bin-')); t.after(() => rmSync(bin, { recursive: true, force: true }))
  const put = (d, f, text = d) => { mkdirSync(join(bin, d), { recursive: true }); writeFileSync(join(bin, d, f), text); return join(bin, d, f) }
  const linux = put('linux-x64', 'peekide-server'), mac = put('darwin-x64', 'peekide-server'), win = put('win32-x64', 'peekide-server.exe')
  const at = (platform, arch) => findProgram(bin, { platform, arch })
  assert.equal(at('linux', 'x64'), linux); assert.equal(at('win32', 'x64'), win)
  // These two run programs for x64 as well; Linux does not.
  assert.equal(at('win32', 'arm64'), win); assert.equal(at('darwin', 'arm64'), mac)
  const own = put('darwin-arm64', 'peekide-server'); assert.equal(at('darwin', 'arm64'), own)
  assert.throws(() => at('linux', 'arm64'), (e) => e instanceof NoProgram && /linux-arm64, only for darwin-arm64, darwin-x64, linux-x64, win32-x64/.test(e.message))
  assert.throws(() => at('freebsd', 'x64'), NoProgram); assert.equal(findProgram(linux, { platform: 'freebsd' }), linux)
})

test('Windows runs a copy, so that the plugin can be updated and removed meanwhile', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'peek-run-')); t.after(() => rmSync(base, { recursive: true, force: true }))
  const bin = join(base, 'bin'), data = join(base, 'data'), file = join(bin, 'win32-x64', 'peekide-server.exe'); mkdirSync(join(bin, 'win32-x64'), { recursive: true }); mkdirSync(data)
  const run = () => programToRun(bin, data, { platform: 'win32', arch: 'x64' })
  writeFileSync(file, 'one'); const one = run(); assert.notEqual(one, file); assert.equal(readFileSync(one, 'utf8'), 'one'); assert.equal(run(), one)
  writeFileSync(file, 'two'); const two = run(); assert.equal(readFileSync(two, 'utf8'), 'two'); assert.ok(!existsSync(one)); assert.equal(readdirSync(join(data, 'program')).length, 1)
  assert.deepEqual(readdirSync(join(two, '..')), ['peekide-server.exe'])
})
