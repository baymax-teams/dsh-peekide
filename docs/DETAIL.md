# PeekIDE in detail

## What it can do

| Feature | What is in it |
|---|---|
| Git | Look at changes, commit single chunks, branches, log, compare, merge conflicts, rebase, shelf, push and pull, file history |
| Editor | File tree, editing, find and replace, structure, go to definition, completion |
| Code intelligence | Optional language servers for Java, JavaScript / TypeScript, Python, Go and Rust, all off by default |
| Run | Run configurations, console, test results |
| Debug | Node.js, Python, Java, Go, Rust. Selected code can be evaluated; data frames, arrays and lists of records in Python and JavaScript can be viewed as tables |
| Project tabs | Optional: several projects open at once, one click to change |
| AI Review | Go through what the AI changed in this round, comment on lines, and send the comments to a DSH conversation |

**Project tabs** are not shown by default. In Settings → Appearance & Behavior → System → “When another project is opened:”, choose “This window, with project tabs”. Tabs appear in the top row once a second project is open.

- Each project keeps its own panels, open files, cursor and log, and changing over is immediate. Programs go on running, and nothing is asked.
- A small dot on a tab means that programs of that project are still running; an orange one means that a program has stopped at a breakpoint and waits for you.
- While one project is still committing, you can go to another and commit there. A notification names the project when a commit finishes while you are away; later steps such as the push window wait until you come back.
- Close a project you no longer need with the cross on its tab, or select the tab and press Delete. More open projects take more memory.

**Evaluating and tables**: when the debugger has stopped, select code and press Alt+F8, or right-click and choose “Evaluate Expression…”. A small window shows the code first and runs it only when you press Enter. Click “Table” next to a variable, or right-click it and choose “View as Table…”; rows are read as you scroll. The expression runs only once, and scrolling reads from that same result. You can change the expression at the top, for example `df[df.qty > 5]`.

There is no terminal: use “New terminal” in the right sidebar of DSH. There are no HTTP requests, no MCP server and no Flutter support either; only the desktop app has these.

## Together with DSH conversations

**Opening files from a conversation**: click the name of a code file in a conversation and it opens in PeekIDE, at the line if one was given. If the file belongs to another project, PeekIDE goes there first, and asks when something is unsaved. Click the conversation on the left to come back.

- Markdown, web pages, images, PDF, Office and CSV files still open in the DSH sidebar. So do files outside the workspaces and binary files.
- To open a file the other way, right-click its name: “Open in PeekIDE” and “Open in sidebar” are both there.
- If you do not want this at all: DSH settings → General → Code files in conversations, choose “Sidebar”. This applies only to the browser you are using.

**Sending comments to a conversation**: right-click a line in the editor or in a diff and choose “Comment for the AI…”. When you are done, click “Send to a Conversation” in “AI Review” and choose a conversation, or start a new one.

- All comments not yet handled are sent at once, with the full path of the file, the line number and the line itself. The AI starts on them right away; when it is busy they wait in line.
- The list shows the conversations of this project, with the one now open at the top.
- Comments stay unhandled after sending, so clicking “Send to a Conversation” again sends them again. When they need not be sent again, click “Mark as Handled” in the notification.

## Code intelligence (language servers)

Jumping and completion work without them, based on the source code in the project. With them the results are more exact, generics and libraries included; you also see types and documentation when hovering, and can go to the source of the standard library and of dependencies (to read, not to change).

To turn them on: Settings → Editor → Code Intelligence, tick a language. If its server is not installed, you are asked first.

| Language | Memory | Notes |
|---|---|---|
| TypeScript | 65–260 MB | Uses TypeScript 7 of the project if there is one |
| Python | 34–123 MB | |
| Go | 190–420 MB | |
| Java | usually about 300 MB, about 1 GB for the first import | Needs JDK 21; the first time takes half a minute to a minute and a half |
| Rust | 0.7–2.1 GB | Installed into the Rust toolchain of the computer that runs DSH, so not only PeekIDE sees it |

- One server per project and language, started when a matching file is opened.
- It stops after 15 minutes without use, also when the page is closed. When you go to another project it stops at once; with project tabs, only when the tab is closed.
- It runs programs and build scripts that come with the project, so you are asked the first time for each project, and only trusted projects may do it.
- Until it is ready, jumps are guessed from the source of the project and may be wrong. The status bar shows the progress.

## What differs from the desktop app

- **Look**: colours, light or dark, fonts, corners, buttons and fields follow DSH by default, and change together with it at once. For PeekIDE's own colours choose “Dark” or “Light” in Settings → Appearance & Behavior → Appearance → Theme. The colours of code, file states and branch lines stay the same.
- **Shortcuts**: browsers keep a few combinations for themselves, so these are different. All others are the same, and you can change them in the settings.

  On Windows and Linux:

  | Action | Desktop app | In DSH |
  |---|---|---|
  | Go to File | Ctrl+Shift+N | Ctrl+P |
  | Go to Class or Method | Ctrl+N | Ctrl+Alt+Shift+N |
  | Update Project | Ctrl+T | Ctrl+Alt+T |
  | Close Tab | Ctrl+F4 | Alt+Shift+W |

  On a Mac:

  | Action | Desktop app | In DSH |
  |---|---|---|
  | Update Project | Cmd+T | Cmd+Option+T |
  | Close Tab | Cmd+W | Ctrl+W |
  | New file in the project tree | Cmd+N | Ctrl+N |

  Keys in trees and lists (open, rename, delete, add and so on) are changed once, in Settings → Appearance & Behavior → Keymap, and then hold everywhere.

