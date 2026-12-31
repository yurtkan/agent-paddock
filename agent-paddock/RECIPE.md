# Agent Paddock

A project board, agent flow, usage limits, real terminals and a pixel office in one Herdr window. Built for working with several coding agents across local projects.

![Agent Paddock](preview.png)

## What you see

Use a full-window row without the native title bar. Put a 200px navigation sidebar on the left, a 72px header over the main area and a stack of five screens beneath it. Keep a 12px outer rhythm, rounded panels, Geist text and a dark graphite palette: surface #142123, terminal #0a1416, text #eaf3f1, muted text #a9bebb and mint accent #8fdccb. Use 13.5px terminal text, 20px main-panel corners, a 53px terminal tab strip and a 300px terminal sidebar. The default background is a blurred landscape; offer five dark themes, a custom accent, adjustable glass transparency and scenery, desktop, image or solid backgrounds.

- **Overview:** unanswered agent questions first, then a live manager/writer/reviewer flow, an agent table and project cards with branch, last commit, uncommitted files and task progress.
- **Tasks:** project selection and a board with Plan, In progress, Review, Waiting for you and Done columns. Cards have a writer, reviewer, tool, model, acceptance criteria and prerequisites. Offer drag-and-drop, undo, start, resume, handoff and a split view with the selected agent's terminal.
- **Terminal:** real Herdr terminals with tabs and splits, an adjacent usage/agent panel and the pending question beneath its terminal.
- **Usage:** Claude Code and Codex five-hour/weekly limits, Antigravity weekly limits, a forecast and seven-day completion history. Let people choose used or remaining values, bars/rings/numbers, colors and warning thresholds.
- **Office:** draw the same live agents as pixel characters. Working agents sit at project desks, reviewers use a review room, blocked agents wait at a counter and idle ones take a break. Clicking a character opens details and a reply action.

## How it behaves

| Agent status | Visible treatment | Office placement |
| --- | --- | --- |
| Working | Filled mint #8fdccb status dot and Working label | At a project desk; typing and monitor glow animate when motion is enabled. |
| Blocked | Filled orange #ffb08a dot, Waiting for you label and highlighted questions | At reception with a question bubble, or a completion bubble when asking for final approval. |
| Done | Filled green #b3dd9c dot and Done label | In the break area unless assigned to review; this is the agent status, separate from a task's Done column. |
| Idle | Hollow muted #a9bebb status ring and Idle label | In the break area unless assigned to review. |

An unanswered board question takes priority over the agent's reported status. A review assignment sends an unblocked reviewer to the review room. Office characters walk through the hallway when their zone changes; first display and scene rearrangements place them immediately. Managers wear crowns. Clicking a character selects its details; an explicit action opens its terminal. Hovering a character shows its tool, name, manager role, project and status and highlights its border. Clicking a room label filters by project; status filters dim other characters. Buttons show hover and keyboard-focus feedback.

1. Create a task and select separate writer/reviewer tools and models. Send the writer the task, acceptance criteria, prerequisites, project instructions and board-update commands when starting its terminal.
2. Agents update their cards through a Node command. A question on a card must also be answerable from Overview, Terminal, Office or a notification, and the reply must reach the linked terminal.
3. Move completed writing to Review. When review passes, ask the person for approval before marking the task Done; support sending it back.
4. Keep selection and agent identity stable across screens. Search and go jumps to projects, agents, tasks and screens. Use Cmd+K on macOS and Ctrl+Shift+K elsewhere.
5. Default the interface to English, with Turkish available in settings. Keep the language sent to agents a separate per-project setting.

## Built from

Build against the receiving installation's `AGENTS.md`, `herdr.d.ts` and `gpui-kit.d.ts`. Use gpui-kit JavaScript with native GPUI elements; no HTML, CSS, webviews, Node APIs or `setTimeout` in the mod itself. Node APIs belong only in external scripts launched through `exec`. Guard startup effects with `checking()` and use native `.transition` / `.loop` for movement and sprite animation.

The layout tree is:

```text
root (row)
├── sidebar (200px; component: menu)
└── right (column)
    ├── header (72px; component: header)
    └── body (12px effective outside spacing)
        └── screens (stack, initially overview)
            ├── overview
            ├── tasks (column)
            │   ├── task-board (component: tasks)
            │   └── task-terminal (271px, initially hidden)
            │       ├── task-title (53px)
            │       └── stack: focused agent / task-empty
            ├── terminal (row)
            │   ├── term-left: tabs (53px), active-tab / empty-terminal stack,
            │   │   and terminal-question (1px until a question expands it)
            │   └── terminal-sidebar (300px)
            ├── usage
            └── office
```

The `body` uses 11px gaps plus 1px spacer blocks. Tasks has a 12px gap. The active-tab block uses native panes with an 8px gap, a 32px `pane` header, and border/focus colors; the focused-agent block is the Tasks split view. No shipped mods are required: every mod block and overlay uses `agent-paddock`.

