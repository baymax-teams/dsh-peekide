import { symlinkSync } from 'node:fs'
/** A link for a test. Folders work everywhere; for a file Windows wants its developer mode, and then false is returned. */
export function link(to, at, kind = 'junction') {
  try { symlinkSync(to, at, kind); return true } catch (e) { if (kind === 'file' && process.platform === 'win32' && e.code === 'EPERM') return false; throw e }
}
