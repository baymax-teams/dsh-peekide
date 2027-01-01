/**
 * The workspaces open in DSH, each with its folder.
 *
 * Up to 0.3 DSH keeps the folder on the workspace itself. Since 0.4 a workspace
 * owns an environment that lists its folders: conversations start in the first
 * one (`path`), and people may add more (`folders`, the first one included).
 *
 * Shared code (dsh-plugins/shared/dsh-workspaces.js): change it there, then run
 * scripts/同步公共代码.py. Every plugin carries its own copy.
 */
function foldersOf(registry, workspace) {
  if (typeof workspace.path === 'string') return [workspace.path]
  try {
    const { resources } = registry.environments.get(workspace.defaultEnvironmentId)
    return resources.filter((item) => item.kind === 'dir' && typeof item.path === 'string').map((item) => item.path)
  } catch {
    return []
  }
}

/**
 * @param registry DSH's `workspaceRegistry` service, or nothing
 * @returns {{ id: string, title: string, path: string | null, folders: string[], sessions: number }[]}
 */
export function openWorkspaces(registry) {
  return (registry?.list?.() ?? []).filter((item) => (item?.id ?? '') !== '').map((item) => {
    const folders = foldersOf(registry, item)
    return {
      id: String(item.id),
      title: typeof item.title === 'string' ? item.title : '',
      path: folders[0] ?? null,
      folders,
      sessions: Array.isArray(item.sessionIds) ? item.sessionIds.length : 0,
    }
  })
}