- `layouts/agent-paddock.json`: a root row, sidebar, header and screen stack; terminal blocks use Herdr's native panes. Set `theme`, `colors`, font and background here.
- `mods/agent-paddock/main.js`: dispatches the layout's `props.component` to screens. Keep all parts in one mod because mods cannot import each other's code.
- `screens/`: screen components and dialogs. `shared/`: common UI, project/agent data, commands, notifications and theme state. `core/`: pure board, selection, quota, language, theme and task-state logic. `tools/`: Node commands for boards, Git, usage, projects and theme persistence.
- Mod roles are selected with `props.component`: `menu`, `header`, `overview`, `tasks`, `task-title`, `task-empty`, `tabs`, `pane`, `empty-terminal`, `terminal-sidebar`, `usage` and `office` for the main layout. The question block uses `component: "empty-terminal", question: true`; pane headers receive Herdr's pane/terminal props. Dialogs/popups use `project-menu`, `new-project`, `approval`, `launch-menu`, `search`, `settings`, `notification`, `theme-menu`, `paddock-settings` and `machine-menu`. `gap` renders an empty spacer.
- Live APIs include `spaces()`, `agents()`, `terminals()`, `panes()`, `machines()`, `layout()`, `theme()`, `window()`, `settings()`, `shared()` / `setShared()`, `readTextFile()`, `writeTextFile()` and `watchFolder()`. Select screens through `run("layout.select", { stack: "screens", child })`; focus agents with `agent.focus` and `pane.focus`; tabs use `tab.select`, `tab.new` and `tab.rename`; project spaces use `space.new` and `space.select`; pane buttons use `pane.split`, `pane.zoom` and `pane.close`.
- Open dialogs/popups with `openOverlay({ mod: "agent-paddock", props: { component }, ... })`. Handle `agent-paddock.search` through `nextCommand()`; merge the mod's `keys.json` into the person's keymap. Read terminal previews through `hc(["read", address, "--lines", "14"])`, and submit replies through `hc(["send", "--", address, text])`.
- Run the Node tools using `exec` and the installed `appHome()/mods/agent-paddock/tools/` path. `board.mjs` handles board writes, project settings and undo; `quota.mjs` reads local usage and invokes `agy usage --json`. Git commands read project status and clone a repository when requested; launching agents starts the selected CLI in a Herdr tab/space. Node discovery may invoke the person's login shell. Agent Paddock makes no direct network requests, but Git clone and the external agent programs can access the network.
- Art consists of the blurred `scenery.jpg`, screen SVG icons and office PNG sprites. Recreate desks, review/reception/break rooms, hallway, people, hair, crowns and bubbles using pixel rectangles. The repository's `scripts/draw-office.mjs` renders sprite sets at scales 2, 2.5, 3, 3.5 and 4. Characters keep stable identity by terminal address; office rooms are 128 source pixels wide in a 226px-high scene, with four visible seats per zone and overflow controls.
- Store a project's board in `<project>/.herdr/board.json` and project defaults in `<project>/.herdr/settings.json`. Store undo records and the last Claude quota in `~/.agent-paddock/`; keep usage history in Herdr's local shared state.
- Read Claude quota from the optional status line script, Codex quota from local session `rate_limits` records and Antigravity quota from `agy usage --json`. Retain quota fields rather than prompts or session contents.
- Validate with `herdr-app check <mod-folder>` and then try the layout in the app; from this repository use `npm test` (Node 22.15+), `sh ./install.sh --dry-run` and `scripts/trial.sh` (macOS, isolated Herdr home).
- The font includes its SIL Open Font License in `fonts/OFL.txt`. Original project code and artwork use MIT; the mod includes `LICENSE`. See [third-party credits](../THIRD_PARTY.md).

## Watch out

Requires Herdr 0.1.21 or later, opened once, Node.js 20+ on PATH and Git. Agent CLIs are optional; install Claude Code, Codex or Antigravity (`agy`) to launch those tools. Developed and tried on macOS; Windows and Linux paths exist but the app has not been tried there.

From the repository root, run `sh ./install.sh` on macOS/Linux or `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1` on Windows. Use `--dry-run` to inspect changes; `--claude-usage` optionally installs the Claude quota status line. The installer merges shortcuts, tracks managed files and backs up files it will replace. The matching uninstall command restores what it can and preserves changed files.

For manual installation, copy this folder's `layouts/` and `mods/` into the Herdr settings folder (`$HERDR_APP_HOME`, otherwise `$XDG_CONFIG_HOME/herdr-app`, otherwise `~/.config/herdr-app`). Merge `mods/agent-paddock/keys.json` into your existing `keys.json`. Select Agent Paddock with Cmd+Shift+L (macOS) or Ctrl+Shift+L (Windows/Linux). Manual copies are not tracked by the installer; use the installer if you want managed updates, backups and uninstall.

- For manual installation, never overwrite another layout/mod with the same name. Rename the incoming files, layout mod references and internal asset paths together; ask before replacing existing shortcut bindings. Read the recipient’s setup instructions first.
- Asset paths are relative to the Herdr home, such as `mods/agent-paddock/scenery.jpg`. Changing the mod name requires updating those paths and the layout's mod references.
- The board and project views describe this computer; remote machines appear on Terminal.
- The narrow layout must account for the 200px sidebar, 300px terminal sidebar and Office details panel (344px wide, moved below the scene on narrow windows). Keep overflow controls for more than four agents in an office zone.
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
- The mod passes Herdr’s checker and the five-screen interface is tried in an isolated app window; a successful checker run alone does not prove deferred UI states work.
- Project tests pass and the installer dry run succeeds with an initialized Herdr home.
