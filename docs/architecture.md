# Agent Paddock architecture

One layout and one mod for the Herdr app (0.1.21). Herdr's source is not modified.

## Rules
- Mods are gpui-kit JavaScript: no HTML, CSS, webview, Node APIs or `setTimeout`. The reference is `AGENTS.md` in Herdr's settings folder, with types in `herdr.d.ts` and `gpui-kit.d.ts` beside it.
- Mods cannot import code from each other, so everything lives in `paket/mods/agent-paddock/`. `main.js` picks the view from the layout's `props.parca`.
- A view class has `constructor(view, props)`, `init(cx)`, `render(cx)` and optionally `async close(cx)`. Redraw with `cx.notify()`; do not store `cx`.
- Animate with the built-ins (`.transition`, `.loop`, `.frames`), not timers.
- Guard side effects in `init` with `checking()`.
- Colors come only from `theme()` and `ortak/tema.js`. Spacing is a multiple of 4.
- Every section has four states: loading, empty, error, filled. Errors say what happened and what to do.
- A bare number in `line_height(n)` is a multiplier; use `line_height("16px")` for pixels.
- Code names are ASCII Turkish. See [CONTRIBUTING.md](../CONTRIBUTING.md).
- Never write to your everyday Herdr, `~/.claude` or `~/.codex` while developing; use `scripts/deneme.sh`.

## Folders
- `paket/layouts/agent-paddock.json`: the layout
- `paket/mods/agent-paddock/main.js`: view selector
- `.../ekranlar/`: screens and dialogs
- `.../ortak/`: shared gpui parts and data access
- `.../cekirdek/`: pure logic; imports neither gpui nor Node, runs in both
- `.../araclar/`: Node commands (`pano.mjs`, `kota.mjs`, `claude-durum.mjs`)
- `install.*`, `uninstall.*`: thin wrappers around `kurulum/kur.mjs`, the installer; `testler/`: `node --test`; `docs/design/`: prototype and glass demos

## Shared state (`shared` / `setShared`)
- `agent-paddock.ekran`: `genel | gorevler | terminal | kullanim | ofis`
- `agent-paddock.proje`: absolute folder of the selected project, or `null` (all)
- `agent-paddock.projeler`: project folders added by hand

The project list is the union of the folders of `spaces()` and `agent-paddock.projeler`.

## Board file: `<project>/.herdr/pano.json`
```json
{ "surum": 1, "sonNo": 2,
  "gorevler": [ { "no": 1, "ad": "…", "asama": "plan", "yazan": { "arac": "claude", "model": "sonnet" },
    "denetleyen": { "arac": "codex", "model": "gpt-6.2-sol" }, "yazanAjan": "t12", "denetleyenAjan": null,
    "bagimli": [2], "olcut": [ { "ad": "Tests pass", "tamam": false } ], "soru": null,
    "oncekiAsama": null, "olusma": 1766360000000, "degisme": 1766360000000 } ] }
```
- `asama`: `plan | yapiliyor | denetim | bekliyor | bitti` (Plan, In progress, Review, Waiting for you, Done).
- `arac`: `claude | codex | agy`. `yazanAjan` / `denetleyenAjan`: an `hc` terminal address (`address` in `agents()`) or `null`.
- `soru`: `null` or `{ "metin": "…", "secenekler": ["…"], "zaman": ms, "ajan": "t12" }`. `ajan` is the asker's `HC_TERMINAL_ID`, else `null`; old records may lack it.
- The app never writes the board itself: the only writer is `pano.mjs` (`islem`, `geri-al`, under a lock). Undo records are `~/.agent-paddock/geri/<id>.json` (board path, result digest, previous text; at most 20 per project). `geri-al <id>` refuses when path or digest differ; `yanitlaSoru` writes no record.
- Unknown fields are kept. A broken file is never overwritten.

## Quota output (`araclar/kota.mjs`)
```json
{ "okundu": 1766360000000, "araclar": [ { "id": "claude", "ad": "Claude", "durum": "tamam", "mesaj": null, "veriZamani": 1766360000000,
  "pencereler": [ { "id": "5saat", "yuzde": 41, "pencereDk": 300, "yenilenme": 1766366000000 }, { "id": "hafta", "yuzde": 63, "pencereDk": 10080, "yenilenme": 1766700000000 } ] } ] }
```
`durum`: `tamam | veri-yok | hata`. `yuzde` is the used share (0-100). Times are epoch ms, or `null` when unknown.