- **Paste**: when the address is not https, browsers do not let a page read the clipboard. Use Ctrl+V (Cmd+V on a Mac, here and below). “Compare with Clipboard” and “Apply Patch from Clipboard…” open a small window; press Ctrl+V once in it to go on. Copying is not affected.
- **`localhost` addresses**: programs run on the computer where DSH is. If you opened the page from another computer, a click on a `localhost` link in the console goes to the address of that computer instead. It does not open when the program listens only on its own machine; let it listen on `0.0.0.0`.
- **Worktrees**: a new one is not opened by itself; click “Open” in the notification.

## Who can use it, and what it can touch

- Only the owner of this DSH can use it. Visitors and all others are refused.
- It reads and writes only inside the workspaces of DSH. Where a link in a project points outside, nothing can be read, written, created, copied or moved through it.
- Exception: the main repository of a Git worktree may be outside the workspaces.
- Exception: sources of the standard library and of dependencies that a language server points to can be read, and only those files.
- Exception: registering where a JDK, Node.js or Python is installed, changing the global Git settings (name, e-mail, line endings), and the address a repository is cloned from.
- Whoever can run programs has all rights of the system user that runs DSH, just as when the assistant runs commands. The folder limit prevents mistakes; it is not a sandbox.
- Keys and tokens of DSH are not passed to PeekIDE or to the programs it runs: environment variables with KEY, TOKEN, SECRET or PASSWORD in their name, and all that start with `DSH_`, are taken out.
- When a repository from somebody else has settings that would run commands, or that change where passwords are sent, they are listed and you are asked before it is opened. If you do not agree, those commands do not run. A Python or a language server that lies inside the project also runs only after you agree.

## When programs stop

| What happens | Programs being run or debugged |
|---|---|
| You close the page or go to another one | Go on running, and are there when you open it again. Unsaved text is saved first |
| The plugin is disabled, or DSH is stopped or restarted | Stop as well, and have to be started again by hand |
| The PeekIDE backend ends unexpectedly | The page connects again by itself; unsaved text is saved first; programs have to be started again by hand |

## Settings

It works without any. If you need them, add this to `cordis.patch.yml` of the profile:

```yaml
- id: dsh-peekide
  config:
    path:
      - /home/me/tools/bin
    env:
      PIP_INDEX_URL: https://mirrors.example/pypi/simple
      GOPROXY: https://goproxy.example,direct
      npm_config_registry: https://npm.example
      RUSTUP_DIST_SERVER: https://mirrors.example/rust-static
      HTTPS_PROXY: http://127.0.0.1:7890
```

- `path`: folders to look for programs in first (`python3`, `go`, `cargo` and so on). When DSH runs as a system service, it often does not see the tools you installed yourself. On Windows write `- C:\tools\bin`, without quotes. After a change, click “Scan Again” in Settings → Build and Run → SDK; otherwise a Python, JDK or other tool that was already found stays the one in use.
- `env`: more environment variables for PeekIDE and the programs it runs, for example package mirrors or a proxy.
- `dataDir`: where PeekIDE keeps its own data, `$DSH_HOME/peekide` by default. It holds the local history of files and the run configurations, and no passwords. On Windows keep it inside your own user folder; in a place like `D:\`, other accounts of the same computer may be able to read it.

## Common questions

- **The page says “PeekIDE could not start”**: the line below gives the reason. On Windows it is mostly a virus scanner that has stopped `peekide-server.exe`; allow it to run and click “Try again”. The file is in `$DSH_HOME/peekide/program`, copied there from the plugin so that DSH can update the plugin at any time.
- **The page says “PeekIDE has no program for this computer”**: this package has none that fits it. The README lists the supported systems.
- **The first debugging session keeps downloading**: the debuggers for Python, Go and Rust are downloaded first, from PyPI, the Go proxy and GitHub. If these cannot be reached, set mirrors or a proxy as shown above. Java and Node.js need no download.
- **Installing a language server is slow or fails**: TypeScript comes from npm, Python from PyPI, Go from the Go proxy, Rust from rustup; for all of them a mirror can be set as shown above. Java comes from the Eclipse website; if that cannot be reached, set `HTTPS_PROXY`.
- **“Outside the workspaces”**: add that folder as a workspace in DSH first.
- **Python debugging says `No module named pip`**: the Python in use belongs to the system and has no pip. Add the folder of a Python with pip to `path`, restart DSH and click “Scan Again” in Settings → Build and Run → SDK; or simply choose another Python there.
- **“Changes Made Elsewhere May Show Up Late”** (only on Linux): the system has run out of file watches, so files are checked once a minute; nothing else is affected. The command in the notification has to be run on the computer where DSH is, and needs the administrator password.
- **A JDK, Python or other tool is not found**: Settings → Build and Run → SDK → Add, and enter the folder it is installed in.
