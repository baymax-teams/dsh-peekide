/** The host half of the plugin behind a stand-in for DSH, with a visitor of our choice. */
import http from 'node:http'
import { apply } from '../index.js'
export async function startHost({ workspaces, dataDir, exe, env, port = 0, visitor = () => ({ principal: { kind: 'owner' } }), wrap = () => {}, other = () => false }) {
  const routes = []; const ends = []; let socket
  await apply({
    webServer: { register: (r) => { routes.push(r); return () => routes.splice(routes.indexOf(r), 1) } },
    get: (n) => (n === 'workspaceRegistry' ? { list: () => workspaces.map((path, id) => ({ id, path })) } : undefined),
    effect: (f) => ends.push(f()),
  }, { exe, dataDir, env, log: (m) => { socket = /backend ready, pid \d+, (.*)$/.exec(m)?.[1] ?? socket } })
  const server = http.createServer((req, res) => {
    const p = req.url.split('?')[0]; const r = routes.find((r) => r.kind === 'exact' && r.path === p) ?? routes.find((r) => r.kind === 'prefix' && p.startsWith(r.path + '/'))
    if (!r) { if (other(req, res)) return; res.writeHead(404); return res.end() }
    wrap(req, res); r.handler(req, res, visitor(req))
  })
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${server.address().port}`
  return {
    url, socket: () => socket,
    call: async (cmd, args = {}) => (await fetch(`${url}/dsh-peekide/rpc`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-peekide': '1' }, body: JSON.stringify({ cmd, args }) })).json(),
    unload: async () => { for (const end of ends.splice(0).reverse()) await end?.() },
    close: () => { server.closeAllConnections(); server.close() },
  }
}
