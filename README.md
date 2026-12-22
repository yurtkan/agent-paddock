# Agent Paddock

A project board for [Herdr](https://herdr.dev): follow your coding agents, tasks and usage limits next to their terminals.

> Unofficial; not affiliated with Herdr, Anthropic, OpenAI or Google.

[Türkçe](README.tr.md)

## What it does

Agent Paddock is one Herdr layout and one mod. A project is a folder.

- **Overview**: open questions, running agents and recent work.
- **Tasks**: a board per project (Plan, In progress, Review, Waiting for you, Done). Each task can have a writer agent and a reviewer agent; agents ask you questions on the card and you answer there.
- **Usage**: Claude Code, Codex and Antigravity limits, with a history and a weekly estimate.
- **Terminal**: the project's tabs and splits, with the open agents beside them.
- **Office**: a pixel-art view of who is working, waiting or done.

## Screenshots

| Overview | Tasks |
| --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Tasks](docs/screenshots/tasks.png) |
| ![Usage](docs/screenshots/usage.png) | ![Office](docs/screenshots/office.png) |

![Settings](docs/screenshots/settings.png)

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

## What gets changed

Herdr's settings folder is `$HERDR_APP_HOME`, otherwise `$XDG_CONFIG_HOME/herdr-app`, otherwise `~/.config/herdr-app`.

By the installer, in that folder:

- adds `layouts/agent-paddock.json` and `mods/agent-paddock/`
- adds its shortcuts to `keys.json` without replacing yours
- switches the active layout when Herdr is reachable
- keeps its record in `.agent-paddock-kurulum.json`
- backs up into `.agent-paddock-yedekler/` the files of yours, or files you changed, that it is about to replace (its own unchanged files are not backed up)

With `--claude-usage` it also sets `statusLine` in `~/.claude/settings.json`. An existing status line of your own is kept and the quota is then not set up. The previous settings file is backed up in the same backup folder.

While you use it:

- `<project>/.herdr/pano.json` (the board) and `<project>/.herdr/ayarlar.json` (project settings). Decide whether to commit or ignore `.herdr/`.
- `~/.agent-paddock/`: the last Claude quota reading and undo records.
- The installed layout file (theme changes) and `backgrounds/` (a picture you choose).
- Herdr's shared state: projects, preferences and the usage history.

Uninstall restores what it can and leaves files you changed. It does not delete project boards or `~/.agent-paddock/`.

## Usage data: where it comes from and where it goes

| Tool | Read from |
| --- | --- |
| Claude Code | `~/.agent-paddock/claude-kota.json`, written by the status line script from the data Claude Code passes to it (only the rate-limit fields are kept) |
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

No dependencies. The app and installer need Node.js 20 or later; **the tests need Node.js 22.15 or later** (`module.registerHooks`). `scripts/deneme.sh` runs the package in an isolated Herdr home (`.deneme/`); the scripts are for macOS. See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/architecture.md](docs/architecture.md).

## Limitations

- Windows and Linux are untried.
- The board and projects cover this computer; remote machines appear on the Terminal screen.
- Usage figures depend on file and command formats that Claude Code, Codex and Antigravity may change.
- Source code identifiers and file names are in Turkish.

## License

No license has been chosen yet, so no permission to reuse the code is granted. Third-party material is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
