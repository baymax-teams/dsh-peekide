/**
 * Every backend command the page may use, one by one. A command that is not here is refused, also when a newer
 * backend adds it to a module that is already listed; test/commands.test.mjs then asks for a decision.
 */
const LISTED = {
  app: 'cancelTask clearConsole console info interactions patchSettings recent removeRecent respond settings',
  branch: 'checkout compare create delete deleteRemote rename restore rollbackCheckout setUpstream validateName',
  changes: 'addToVcs createList deleteFiles deleteList editList get hunks ignore ignoreTargets move moveHunks refresh rollback setActiveList',
  commit: 'amendChanges amendTargets check fixCrlf messages prepare run saveMessage setIdentity',
  conflict: 'accept list load resolve restore titles',
  content: 'copy load save',
  debug: 'attach children detach dropTable evaluate frames hotSwap jvms moveBreakpoints pause points popFrame removeBreakpoints resume runTo sessions setBreakpoint setException setMuted setValue setWatches step table text threads variables',
  diff: 'compare compare3 files load resolveChunk',
  files: 'copy create list locate move trash',
  history: 'blame close get open selection tree',
  lang: 'allow close complete definition hover install open references resolve restart setEnabled status uninstall',
  local: 'list',
  log: 'adjacent close collapseAll completePath containingBranches details expandAll files graphClick graphHover locate open refresh rows setCherryPickHighlight setFilter setOptions users',
  maven: 'dependencies files options projects setFiles setOptions',
  merge: 'abort start',
  patch: 'apply check create parse preview readFile rollback save',
  pick: 'abort continue skip start',
  ports: 'list',
  project: 'clone close init open rescan setRoots setTabs tabs trustConfig trustDirectory',
  rebase: 'abort continue plan runInteractive skip start',
  remote: 'add check edit remove',
  repo: 'info list refresh resolve setFavorite',
  revert: 'start',
  review: 'changes comment get prompt removeComment removeRound start',
  rewrite: 'applyChanges check drop getFromRevision reset restoreSaved reword savedChanges splitChanges squash undo undoCommit',
  run: 'clear delete discover forFile gutter import list modules read remove resize save start stop tests threadDump trust write',
  sdk: 'add list project remove scan setDefault setProject',
  search: 'complete definition files outline replace symbols text',
  shelf: 'cleanRecycled create delete exportPatch findPatches import list location markApplied rename restore setLocation unshelve',
  stage: 'add addIntent commit revert status unstage writeIndex',
  stash: 'apply branch clear drop files list push',
  submodule: 'update',
  sync: 'checkIncoming fetch pull push pushFiles pushPreview rebaseCheck update updateBranch',
  tag: 'create delete push',
  worktree: 'add prune remove',
}
export const ALLOWED = new Set(Object.entries(LISTED).flatMap(([m, names]) => names.split(' ').map((n) => `${m}.${n}`)))

/** Known and left out on purpose. */
export const LEFT_OUT = {
  'app.openInEditor app.revealInFileManager app.openTerminal app.installCommandLineTools': 'would open windows on the server',
  'app.testGit': 'runs any program that is named',
  'terminal.close terminal.closeAll terminal.list terminal.open terminal.read terminal.resize terminal.shells terminal.write': 'no terminal in the web version',
  'http.curl http.requests http.send': 'no HTTP client in the web version',
  'mcp.enable mcp.resetToken mcp.status': 'no MCP service in the web version',
  'files.isDirectory project.enclosing': 'only for files that the system hands to the desktop program',
  'ports.kill': 'could end programs that are not ours',
  'sdk.importIdea ide.import ide.projects ide.setup': 'reads the settings of desktop programs',
  'ext.list run.choices run.choose run.control sdk.approve': 'Flutter, and whatever else PeekIDE describes in manifests: not offered until the owner of this plugin has decided about it. ext.list gets an empty answer, see NONE',
}

/** Left out, but asked for again and again by the page: the answer says that there is nothing, instead of an error each time. */
export const NONE = { 'ext.list': { extensions: [], projects: [] } }
/** The kinds of run configurations that PeekIDE knows without a manifest. Others are not suggested. */
export const RUNS = new Set('java jar maven gradle npm node python go cargo shell compound'.split(' '))

/** Arguments that name a file or folder of the host by its full path. They must lie inside a DSH workspace. */
export const HOST_PATHS = {
  'project.open': ['path'], 'project.init': ['path'], 'project.clone': ['parentDir'],
  'worktree.add': ['path'], 'worktree.remove': ['path'],
  'patch.readFile': ['path'], 'patch.save': ['path'], 'changes.ignore': ['target'],
  'shelf.findPatches': ['paths'], 'shelf.import': ['paths'], 'shelf.setLocation': ['dir'],
}

/** Settings that name a program to run. The page does not show them; Git is found by itself. */
export const PROGRAMS = { git: ['executable'], appearance: ['externalEditor'] }

/** Full paths that may lie outside, each for a reason. */
export const OUTSIDE = {
  'sdk.add': 'JDKs, Node.js and Python are installed outside the workspaces; the folder is only registered',
  'maven.setFiles': 'the settings and the repository of Maven lie in the home folder; only Maven reads them, and a run configuration can name them as well',
  'app.removeRecent': 'takes an entry off a list',
  'search.outline': 'the path only tells the language; the text comes with the call',
}
