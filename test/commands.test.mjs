import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ALLOWED, HOST_PATHS, LEFT_OUT, OUTSIDE } from '../lib/commands.js'

/** Words of the same shape in other matches of the backend. */
const NO_COMMANDS = new Set(['config.worktree', 'manage.py', 'package.json'])
const source = fileURLToPath(new URL('../upstream', import.meta.url))
test('every command of the interface is either allowed or left out on purpose', { skip: !existsSync(source) && 'the PeekIDE source is not here' }, async () => {
  const { backendCommands, contractCommands } = await import('./contract.mjs')
  const known = contractCommands(source); const out = Object.keys(LEFT_OUT).flatMap((k) => k.split(' '))
  assert.ok(known.length > 250)
  if (existsSync(`${source}/crates`)) assert.deepEqual(backendCommands(source).filter((c) => !known.includes(c) && !NO_COMMANDS.has(c)), [], 'the backend knows more')
  assert.deepEqual(known.filter((c) => !ALLOWED.has(c) && !out.includes(c)), [], 'decide about these')
  assert.deepEqual([...ALLOWED, ...out].filter((c) => !known.includes(c)), [], 'no such command')
  assert.deepEqual(out.filter((c) => ALLOWED.has(c)), [])
  for (const c of [...Object.keys(HOST_PATHS), ...Object.keys(OUTSIDE)]) assert.ok(ALLOWED.has(c), c)
})
