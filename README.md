# PeekIDE for DSH

English | [简体中文](README.zh-CN.md)

> **Unofficial project**, independently developed and maintained by community members. Not affiliated with or endorsed by DeepSeek.

Review changes, commit, edit files, run and debug your projects inside the DSH web page. The projects are on the computer where DSH runs. Layout and handling are those of the [PeekIDE desktop app](https://github.com/baymax-teams/peekide), and the look follows DSH.

**Go through the changes, comment on a line, and send the comments to a DSH conversation.**

![The changed files, a comment on line 12, and the button that sends it to a conversation](https://raw.githubusercontent.com/baymax-teams/dsh-peekide/main/images/en/review.png)

**Commit only the files and chunks you want.**

![Two of three files ticked, next to the differences side by side](https://raw.githubusercontent.com/baymax-teams/dsh-peekide/main/images/en/commit-chunks.png)

**Set a breakpoint and look at the values.**

![Stopped at a breakpoint, with the call stack and the variables](https://raw.githubusercontent.com/baymax-teams/dsh-peekide/main/images/en/debug.png)

## Install

```sh
dsh plugin --profile web add @baymax-teams/dsh-peekide
```

Restart DSH afterwards. “PeekIDE” then appears in the sidebar. The same package fits every system below.

From a downloaded file instead:

```sh
dsh plugin --profile web add ./baymax-teams-dsh-peekide-<version>.tgz
```

| | Required |
|---|---|
| DSH | 0.3.0-rc.5 or later, below 0.5 |
| Windows | Windows 10 or 11, 64-bit; on ARM, Windows 11 |
| macOS | 11 or later, Intel or Apple silicon |
| Linux | 64-bit (x86 or ARM) with glibc 2.28 or later: from Ubuntu 20.04, Debian 10, RHEL 8. Alpine does not work |
| Git | 2.19 or later, on the computer that runs DSH |

What has really been tried, and what has not:

| | Tried | Not tried |
|---|---|---|
| DSH | 0.3.0-rc.5 and 0.4.0-rc.2, web version | DSH Desktop |
| Windows | Windows 11 on x64 | Windows 10, Windows on ARM |
| macOS | macOS 26 on Intel | Apple silicon |
| Linux | Debian 10, Rocky 8, Ubuntu 22.04 and 24.04 on x64 | ARM on a real machine; it was only tried in emulation |

## Use

1. Click “PeekIDE” in the sidebar and choose a project. The list holds all workspaces of DSH.
2. From then on it opens the project you had last. Go to another page of DSH and come back: tabs and unsaved text are still there.

To open another folder, add it as a workspace in DSH first.

[More details](docs/DETAIL.md): features, shortcuts, permissions, settings, common questions.

## Before you install

- **Only the owner of the DSH installation can use it.** Visitors and all others are refused.
- **The folder limit is not a sandbox.** PeekIDE reads and writes only inside the workspaces of DSH, with a few [documented exceptions](docs/DETAIL.md#who-can-use-it-and-what-it-can-touch). That prevents mistakes. The programs you run or debug have all rights of the system user that runs DSH, just like commands the agent runs.
- **Some things are downloaded when first used**: the debuggers for Python, Go and Rust, and the optional language servers.

## Remove

Run this and restart DSH:

```sh
dsh plugin --profile web remove @baymax-teams/dsh-peekide
```

Its data stays in `$DSH_HOME/peekide` (`~/.dsh/peekide` by default). Delete that folder yourself if you no longer want it.

## Where the parts come from

The plugin itself (`index.js`, `client.js`, `lib/`, `theme/`) is plain JavaScript and CSS and needs no build. The interface in `app/` and the backend programs in `bin/` are built from the public [PeekIDE repository](https://github.com/baymax-teams/peekide), tag `v0.7.4`, without changes:

```sh
git clone --branch v0.7.4 https://github.com/baymax-teams/peekide
cd peekide
npm ci
npx vite build --base ./                  # the interface: dist/ becomes app/
cargo build --release -p peekide-server   # the backend: goes to bin/<system>/
```

The folders in `bin/` are `linux-x64`, `linux-arm64`, `darwin-x64`, `darwin-arm64` and `win32-x64`. The source must have LF line ends: on Windows, clone with `git clone -c core.autocrlf=false …`, otherwise the files of the interface get other names.

The programs in the package are optimised for size (`opt-level = "s"`, fat LTO, one codegen unit). Those for Linux are built with cargo-zigbuild for glibc 2.28, those for macOS with `MACOSX_DEPLOYMENT_TARGET=11.0`, and the one for Windows with `-C target-feature=+crt-static`. `--remap-path-prefix` replaces the folders of the build computer with neutral names. Windows on ARM runs the x64 program.

## Licence

Apache-2.0, Copyright 2026 ItBayMax, see `LICENSE`. For the other projects it uses see `NOTICE` and `licenses/`.
