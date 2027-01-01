/** PeekIDE in DSH, host half: serves the interface and passes its calls to a backend that only this machine can reach. */
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createBackend } from './lib/backend.js'
import { openWorkspaces } from './lib/dsh-workspaces.js'
import { listFolder, projectOf, withWorkspaces } from './lib/folders.js'
import { NONE, RUNS } from './lib/commands.js'
import { check, Refused, seenOutside } from './lib/gate.js'
import { NoProgram } from './lib/program.js'

export const name = 'dsh-peekide'
export const inject = ['webServer', 'connection']
export const ROOT = '/dsh-peekide'
/** Not in the web version. lib/commands.js refuses their commands; this only keeps them off the page. */
export const WITHOUT = ['desktop', 'terminal', 'http', 'mcp', 'update']
const HERE = dirname(fileURLToPath(import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json' }
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"
const MAX_BODY = 64 * 1024 * 1024

const json = (res, status, value) => {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body) })
  res.end(body)
}

/** DSH has checked the sign-in; here only the owner gets further, and only with calls made by our own page. */
export function admitted(req, peer, method) {
  if (!peer) return [401, 'sign in first']
  if (peer.principal?.kind !== 'owner') return [403, 'only the owner of this DSH may use PeekIDE']
  if (req.method !== method) return [405, 'method not allowed']
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && !(method === 'GET' && site === 'none')) return [403, 'cross-site request']
  if (method === 'POST' && (req.headers['x-peekide'] !== '1' || !String(req.headers['content-type']).startsWith('application/json'))) return [403, 'not a call of the PeekIDE page']
  return null
}

const readBody = (req) => new Promise((resolve, reject) => {
  const parts = []; let size = 0
  req.on('data', (d) => { size += d.length; if (size > MAX_BODY) { reject(new Refused('tooLarge', 'too large')); req.destroy() } else parts.push(d) })
  req.on('end', () => resolve(Buffer.concat(parts))); req.on('error', reject)
})
const bufferOf = async (stream) => { const parts = []; for await (const d of stream) parts.push(d); return Buffer.concat(parts) }

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
/** Shown instead of PeekIDE when its program does not start: the interface alone could only say that nothing answers. */
export function troublePage(error, languages = '', system = process.platform) {
  const zh = /^zh/i.test(languages.trim()), none = error instanceof NoProgram, t = (en, cn) => (zh ? cn : en)
  const hint = none ? t('Install a package that contains the program for this computer.', '请换用包含这台电脑所需程序的安装包。')
    : system === 'win32' ? t('If a virus scanner has stopped peekide-server.exe, allow it to run, then try again.', '如果是杀毒软件拦下了 peekide-server.exe，请允许它运行，再重试。')
    : system === 'linux' ? t('It needs glibc 2.28 or later, as Node.js 24 does.', '它需要 glibc 2.28 或更高，和 Node.js 24 的要求相同。')
    : t('Try again; the DSH log says more.', '请重试；更多信息在 DSH 的日志里。')
  return `<!doctype html><html lang="${zh ? 'zh-CN' : 'en'}"><head><meta charset="utf-8"><title>PeekIDE</title><link rel="stylesheet" href="../theme/theme.css"><script src="../theme/bridge.js"></script>
<style>body{margin:0;height:100vh;display:grid;place-items:center;font:14px/1.6 system-ui,sans-serif;background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary,CanvasText)}main{max-width:560px;padding:24px}h1{font-size:18px;margin:0 0 8px}code{display:block;margin:12px 0;white-space:pre-wrap;overflow-wrap:anywhere;opacity:.75}a{color:inherit}</style></head>
<body><main data-peekide-trouble><h1>${none ? t('PeekIDE has no program for this computer', 'PeekIDE 没有适合这台电脑的程序') : t('PeekIDE could not start', 'PeekIDE 没能启动')}</h1><p>${hint}</p><code>${escape(error.message)}</code><p><a href="index.html">${t('Try again', '重试')}</a></p></main></body></html>`
}

/** The page learns from this where the calls go and what is left out; see src/host.ts of PeekIDE. */
export function pageFor(html, home) {
  const text = JSON.stringify({ base: ROOT, name: 'DSH', platform: { darwin: 'macos', win32: 'windows' }[process.platform] ?? 'linux', home, without: WITHOUT }).replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;')
  return html.replace('</head>', () => `  <meta name="peekide-host" content='${text}'>\n    <link rel="stylesheet" href="../theme/theme.css">\n    <script src="../theme/bridge.js"></script>\n  </head>`)
}

