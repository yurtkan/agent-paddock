<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo-light.svg" alt="Agent Paddock" width="720">
</picture>

**My own interface for [Herdr](https://herdr.dev): every project, agent, task and usage limit in one window.**

[![test](https://github.com/yurtkan/agent-paddock/actions/workflows/test.yml/badge.svg)](https://github.com/yurtkan/agent-paddock/actions/workflows/test.yml)

[Türkçe](README.tr.md) · [Install](#install-and-uninstall) · [Architecture](docs/architecture.md) · [Changelog](CHANGELOG.md)

</div>

![Overview: two agents waiting for an answer, the agent flow, projects and usage](docs/screenshots/overview.png)

## Why this exists

I run several coding agents at once: one plans, others write, another reviews. Herdr gives each of them a terminal. What I was missing was the view above the terminals: who is working on what, who is stuck waiting for me, and how much of my limits is left.

Agent Paddock is the Herdr interface I built for exactly that, shaped entirely around my own workflow. It is a personal project, not a product. You are welcome to use it, copy it or take it apart, but its defaults and priorities follow how I work.

> Unofficial; not affiliated with Herdr, Anthropic, OpenAI or Google.

## How I work with it

1. **Plan.** I add a task and pick a writer and a reviewer, each with a tool and model: Claude Code, Codex or Antigravity. A task can have acceptance criteria and prerequisites.
2. **Start.** The writer opens in a Herdr terminal and receives the task, the criteria, the project instructions and the commands it needs to update the board.
3. **Answer.** When an agent needs a decision, it asks on the card. I pick an option or type a reply on Overview, Tasks, Terminal or Office.
4. **Review.** The writer moves the card to Review and a different agent checks the work.
5. **Approve.** When the review passes, the reviewer asks for my approval. I approve it or send it back.

Agents move their own cards with a small command, [`board.mjs`](agent-paddock/mods/agent-paddock/tools/board.mjs). I can also drag them.

## Screens

### Overview

Questions waiting for me come first. Below them, the flow shows which manager, writer and reviewer are on each task, and a table view shows the same agents as a list. Project cards show the branch, last commit, uncommitted files and task progress.

### Tasks

![Tasks: a board with Plan, In progress, Review, Waiting for you and Done](docs/screenshots/tasks.png)

A board for one project or all of them: **Plan, In progress, Review, Waiting for you, Done**. From a card I can start, resume or hand off an agent and tick off criteria. Board changes can be undone. The split view keeps the selected agent's terminal under the board.

### Terminal

![Terminal: agent tabs, a pending approval, usage and open agents](docs/screenshots/terminal.png)

Real Herdr terminals with tabs and splits, usage and open agents beside them. A pending question appears under the terminal it belongs to.

### Usage

![Usage: limits, weekly forecast, finished tasks and writers](docs/screenshots/usage.png)

Five-hour and weekly limits for Claude Code and Codex, the weekly limit for Antigravity, and an estimate of when each runs out. It also shows finished tasks for the last seven days and who writes what in each project. The display is adjustable: used or remaining; bar, ring or number; colors and warning levels.

### Office

![Office: a pixel art office with agents at desks, in review and waiting](docs/screenshots/office.png)

The same information as a pixel-art office. Working agents sit at their project's desks, reviewers use the review room, agents that need me wait at the counter and idle ones take a break. Clicking an agent opens its details, where I can reply.

### Themes and settings

| Theme | Settings |
| --- | --- |
| ![Theme window](docs/screenshots/theme.png) | ![Settings window](docs/screenshots/settings.png) |

Five dark themes, a custom accent color, a glass effect with adjustable transparency, and four backgrounds: scenery, desktop, your own image or a solid color.

### Also included

- **Search and go** (`Cmd+K` on macOS, `Ctrl+Shift+K` on Windows and Linux): jump to a project, agent, task or screen.
- **Notification cards**: when an agent needs an answer, reply without leaving the current screen.
- **New project**: add a folder, create one or clone from GitHub.
- **Project settings**: default writer and reviewer, agent language and extra instructions.

## Requirements

- [Herdr](https://herdr.dev/download/) 0.1.21 or later, opened at least once
- [Node.js](https://nodejs.org/en/download) 20 or later, on `PATH`
- Git, for project status and for creating or cloning projects
- Optional: Claude Code, Codex CLI, Antigravity CLI (`agy`)

Developed and tried on macOS. **Windows and Linux have not been tried**: installers and code paths exist for them, but nobody has run the app there.

## Install and uninstall

Download or clone this repository, open a terminal in its folder and run:

| | macOS and Linux | Windows (PowerShell) |
| --- | --- | --- |
| Install | `sh ./install.sh` | `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1` |
| Uninstall | `sh ./uninstall.sh` | `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` |

- `--dry-run` prints what would happen and writes nothing.
- `--claude-usage` (install only) also shows the Claude Code quota.
- To update, get the new version and run the install command again.

If the layout does not appear, press `Cmd+Shift+L` (macOS) or `Ctrl+Shift+L` (Windows, Linux) in Herdr and pick Agent Paddock.

## Herdr gallery

[Agent Paddock](agent-paddock/RECIPE.md) is a complete layout. Its example folder follows the [Herdr layout examples](https://github.com/herdrdev/herdr-layout-examples) structure:

```text
agent-paddock/
├── RECIPE.md
├── preview.png
├── layouts/agent-paddock.json
└── mods/agent-paddock/
```

The recipe describes the interface, how to rebuild it and its assumptions. Use the installer above to merge shortcuts and optionally configure Claude usage. For manual installation, copy this example's `layouts/` and `mods/` into your Herdr settings folder and merge `mods/agent-paddock/keys.json` into your `keys.json`.

The public repository uses the GitHub topic `herdr-layout` for discovery in the [Herdr gallery](https://herdr.dev/gallery/). Gallery updates are controlled by Herdr; adding the topic does not guarantee an immediate listing.

## What gets changed

Herdr's settings folder is `$HERDR_APP_HOME`, otherwise `$XDG_CONFIG_HOME/herdr-app`, otherwise `~/.config/herdr-app`.

By the installer, in that folder:

- adds `layouts/agent-paddock.json` and `mods/agent-paddock/`
- adds its shortcuts to `keys.json` without replacing yours
- switches the active layout when Herdr is reachable
- keeps its record in `.agent-paddock-install.json`
- backs up into `.agent-paddock-backups/` the files of yours, or files you changed, that it is about to replace (its own unchanged files are not backed up)

With `--claude-usage` it also sets `statusLine` in `~/.claude/settings.json`. An existing status line of your own is kept and the quota is then not set up. The previous settings file is backed up in the same backup folder.

While you use it:

- `<project>/.herdr/board.json` (the board) and `<project>/.herdr/settings.json` (project settings). Decide whether to commit or ignore `.herdr/`.
- `~/.agent-paddock/`: the last Claude quota reading and undo records.
- The installed layout file (theme changes) and `backgrounds/` (a picture you choose).
- Herdr's shared state: projects, preferences and the usage history.

Uninstall restores what it can and leaves files you changed. It does not delete project boards or `~/.agent-paddock/`.

## Usage data: where it comes from and where it goes

| Tool | Read from |
| --- | --- |
| Claude Code | `~/.agent-paddock/claude-quota.json`, written by the status line script from the data Claude Code passes to it (only the rate-limit fields are kept) |
| Codex | session logs under `$CODEX_HOME/sessions` or `~/.codex/sessions`; the newest `rate_limits` record is used |
| Antigravity | the output of `agy usage --json` |

The percentages and history are stored in Herdr's shared state on your computer and drawn on screen. Agent Paddock's own code contains no network requests and sends this data nowhere. `agy`, Git, Herdr and your agents are separate programs with their own network behaviour.

## Language

The interface is English by default; Turkish is under Paddock settings → General. The language of the text sent to agents is a separate, per-project setting (English by default).

## Development and tests

```sh
npm test
sh ./install.sh --dry-run
```

No dependencies. The app and installer need Node.js 20 or later; **the tests need Node.js 22.15 or later** (`module.registerHooks`). `scripts/trial.sh` runs the package in an isolated Herdr home (`.trial/`); the scripts are for macOS. See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/architecture.md](docs/architecture.md).

## Project layout

| Path | Contents |
| --- | --- |
| `agent-paddock/layouts/` | The Herdr layout |
| `agent-paddock/mods/agent-paddock/` | The mod: screens, shared parts, pure logic and Node tools |
| `installer/` | The installer behind `install.*` and `uninstall.*` |
| `tests/` | Tests |
| `docs/` | Architecture, design prototypes, screenshots and the logo |

The logo is generated by `node scripts/logo.mjs`.

## Limitations

- Windows and Linux are untried.
- The board and projects cover this computer; remote machines appear on the Terminal screen.
- Usage figures depend on file and command formats that Claude Code, Codex and Antigravity may change.

## License

[MIT](LICENSE). You can use, modify, fork, share and sell the project, including for commercial purposes. Keep the copyright and license notice in copies or substantial portions of the software.

Third-party material keeps its own license and is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
