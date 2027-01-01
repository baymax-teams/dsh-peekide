/**
 * Puts a finished file in the place of the old one, in one step.
 *
 * Windows refuses this for as long as anyone has the old file open: another
 * request that is just reading it, a virus scanner, a backup. That passes
 * within moments, so it is tried again for about a second, as DSH itself does.
 * Timers there tick only every 15 ms, so a wait often ends together with that
 * of the reader; several tries in a row after each wait get past its read.
 * Elsewhere a failure is final and is reported at once.
 *
 * Shared code (dsh-plugins/shared/replace-file.js): change it there, then run
 * scripts/同步公共代码.py. Every plugin carries its own copy.
 */
import { renameSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'

const WAITS = [20, 40, 80, 160, 200, 200, 200, 200], IN_A_ROW = 10
const passes = (error, platform) => platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error?.code)

/** `from` and `to` are files, or folders where `to` does not exist. */
export async function replaceFile(from, to, { platform = process.platform, move = rename } = {}) {
  for (let i = 0; ; i++) {
    try { return await move(from, to) } catch (error) {
      if (i === (WAITS.length + 1) * IN_A_ROW - 1 || !passes(error, platform)) throw error
      if (i % IN_A_ROW === IN_A_ROW - 1) await wait(WAITS[(i + 1) / IN_A_ROW - 1])
    }
  }
}

/**
 * The same for the few places that cannot wait for a promise. It waits out other programs only: a read that this very
 * process has begun with a promise cannot finish meanwhile, so a file kept with this must be read with readFileSync.
 */
export function replaceFileSync(from, to, { platform = process.platform, move = renameSync } = {}) {
  for (let i = 0; ; i++) {
    try { return move(from, to) } catch (error) {
      if (i >= WAITS.length || !passes(error, platform)) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, WAITS[i])
    }
  }
}
