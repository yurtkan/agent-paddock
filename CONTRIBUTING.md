# Contributing

## Setup

No dependencies. The app and installer run on Node.js 20 or later; the tests need Node.js 22.15 or later (`module.registerHooks`). Run `npm test` and `sh ./install.sh --dry-run` before sending a change. Try interface changes with `scripts/trial.sh` (macOS), never in your everyday Herdr. Read [docs/architecture.md](docs/architecture.md) first.

## Code language

File names, identifiers, comments, test names and commit messages are in English. Turkish appears only in the Turkish dictionary (`*-tr.js`), its tests and `README.tr.md`. Issues and pull requests are welcome in English or Turkish.

| Folder in `agent-paddock/mods/agent-paddock/` | Contents |
| --- | --- |
| `screens/` | Screens and dialogs |
| `shared/` | Shared interface parts and data access |
| `core/` | Pure logic, no interface or Node imports |
| `tools/` | Node commands |

## Interface text and translation

Write the English text in the code: `t("Task title cannot be empty")`. Its Turkish translation goes in `core/language/core-tr.js` (logic, shared parts, tools, settings) or `core/language/screens-tr.js` (screens).

- Placeholders: `t("T-{number} not found", { number })`, identical in both languages.
- Plurals: `t({ one: "…", other: "…" }, { n })`, chosen by `n`. Each form has its own dictionary entry.
- When one English text needs two Turkish ones, prefix a context: `"setting|On"`. The prefix is never shown.
- Do not call `t()` at module load time; the language can change.
- Text sent to agents uses `tIn(projectLanguage, …)`.

`tests/language.test.js` fails when a text has no Turkish translation.
