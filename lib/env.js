/**
 * The environment of the backend and of everything it runs. The rule is DSH's own (dsh-subprocess, scrubbedParentEnv):
 * names that look like credentials and all DSH_* stay behind. What describes the DSH service itself stays behind as well.
 */
const SECRET = /KEY|PASSWORD|SECRET|TOKEN/i
const SERVICE = new Set(['NODE_OPTIONS', 'NODE_CHANNEL_FD', 'NODE_UNIQUE_ID', 'INVOCATION_ID', 'JOURNAL_STREAM', 'MANAGERPID', 'NOTIFY_SOCKET', 'WATCHDOG_PID', 'WATCHDOG_USEC', 'SYSTEMD_EXEC_PID', 'MEMORY_PRESSURE_WATCH', 'MEMORY_PRESSURE_WRITE', 'LISTEN_PID', 'LISTEN_FDS'])
/** `path` goes in front of PATH, `env` over everything else: both are written by the person who runs this DSH. */
export function childEnv(from = process.env, { path = [], env = {}, platform = process.platform } = {}) {
  const kept = Object.fromEntries(Object.entries(from).filter(([k, v]) => v !== undefined && !SECRET.test(k) && !k.toUpperCase().startsWith('DSH_') && !SERVICE.has(k)))
  // On Windows `Path` and `PATH` are one name, and a program must not be given both.
  const own = (name) => (platform === 'win32' && Object.keys(kept).find((k) => k.toUpperCase() === name.toUpperCase())) || name
  for (const [k, v] of Object.entries(env)) kept[own(k)] = String(v)
  if (path.length) kept[own('PATH')] = [...path, kept[own('PATH')]].filter(Boolean).join(platform === 'win32' ? ';' : ':')
  return kept
}
