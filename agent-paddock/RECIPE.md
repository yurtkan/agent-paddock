# Agent Paddock

A project board, agent flow, usage limits, real terminals and a pixel office in one Herdr window. Built for working with several coding agents across local projects.

![Agent Paddock](preview.png)

This is the brief for rebuilding the layout from an empty folder. The files alongside it are one implementation. Unofficial; not affiliated with Herdr, Anthropic, OpenAI or Google.

## What you see

Use a full-window row without the native title bar. Put a 200px navigation sidebar on the left, a 72px header over the main area and a stack of five screens beneath it. Keep a 12px outer rhythm, rounded panels, Geist text and a dark graphite palette with a mint accent. The default background is a blurred landscape; offer five dark themes, a custom accent, adjustable glass transparency and scenery, desktop, image or solid backgrounds.

- **Overview:** unanswered agent questions first, then a live manager/writer/reviewer flow, an agent table and project cards with branch, last commit, uncommitted files and task progress.
- **Tasks:** project selection and a board with Plan, In progress, Review, Waiting for you and Done columns. Cards have a writer, reviewer, tool, model, acceptance criteria and prerequisites. Offer drag-and-drop, undo, start, resume, handoff and a split view with the selected agent's terminal.
- **Terminal:** real Herdr terminals with tabs and splits, an adjacent usage/agent panel and the pending question beneath its terminal.
- **Usage:** Claude Code and Codex five-hour/weekly limits, Antigravity weekly limits, a forecast and seven-day completion history. Let people choose used or remaining values, bars/rings/numbers, colors and warning thresholds.
- **Office:** draw the same live agents as pixel characters. Working agents sit at project desks, reviewers use a review room, blocked agents wait at a counter and idle ones take a break. Clicking a character opens details and a reply action.

## How it behaves

1. Create a task and select separate writer/reviewer tools and models. Send the writer the task, acceptance criteria, prerequisites, project instructions and board-update commands when starting its terminal.
2. Agents update their cards through a Node command. A question on a card must also be answerable from Overview, Terminal, Office or a notification, and the reply must reach the linked terminal.
3. Move completed writing to Review. When review passes, ask the person for approval before marking the task Done; support sending it back.
4. Keep selection and agent identity stable across screens. Search and go jumps to projects, agents, tasks and screens. Use Cmd+K on macOS and Ctrl+Shift+K elsewhere.
5. Default the interface to English, with Turkish available in settings. Keep the language sent to agents a separate per-project setting.

## Built from

- `layouts/agent-paddock.json`: a root row, sidebar, header and screen stack; terminal blocks use Herdr's native panes. Set `theme`, `colors`, font and background here.
- `mods/agent-paddock/main.js`: dispatches the layout's `props.component` to screens. Keep all parts in one mod because mods cannot import each other's code.
- `screens/`: screen components and dialogs. `shared/`: common UI, project/agent data, commands, notifications and theme state. `core/`: pure board, selection, quota, language, theme and task-state logic. `tools/`: Node commands for boards, Git, usage, projects and theme persistence.
- Use Herdr's agent, space and pane state for the live interface. Run local Node tools through the app's command facilities for filesystem and CLI work. Use native transitions for motion.
- Store a project's board in `<project>/.herdr/board.json` and project defaults in `<project>/.herdr/settings.json`. Store undo records and the last Claude quota in `~/.agent-paddock/`; keep usage history in Herdr's local shared state.
- Read Claude quota from the optional status line script, Codex quota from local session `rate_limits` records and Antigravity quota from `agy usage --json`. Retain quota fields rather than prompts or session contents.
- The font includes its SIL Open Font License in `fonts/OFL.txt`. Original project code and artwork use MIT; the mod includes `LICENSE`. See [third-party credits](../THIRD_PARTY.md).

## Install and assumptions

Requires Herdr 0.1.21 or later, opened once, Node.js 20+ on PATH and Git. Agent CLIs are optional; install Claude Code, Codex or Antigravity (`agy`) to launch those tools. Developed and tried on macOS; Windows and Linux paths exist but the app has not been tried there.

From the repository root, run `sh ./install.sh` on macOS/Linux or `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1` on Windows. Use `--dry-run` to inspect changes; `--claude-usage` optionally installs the Claude quota status line. The installer merges shortcuts, tracks managed files and backs up files it will replace. The matching uninstall command restores what it can and preserves changed files.

For manual installation, copy this folder's `layouts/` and `mods/` into the Herdr settings folder (`$HERDR_APP_HOME`, otherwise `$XDG_CONFIG_HOME/herdr-app`, otherwise `~/.config/herdr-app`). Merge `mods/agent-paddock/keys.json` into your existing `keys.json`. Select Agent Paddock with Cmd+Shift+L (macOS) or Ctrl+Shift+L (Windows/Linux). Manual copies are not tracked by the installer; use the installer if you want managed updates, backups and uninstall.

## Watch out

- Asset paths are relative to the Herdr home, such as `mods/agent-paddock/scenery.jpg`. Changing the mod name requires updating those paths and the layout's mod references.
- The board and project views describe this computer; remote machines appear on Terminal.
- CLI quota formats can change. Handle unavailable or stale measurements without presenting them as current values.
- Never overwrite an existing Claude status line. Quota integration is optional and must keep the person's settings when already configured.
- Boards and project defaults are local files; users decide whether to commit `.herdr/`. Do not ship personal projects, tokens or session logs in the example.
- Theme changes write the installed layout and a chosen background is copied into Herdr's background folder. Preserve backups and undo information.

## Done when

- All five screens show consistent real project/agent state and switching layouts away and back works.
- A writer can start a task, ask a question, receive a reply, hand off to review and request approval; board changes survive restart and undo works.
- Terminal tabs/splits remain native Herdr terminals, and selecting an agent opens the correct terminal.
- Missing optional CLIs or quota data leave the other screens usable.
- English/Turkish switching and theme changes work without restarting.
- From the repository root, `npm test` passes on Node 22.15+, and the installer dry run succeeds with an initialized Herdr home. Use `scripts/trial.sh` on macOS to check the interface in an isolated home.
