# PeekIDE for DSH

[English](README.md) | 简体中文

> **非官方项目**，由社区成员独立开发和维护，与 DeepSeek 无关，也没有得到其背书。

在 DSH 网页里直接看改动、提交代码、改文件、运行和调试项目，项目在运行 DSH 的那台电脑上。布局和操作与 [PeekIDE 桌面版](https://github.com/baymax-teams/peekide)相同，外观跟随 DSH。

**逐个看改动，在代码行上写意见，一键发到 DSH 对话。**

![改过的文件、第 12 行的意见，和把意见发到对话的按钮](https://raw.githubusercontent.com/baymax-teams/dsh-peekide/main/images/zh/review.png)

**只提交想要的文件和代码块。**

![三个文件勾选了两个，旁边是并排的差异](https://raw.githubusercontent.com/baymax-teams/dsh-peekide/main/images/zh/commit-chunks.png)

**下断点，看真实的值。**

![停在断点上，下面是调用栈和变量](https://raw.githubusercontent.com/baymax-teams/dsh-peekide/main/images/zh/debug.png)

## 安装

```sh
dsh plugin --profile web add @baymax-teams/dsh-peekide
```

装好后重启 DSH，左侧会多出“PeekIDE”。同一个安装包适合下面所有系统。

也可以装下载好的文件：

```sh
dsh plugin --profile web add ./baymax-teams-dsh-peekide-<版本>.tgz
```

| 需要 | 要求 |
|---|---|
| DSH | 0.3.0-rc.5 或更高，低于 0.5 |
| Windows | Windows 10、11，64 位；ARM 版要 Windows 11 |
| macOS | 11 或更高，Intel 或 Apple 芯片 |
| Linux | 64 位（x86 或 ARM），glibc 2.28 或更高：Ubuntu 20.04、Debian 10、RHEL 8 起。Alpine 不行 |
| Git | 2.19 或更高，装在运行 DSH 的电脑上 |

哪些真的试过，哪些没有：

| | 试过 | 没试过 |
|---|---|---|
| DSH | 0.3.0-rc.5 和 0.4.0-rc.2 网页版 | DSH 桌面版 |
| Windows | Windows 11，x64 | Windows 10、ARM 版 Windows |
| macOS | macOS 26，Intel | Apple 芯片 |
| Linux | x64 的 Debian 10、Rocky 8、Ubuntu 22.04 和 24.04 | ARM 真机，只在模拟环境里试过 |

## 使用

1. 点左侧“PeekIDE”，选一个项目。列表里是 DSH 的全部工作区。
2. 之后每次打开都会回到上次的项目。切到 DSH 的其他页面再回来，标签和没保存的内容都在。

要打开别的目录，先在 DSH 里把它加为工作区。

[详细说明](docs/DETAIL.zh-CN.md)：功能、快捷键、权限、设置、常见问题。

## 安装前请先看

- **只有这个 DSH 的所有者能用。** 访客和其他身份一律被拒绝。
- **目录限制不是安全隔离。** PeekIDE 只读写 DSH 工作区里的目录，少数[例外](docs/DETAIL.zh-CN.md#谁能用能动到什么)写在说明里。它防的是误操作。你运行和调试的程序，有运行 DSH 的那个系统用户的全部权限，和让 AI 执行命令一样。
- **有些东西第一次用时才下载**：Python、Go、Rust 的调试器，以及可选的语言服务器。

## 卸载

运行下面这条，再重启 DSH：

```sh
dsh plugin --profile web remove @baymax-teams/dsh-peekide
```

数据会留在 `$DSH_HOME/peekide`（默认是 `~/.dsh/peekide`），不要的话自己删掉这个文件夹。

## 各部分从哪里来

插件本身（`index.js`、`client.js`、`lib/`、`theme/`）是普通的 JavaScript 和 CSS，不用编译。`app/` 里的界面和 `bin/` 里的后端程序，由公开的 [PeekIDE 仓库](https://github.com/baymax-teams/peekide)标签 `v0.7.4` 编译而来，没有改动：

```sh
git clone --branch v0.7.4 https://github.com/baymax-teams/peekide
cd peekide
npm ci
npx vite build --base ./                  # 界面：dist/ 就是 app/
cargo build --release -p peekide-server   # 后端：放到 bin/<系统>/
```

`bin/` 里的文件夹是 `linux-x64`、`linux-arm64`、`darwin-x64`、`darwin-arm64` 和 `win32-x64`。源码要用 LF 换行：在 Windows 上用 `git clone -c core.autocrlf=false …` 克隆，否则编出来的界面文件名会不同。

包里的程序按体积优化（`opt-level = "s"`、fat LTO、一个编译单元）。Linux 的用 cargo-zigbuild 针对 glibc 2.28 编译，macOS 的设了 `MACOSX_DEPLOYMENT_TARGET=11.0`，Windows 的加了 `-C target-feature=+crt-static`。`--remap-path-prefix` 用来把编译电脑上的目录换成中性名字。ARM 版 Windows 用的也是 x64 那份。

## 许可

Apache-2.0，Copyright 2026 ItBayMax，见 `LICENSE`。用到的其他项目见 `NOTICE` 和 `licenses/`。