export async function apply(ctx, config = {}) {
  /** Sources of libraries that a language server has pointed at: these files, and no others, may be read outside. */
  const sources = seenOutside()
  // A few lines about the backend; on the console they reach the log of the DSH service.
  const log = config.log ?? ((m) => console.log(`[${name}] ${m}`))
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const backend = createBackend({ exe: config.exe ?? join(HERE, 'bin'), dataDir: config.dataDir ?? join(home, 'peekide'), env: config.env, path: config.path, log })
  const workspaces = () => {
    // Every folder of a workspace is one to open; the first carries the workspace's own name.
    try { return openWorkspaces(ctx.get('workspaceRegistry')).flatMap((w) => w.folders.map((path, i) => ({ id: i ? `${w.id}#${i}` : w.id, title: (!i && w.title) || basename(path) || path, path }))) } catch { return [] }
  }
  const route = (kind, path, method, run) => ctx.effect(() => ctx.webServer.register({ kind, path: ROOT + path, auth: 'required', handler: async (req, res, peer) => {
    const no = admitted(req, peer, method)
    if (no) return json(res, no[0], { err: { code: 'forbidden', message: no[1] } })
    try { await run(req, res) } catch (e) {
      if (e instanceof Refused) return json(res, 200, { err: { code: e.code, message: e.message } })
      log(`${path}: ${e.message}`)
      if (res.headersSent) res.destroy(); else json(res, 502, { err: { code: 'backend', message: 'The PeekIDE backend does not answer' } })
    }
  } }), `${name}: ${method} ${ROOT}${path}`)

  route('exact', '/status', 'GET', async (req, res) => json(res, 200, { ok: backend.status() }))
  route('exact', '/folders', 'GET', async (req, res) => json(res, 200, { ok: listFolder(workspaces(), new URL(req.url, 'http://x').searchParams.get('path') ?? '') }))
  route('exact', '/where', 'GET', async (req, res) => json(res, 200, { ok: projectOf(workspaces(), new URL(req.url, 'http://x').searchParams.get('path') ?? '') }))
  const rpc = async (req, res) => {
    const body = await readBody(req); let call
    try { call = JSON.parse(body) } catch { return json(res, 400, { err: { code: 'invalidArgs', message: 'not JSON' } }) }
    if (Object.hasOwn(NONE, call?.cmd)) return json(res, 200, { ok: NONE[call.cmd] })
    const places = workspaces()
    check(call, places.map((w) => w.path), sources)
    const { socketPath } = await backend.get()
    const answer = await new Promise((resolve, reject) => http.request({ socketPath, path: '/rpc', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': body.length } }, resolve).on('error', reject).end(body))
    if (call.cmd === 'app.recent') {
      const v = JSON.parse(await bufferOf(answer))
      return json(res, 200, v.ok ? { ok: withWorkspaces(v.ok, places) } : v)
    }
    if (call.cmd === 'run.discover') {
      const v = JSON.parse(await bufferOf(answer))
      return json(res, 200, v.ok ? { ok: v.ok.filter((x) => RUNS.has(x.type)) } : v)
    }
    if (sources.asks(call.cmd)) {
      const v = JSON.parse(await bufferOf(answer))
      sources.note(v.ok)
      return json(res, 200, v)
    }
    res.writeHead(answer.statusCode, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    answer.on('error', () => res.destroy()).pipe(res)
  }
  route('exact', '/rpc', 'POST', rpc)
  route('exact', '/events', 'GET', async (req, res) => {
    const { socketPath } = await backend.get()
    const up = http.get({ socketPath, path: '/events' }, (r) => {
      res.writeHead(r.statusCode, { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' })
      res.flushHeaders?.(); r.on('error', () => res.destroy()).pipe(res)
    })
    up.on('error', () => res.destroy()); res.on('close', () => up.destroy())
  })
  for (const part of ['app', 'theme']) route('prefix', `/${part}`, 'GET', async (req, res) => {
    const rel = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(`${ROOT}/${part}`.length)) || '/')
    const base = join(HERE, part); const file = join(base, rel === sep || rel === '.' ? 'index.html' : rel)
    let data = file.startsWith(base + sep) ? await readFile(file).catch(() => null) : null
    if (!data) return json(res, 404, { err: { code: 'notFound', message: 'no such file' } })
    const page = extname(file) === '.html'
    if (page) data = Buffer.from(await backend.get().then(() => pageFor(data.toString(), homedir()), (e) => troublePage(e, req.headers['accept-language'])))
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': data.length, 'x-content-type-options': 'nosniff', 'cache-control': page || part === 'theme' ? 'no-store' : 'private, max-age=31536000, immutable', ...(page ? { 'content-security-policy': CSP, 'referrer-policy': 'no-referrer' } : {}) })
    res.end(data)
  })
  ctx.effect(() => () => backend.stop(), `${name}: backend`)
}
