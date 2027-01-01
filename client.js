/**
 * PeekIDE in DSH, page half: a sidebar row and a page that shows the PeekIDE interface.
 *
 * The interface lives in a frame of its own, so neither side's styles and shortcuts reach the other. The frame is
 * kept in DSH's overlay layer and only laid over the page while that is open: taken out of the document it would
 * start anew, and tabs, cursor and unsaved text would be gone each time another DSH page is looked at.
 *
 * Between the two: files named in a conversation open in PeekIDE, and review comments go to a conversation.
 */
window.__ModuleLoader__.load({
  id: '@baymax-teams/dsh-peekide',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'panel.peekide', ID = 'peekide', ROOT = '/dsh-peekide', SRC = `${ROOT}/app/index.html`

    let place = null
    const watchers = new Set()
    const store = {
      get: () => place,
      set(next) {
        if (next === place || (next && place && ['left', 'top', 'width', 'height'].every((k) => next[k] === place[k]))) return
        place = next; for (const w of [...watchers]) w()
      },
      watch: (w) => { watchers.add(w); return () => watchers.delete(w) },
    }

    /** What the PeekIDE page finds as window.peekideHost, see src/host.ts there; theme/bridge.js hands it over. */
    const files = { opener: null, waiting: [] }
    const link = {
      onOpen(opener) { files.opener = opener; if (opener) for (const f of files.waiting.splice(0)) opener(f) },
    }
    const pause = (ms) => new Promise((r) => setTimeout(r, ms))
    /**
     * The last calls of a PeekIDE page that is going away (text not saved yet, a half-written commit message): with
     * DSH's own page, or because this plugin is being replaced, and then the host half is gone for a few seconds. A
     * save names the content it is based on, so newer content is safe.
     */
    link.keep = async (call) => {
      const body = JSON.stringify(call), keepalive = new Blob([body]).size < 60000
      for (const end = Date.now() + 60000; Date.now() < end; await pause(700)) {
        try {
          const r = await fetch(`${ROOT}/rpc`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-peekide': '1' }, body, keepalive })
          // Taken or refused, that is the answer; only an absent host half is worth another try.
          if (r.ok || r.status === 400) return
        } catch { /* not there yet */ }
      }
    }
    const give = (file) => { if (files.opener) files.opener(file); else files.waiting = [file] }

    /** DSH shows these as they are meant to look; a click on them stays with DSH. */
    const SHOWN = /\.(md|markdown|html?|pdf|docx?|pptx?|xlsx?|csv|tsv|png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i
    const KEY = 'dsh-peekide.files'
    const choice = {
      watchers: new Set(),
      get: () => { try { return localStorage.getItem(KEY) === 'sidebar' ? 'sidebar' : ID } catch { return ID } },
      set(v) { try { localStorage.setItem(KEY, v) } catch { /* private window: as before */ } for (const w of [...choice.watchers]) w() },
      watch: (w) => { choice.watchers.add(w); return () => choice.watchers.delete(w) },
    }
    // The host may be a Windows computer: there both slashes are the same, and so are C:\Src and c:/src.
    const onWindows = (p) => /^([a-z]:[\\/]|[\\/]{2}[^\\/])/i.test(p)
    const full = (p) => p.startsWith('/') || onWindows(p)
    const slash = (p) => p.replace(onWindows(p) ? /(?<!^[a-z]:)[\\/]+$/i : /\/+$/, '')
    const native = (p) => (onWindows(p) ? p.replace(/\//g, '\\') : p)
    const same = (p) => (onWindows(p) ? p.replace(/\\/g, '/').toLowerCase() : p)
    const holds = (dir, path) => { const d = same(slash(dir)), p = same(slash(path)); return p === d || p.startsWith(d.endsWith('/') ? d : `${d}/`) }
    const join = (dir, path) => { const d = slash(dir); return native(`${d}${/[\\/]$/.test(d) ? '' : '/'}${path}`) }

    /** The full path in an address like dsh-resource://file/session/<id>/<path>; null for anything else. */
    function fileOf(address, directoryOf = () => undefined) {
      const m = /^dsh-resource:\/\/file\/(?:session\/([^/]+)|absolute)\/([^?#]+)(\?[^#]*)?/.exec(address)
      // Since DSH 0.4 an address may name another machine; its files are not here.
      if (!m || new URLSearchParams(m[3]).get('host')) return null
      try {
        const path = m[2].split('/').map(decodeURIComponent).join('/')
        if (!m[1]) return native(onWindows(path) ? path : `/${path}`)
        if (full(path)) return native(path)
        const base = directoryOf(decodeURIComponent(m[1]))
        return base ? join(base, path) : null
      } catch { return null }
    }
    /** The project to open for a file, as the host sees it; null when PeekIDE cannot show it. */
    async function projectOf(path, signal) {
      try { const r = await fetch(`${ROOT}/where?path=${encodeURIComponent(path)}`, { signal }); return r.ok ? (await r.json()).ok ?? null : null } catch { return null }
    }

    /**
     * Clicks on a file in a conversation. DSH has no place to register another destination, so its one opener is
     * wrapped for as long as this plugin runs. Whatever is not ours, or does not work out, goes on to DSH as before.
     */
    function takeClicks(bar, directoryOf, open) {
      if (typeof bar?.openResource !== 'function') return () => {}
      const own = Object.hasOwn(bar, 'openResource'), before = bar.openResource
      function openResource(address, options) {
        const plain = !options || Object.keys(options).every((k) => k === 'params')
        const path = plain && choice.get() === ID ? fileOf(address, directoryOf) : null
        if (!path || SHOWN.test(path)) return before.call(this, address, options)
        void projectOf(path).then((project) => { if (project) open({ project, path, line: options?.params?.line }); else before.call(bar, address, options) })
          .catch((e) => console.error('[dsh-peekide] the file was not opened', e))
      }
      bar.openResource = openResource
      return () => { if (bar.openResource !== openResource) return; if (own) bar.openResource = before; else delete bar.openResource }
    }

    /** The conversations that may take review comments. */
    function conversations(scope, t) {
      const newest = (a, b) => b.updatedAt - a.updatedAt
      const find = (id) => scope.sessions.list.getSnapshot().byId[id]
      return {
        async list(project) {
          const all = scope.sessions.list.getSnapshot(), away = new Set(scope.workspaces.list.getSnapshot().archivedSessionIds)
          const current = (s) => (s.retainedBy?.mainView ?? 0) > 0
          const near = all.ids.map((id) => all.byId[id]).filter((s) => s && !s.blank && s.origin !== 'subagent' && s.origin !== 'side' && !away.has(s.id) && s.cwd && (holds(s.cwd, project) || holds(project, s.cwd)))
          // Those of a folder above only matter when the project has none of its own, or when one is open now.
          const own = near.filter((s) => holds(project, s.cwd))
          return (own.length ? near.filter((s) => own.includes(s) || current(s)) : near).sort((a, b) => current(b) - current(a) || newest(a, b)).slice(0, 10)
            .map((s) => ({ id: s.id, title: s.displayTitle, busy: s.running, current: current(s) }))
        },
        async send(project, text, id) {
          let title = id && find(id)?.displayTitle
          if (!id) {
            const home = scope.workspaces.list.getSnapshot().items.filter((w) => holds(w.path, project)).sort((a, b) => b.path.length - a.path.length)[0]
            if (!home) throw new Error(t('noWorkspace'))
            id = await scope.uiWorkspace.connectWorkspace(home.workspaceId); title = t('newChat')
          }
          // crypto.randomUUID is missing on plain http.
          const requestId = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
          const r = await scope.remote.session.prompt({ requestId, sessionId: id, mode: 'queue', content: [{ type: 'text', text }], clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
          if (!r?.ok) throw new Error(r?.error?.message ?? t('refused'))
          return { id, title: title || id }
        },
        show: (id) => scope.uiWorkspace.openSession(id),
      }
    }

    /** A row of DSH's own settings page, built like the rows around it. */
    function FilesRow({ t }) {
      const { Menu, IconChevronDownOutlineRegular: Down } = require('@deepseek-ai/dsh-client-ui-primitives')
      const at = React.useSyncExternalStore(choice.watch, choice.get)
      const [open, setOpen] = React.useState(false)
      const line = (size, height, color) => ({ fontSize: size, lineHeight: `${height}px`, color: `var(--dsw-alias-label-${color})` })
      return h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, padding: '16px 0', borderBottom: '0.5px solid var(--dsw-alias-border-l2)' } },
        h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, paddingRight: 16 } },
          h('div', { style: line(14, 22, 'primary') }, t('files.title')), h('div', { style: line(12, 18, 'tertiary') }, t('files.note'))),
        h(Menu, {
          open, onClose: () => setOpen(false), selectedId: at, align: 'end', portal: true, items: [{ id: ID, label: t('panel') }, { id: 'sidebar', label: t('files.sidebar') }],
          onSelect: (id) => { setOpen(false); choice.set(id) },
          anchor: h('button', {
            type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setOpen(!open), 'data-peekide-files': at,
            style: { display: 'inline-flex', alignItems: 'center', gap: 12, height: 36, padding: '0 14px', border: 0, borderRadius: 'var(--dsw-radius-md)', background: 'var(--dsw-alias-bg-module-platform)', font: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap', ...line(14, 22, 'primary') },
          }, at === ID ? t('panel') : t('files.sidebar'), h(Down)),
        }))
    }

    const Icon = ({ size = 16 }) => h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false }, h('path', { d: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3.2 7 12.8' }))

    /** The open DSH page: empty, it only says where the frame goes. */
    function Page() {
      const ref = React.useRef(null)
      React.useLayoutEffect(() => {
        const el = ref.current
        const measure = () => {
          const layer = document.querySelector('[data-shell-overlay]')?.getBoundingClientRect() ?? { left: 0, top: 0 }
          const r = el.getBoundingClientRect()
          store.set({ left: r.left - layer.left, top: r.top - layer.top, width: r.width, height: r.height })
        }
        measure()
        const size = new ResizeObserver(measure)
        size.observe(el); window.addEventListener('resize', measure)
        return () => { size.disconnect(); window.removeEventListener('resize', measure); store.set(null) }
      }, [])
      return h('div', { ref, style: { width: '100%', height: '100%', minHeight: 0 } })
    }

    function Frame() {
      const at = React.useSyncExternalStore(store.watch, store.get)
      const last = React.useRef(null)
      if (at) last.current = at
      const shown = !!at && at.width > 0
      const ref = React.useRef(null)
      React.useEffect(() => { if (shown) ref.current?.contentWindow?.focus(); else if (document.activeElement === ref.current) ref.current.blur() }, [shown])
      if (!last.current) return null
      return h('iframe', {
        ref: (el) => { ref.current = el; if (el) el.peekideHost = link }, title: 'PeekIDE', src: SRC, allow: 'clipboard-read; clipboard-write; fullscreen', 'data-peekide-frame': shown ? 'shown' : 'hidden', 'aria-hidden': !shown, tabIndex: shown ? 0 : -1,
        // Hidden, it keeps its size: the editor and the consoles measure themselves.
        style: { position: 'absolute', border: 0, ...last.current, visibility: shown ? 'visible' : 'hidden', pointerEvents: shown ? 'auto' : 'none' },
      })
    }

    return {
      inject: ['slots', 'locale'], NS, PANEL_ID: ID, __test: { store, link, choice, fileOf, takeClicks, conversations, give },
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, {
          zh: { panel: 'PeekIDE', openIn: '在 PeekIDE 中打开', newChat: '新对话', noWorkspace: '这个项目不在 DSH 的任何工作区里', refused: 'DSH 没有收下', 'files.title': '对话里的代码文件', 'files.note': '点文件名时在哪里打开。Markdown、网页、图片、PDF 和 Office 文件总是在侧边栏打开。', 'files.sidebar': '侧边栏' },
          en: { panel: 'PeekIDE', openIn: 'Open in PeekIDE', newChat: 'New conversation', noWorkspace: 'This project is not in any DSH workspace', refused: 'DSH did not take it', 'files.title': 'Code files in conversations', 'files.note': 'Where a click on a file name opens it. Markdown, web pages, images, PDF and Office files always open in the sidebar.', 'files.sidebar': 'Sidebar' },
        }), 'peekide: dictionaries')
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: ID, locale: NS }, Page))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'peekide-frame', order: -100 }, Frame))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: ID, order: 39, locale: NS, label: () => t('panel') }, Icon))
        // Each part waits for what it needs of DSH; without it the rest works as before.
        const open = (scope) => (file) => { give(file); scope.layout.selectPanel(ID) }
        ctx.inject(['sidebarRight', 'sessions', 'layout'], (scope) => {
          scope.effect(() => takeClicks(scope.sidebarRight, (id) => scope.sessions.list.getSnapshot().byId[id]?.cwd, open(scope)), 'peekide: files in conversations')
          scope.slots.inject('settings.general.group.interaction.item', () => scope.slots.register({ name: 'settings.general.group.interaction.item', id: 'peekide-files', order: 11, locale: NS }, FilesRow))
        })
        ctx.inject(['contextMenus', 'sessions', 'layout'], (scope) => {
          scope.slots.inject('contextMenu.icon', () => scope.slots.register({ name: 'contextMenu.icon', key: 'peekide.open' }, () => h(Icon)))
          scope.effect(() => scope.contextMenus.register({
            id: 'peekide.file', target: 'file', order: 90,
            resolve: async ({ sessionId, path, line, hostId }, signal) => {
              if (hostId) return []
              const cwd = scope.sessions.list.getSnapshot().byId[sessionId]?.cwd
              const at = full(path) ? native(path) : cwd ? join(cwd, path.replace(/^(\.[\\/])+/, '')) : null
              const project = at && await projectOf(at, signal)
              return project ? [{ id: 'open', icon: { key: 'peekide.open' }, label: t('openIn'), run: () => open(scope)({ project, path: at, line }) }] : []
            },
          }), 'peekide: file menu')
        })
        ctx.inject(['sessions', 'workspaces', 'uiWorkspace', 'remote', 'remote.session'], (scope) => {
          scope.effect(() => { link.chats = conversations(scope, t); return () => { delete link.chats } }, 'peekide: conversations')
        })
      },
    }
  },
})
