# Agent Paddock architecture

One layout and one mod for the Herdr app (0.1.21). Herdr's source is not modified.

## Rules
- Mods are gpui-kit JavaScript: no HTML, CSS, webview, Node APIs or `setTimeout`. The reference is `AGENTS.md` in Herdr's settings folder, with types in `herdr.d.ts` and `gpui-kit.d.ts` beside it.
- Mods cannot import code from each other, so everything lives in `agent-paddock/mods/agent-paddock/`. `main.js` picks the view from the layout's `props.component`.
- A view class has `constructor(view, props)`, `init(cx)`, `render(cx)` and optionally `async close(cx)`. Redraw with `cx.notify()`; do not store `cx`.
- Animate with the built-ins (`.transition`, `.loop`, `.frames`), not timers.
- Guard side effects in `init` with `checking()`.
- Colors come only from `theme()` and `shared/theme.js`. Spacing is a multiple of 4.
- Every section has four states: loading, empty, error, filled. Errors say what happened and what to do.
- A bare number in `line_height(n)` is a multiplier; use `line_height("16px")` for pixels.
- Code, comments and tests are in English. See [CONTRIBUTING.md](../CONTRIBUTING.md).
- Never write to your everyday Herdr, `~/.claude` or `~/.codex` while developing; use `scripts/trial.sh`.

## Folders
- `agent-paddock/layouts/agent-paddock.json`: the layout
- `agent-paddock/mods/agent-paddock/main.js`: view selector
- `.../screens/`: screens and dialogs
- `.../shared/`: shared gpui parts and data access
- `.../core/`: pure logic; imports neither gpui nor Node, runs in both
- `.../tools/`: Node commands (`board.mjs`, `quota.mjs`, `claude-status.mjs`)
- `install.*`, `uninstall.*`: thin wrappers around `installer/install.mjs`, the installer; `tests/`: `node --test`; `docs/design/`: prototype and glass demos

## Shared state (`shared` / `setShared`)
- `agent-paddock.screen`: `overview | tasks | terminal | usage | office`
- `agent-paddock.project`: absolute folder of the selected project, or `null` (all)
- `agent-paddock.projects`: project folders added by hand

The project list is the union of the folders of `spaces()` and `agent-paddock.projects`.

## Board file: `<project>/.herdr/board.json`
```json
{ "version": 1, "lastNumber": 2,
  "tasks": [ { "number": 1, "name": "…", "stage": "plan", "writer": { "tool": "claude", "model": "sonnet" },
    "reviewer": { "tool": "codex", "model": "gpt-6.2-sol" }, "writerAgent": "t12", "reviewerAgent": null,
    "dependsOn": [2], "criteria": [ { "name": "Tests pass", "completed": false } ], "question": null,
    "previousStage": null, "createdAt": 1766360000000, "changedAt": 1766360000000 } ] }
```
- `stage`: `plan | in-progress | review | waiting | done` (Plan, In progress, Review, Waiting for you, Done).
- `tool`: `claude | codex | agy`. `writerAgent` / `reviewerAgent`: an `hc` terminal address (`address` in `agents()`) or `null`.
- `question`: `null` or `{ "text": "…", "options": ["…"], "time": ms, "agent": "t12" }`. `agent` is the asker's `HC_TERMINAL_ID`, else `null`; old records may lack it.
- The app never writes the board itself: the only writer is `board.mjs` (`operation`, `undo`, under a lock). Undo records are `~/.agent-paddock/undo/<id>.json` (board path, result digest, previous text; at most 20 per project). `undo <id>` refuses when path or digest differ; `answerQuestion` writes no record.
- Unknown fields are kept. A broken file is never overwritten.

## Quota output (`tools/quota.mjs`)
```json
{ "readAt": 1766360000000, "toolList": [ { "id": "claude", "name": "Claude", "state": "ok", "message": null, "dataTime": 1766360000000,
  "windows": [ { "id": "five-hour", "percent": 41, "windowMinutes": 300, "reset": 1766366000000 }, { "id": "weekly", "percent": 63, "windowMinutes": 10080, "reset": 1766700000000 } ] } ] }
```
`state`: `ok | no-data | error`. `percent` is the used share (0-100). Times are epoch ms, or `null` when unknown.
