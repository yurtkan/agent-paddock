# Contributing

## Setup

No dependencies. The app and installer run on Node.js 20 or later; the tests need Node.js 22.15 or later (`module.registerHooks`). Run `npm test` and `sh ./install.sh --dry-run` before sending a change. Try interface changes with `scripts/deneme.sh` (macOS), never in your everyday Herdr. Read [docs/architecture.md](docs/architecture.md) first.

## Code names are Turkish

File names, identifiers, comments and test names are Turkish written in ASCII (`gorevler.js`, `kota`, `pano`). Follow that in new code. Pull requests and issues in English or Turkish are fine.

| Turkish | English |
| --- | --- |
| ekran / ortak / cekirdek / araclar | screen / shared UI / pure logic / Node tools |
| pano, gorev, asama | board, task, stage |
| ayar, kota, kullanim | setting, quota, usage |
| kur, kaldir, deneme, testler | install, uninstall, dry run or trial, tests |

## Interface text and the dictionary

The Turkish sentence is the key: write `m("Görev adı boş olamaz")`. English values live in `paket/mods/agent-paddock/cekirdek/dil/genel-en.js` (logic, shared parts, tools, settings) and `ekran-en.js` (screens).

- Placeholders: `m("T-{no} bulunamadı", { no })`, identical in both languages.
- Plurals: `{ one: "…", other: "…" }`, chosen by `n`.
- When one Turkish word needs two English ones, prefix a context: `"ayar|Açık"`. The prefix is never shown.
- Do not call `m()` at module load time; the language can change.
- Text sent to agents uses `mDil(projectLanguage, …)`.

`testler/dil.test.js` fails when a key has no English value.
