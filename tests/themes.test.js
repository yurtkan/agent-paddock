import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { backgroundWarning, glassBackground, previousSignature, labelBackground, imageExtension, cardBackground, SCENERY_BRIGHTEST, contrast, rootAlpha, palette, parseSelection, isSelectionValid, themeOverridden, THEMES, themeLayout, themeSignature, themeColors, DEFAULT_SELECTION, ACCENTS, SURFACES } from "../agent-paddock/mods/agent-paddock/core/themes.js";
import { selectionCache, themeWriter } from "../agent-paddock/mods/agent-paddock/core/theme-writer.js";

const packageData = JSON.parse(readFileSync(new URL("../agent-paddock/layouts/agent-paddock.json", import.meta.url), "utf8"));
const find = (d, id) => (d.id === id ? d : (d.children ?? []).map((c) => find(c, id)).find(Boolean));

test("The default theme matches the packaged layout and restores it from every theme", () => {
  assert.deepEqual(themeLayout(packageData, DEFAULT_SELECTION), packageData);
  for (const { id } of THEMES) {
    for (const [surface] of SURFACES) {
      const changedItem = themeLayout(packageData, { theme: id, accent: "#f28b82", surface });
      assert.deepEqual(themeLayout(changedItem, DEFAULT_SELECTION), packageData);
    }
  }
});

test("Text and muted text reach 4.5:1 on every theme surface", () => {
  assert.equal(THEMES.length, 5);
  for (const t of THEMES) {
    for (const surface of [t.surface, t.page, t.terminal, t.side, t.card, t.elevated, t.selected]) {
      for (const text of [t.text, t.muted]) assert.ok(contrast(text, surface) >= 4.5, `${t.name}: ${text} / ${surface}`);
    }
    assert.equal(themeColors({ theme: t.id }).blocked, "#ffb08a");
    for (const accent of [null, ...ACCENTS.map(([code]) => code), "#000000", "#ffffff", "#777777"]) {
      const p = palette({ theme: t.id, accent });
      for (const surface of [p.accent, p.onAccent]) assert.ok(contrast(p.accentText, surface) >= 4.5, `${t.name}: ${p.accent} / ${surface}`);
      for (const surface of [p.surface, p.page, p.card, p.elevated, p.selected]) assert.ok(contrast(p.focusStroke, surface) >= 3, `${t.name}: focus ${p.accent}`);
    }
  }
});

test("Background choice controls blur and fixed nodes follow the selected palette", () => {
  const glass = themeLayout(packageData, { theme: "midnight", surface: "glass" });
  assert.equal(glass.window_blur, true);
  assert.equal(glass.background.slice(0, 7), palette({ theme: "midnight" }).page);
  assert.equal(glass.background.slice(7), Math.round(rootAlpha({ theme: "midnight" }) * 255).toString(16));
  assert.equal("background" in find(glass, "screens"), false);
  assert.equal(find(glass, "terminal").background, palette({ theme: "midnight" }).page);
  assert.equal(find(glass, "main").content.pane.background, find(glass, "terminal-question").background);
  const plain = themeLayout(glass, { theme: "midnight", surface: "plain" });
  assert.equal("window_blur" in plain, false);
  assert.ok(plain.background.gradient);
  assert.notEqual(themeSignature(glass), themeSignature(plain));
  assert.equal(themeSignature(plain), themeSignature(themeLayout(plain, { theme: "midnight", surface: "plain" })));
});

test("Invalid theme selection fields fall back to defaults", () => {
  assert.deepEqual(parseSelection({ theme: "missing", accent: "red", surface: 4 }), DEFAULT_SELECTION);
  assert.deepEqual(parseSelection(null), DEFAULT_SELECTION);
  assert.equal(parseSelection({ accent: "#ABCDEF" }).accent, "#abcdef");
});

test("Changing themes preserves colors that Paddock does not control", () => {
  const layoutData = { ...packageData, colors: { ...packageData.colors, ansi1: "#ff0000" } };
  assert.equal(themeLayout(themeLayout(layoutData, { theme: "forest" }), DEFAULT_SELECTION).colors.ansi1, "#ff0000");
});

test("Ignore invalid startup records and detect Herdr theme overrides from surfaces", () => {
  assert.equal(isSelectionValid({ theme: "old-theme" }), false);
  assert.equal(isSelectionValid({ theme: "midnight", accent: null, surface: "glass" }), true);
  const colors = themeColors(DEFAULT_SELECTION);
  assert.equal(themeOverridden(colors, DEFAULT_SELECTION), false);
  assert.equal(themeOverridden({ ...colors, popover: "#222222" }, DEFAULT_SELECTION), true);
});

// Test layout with delayed reads and writes.
function fake(text = JSON.stringify(packageData)) {
  const d = { text, writes: 0, selection: DEFAULT_SELECTION, current: packageData, packageData: "p1", record: null };
  const wait = () => new Promise((r) => setImmediate(r));
  d.apply = themeWriter({
    read: async () => { await wait(); return d.text; },
    write: async (next, expected) => {
      await wait();
      if (expected !== d.text) throw new Error("changed");
      d.text = next;
      d.writes++;
    },
    selection: () => d.selection,
    current: () => d.current,
    packageData: async () => d.packageData,
    lastRecord: () => d.record,
    writeRecord: (record) => { d.record = record; },
  });
  return d;
}

test("The latest rapid theme selection wins", async () => {
  const d = fake();
  d.selection = { theme: "midnight" };
  const first = d.apply();
  d.selection = DEFAULT_SELECTION;
  assert.equal(d.apply(), first);
  await first;
  assert.deepEqual(JSON.parse(d.text), packageData);
});

test("Preserve the active screen and re-read a layout that changed before writing", async () => {
  const d = fake();
  d.selection = { theme: "midnight" };
  d.current = JSON.parse(d.text);
  find(d.current, "screens").active = "office";
  const operation = d.apply();
  d.text = JSON.stringify({ ...packageData, extra: 1 });
  await operation;
  const written = JSON.parse(d.text);
  assert.equal(find(written, "screens").active, "office");
  assert.equal(written.extra, 1);
  assert.equal(d.writes, 1);
  await d.apply();
  assert.equal(d.writes, 1);
});

test("Skip missing or invalid layout files", async () => {
  for (const text of ["{", "null", null]) {
    const d = fake();
    d.text = text;
    await assert.rejects(d.apply());
    assert.equal(d.writes, 0);
  }
});

test("Consecutive selections preserve earlier changed fields", () => {
  let record = DEFAULT_SELECTION;
  let written = null;
  const cache = selectionCache(() => record, (s) => { written = s; }); // reads can return stale state
  cache.select({ surface: "plain" });
  cache.select({ theme: "forest" });
  assert.deepEqual(written, { theme: "forest", accent: null, surface: "plain", glass: true, transparency: 70, backgroundTransparency: 60, image: null });
  record = written;
  assert.deepEqual(cache.take(), record);
  record = { ...record, theme: "charcoal" };
  assert.equal(cache.take().theme, "charcoal");
});

test("Startup updates packaged or previously applied layouts and preserves manual edits", async () => {
  const d = fake();
  d.selection = { theme: "midnight" };
  await d.apply({ startup: true }); // the layout just written by the installer
  assert.equal(d.writes, 1);
  d.selection = { theme: "forest" };
  await d.apply({ startup: true }); // the file still matches the applied theme
  assert.equal(d.writes, 2);

  const manual = JSON.parse(d.text);
  manual.colors.foreground = "#123456";
  d.text = JSON.stringify(manual);
  await d.apply({ startup: true });
  assert.equal(d.writes, 2);
  await d.apply(); // the user selected a theme
  assert.equal(d.writes, 3);
});

test("A manual reset does not count as a package refresh", async () => {
  const d = fake();
  d.selection = { theme: "midnight" };
  await d.apply({ startup: true });
  d.text = JSON.stringify(packageData); // the default layout was restored
  await d.apply({ startup: true });
  assert.equal(d.writes, 1);
  d.packageData = "p2"; // the installer wrote a new package
  await d.apply({ startup: true });
  assert.equal(d.writes, 2);

  const withoutDigest = fake();
  withoutDigest.packageData = null;
  withoutDigest.selection = { theme: "midnight" };
  await withoutDigest.apply({ startup: true });
  assert.equal(withoutDigest.writes, 0);
});

test("Older glass selections use defaults and clamp transparency to 0–90", () => {
  const previous = { theme: "midnight", accent: null, surface: "glass" };
  assert.deepEqual(parseSelection(previous), { ...previous, glass: true, transparency: 70, backgroundTransparency: 60, image: null });
  assert.equal(isSelectionValid(previous), true);
  assert.equal(parseSelection({ glass: false }).glass, false);
  for (const [entered, expected] of [[-5, 0], [200, 90], [33.4, 33], ["40", 70], [NaN, 70]]) {
    assert.equal(parseSelection({ transparency: entered }).transparency, expected);
  }
  assert.equal(glassBackground(previous, 0), `${palette(previous).side}ff`);
  const mostTransparent = parseInt(glassBackground({ ...previous, transparency: 90 }).slice(7), 16);
  // Keep the selected Desktop opacity and report contrast separately.
  assert.equal(mostTransparent, 0x19);
});

test("Desktop blur survives solid mode and uses the configured opacity", () => {
  const page = palette({ theme: "midnight" }).page;
  for (const glass of [true, false]) {
    for (const [backgroundTransparency, alpha] of [[0, "ff"], [60, "66"], [100, "00"]]) {
      const d = themeLayout(packageData, { theme: "midnight", surface: "glass", glass, backgroundTransparency });
      assert.equal(d.window_blur, true);
      assert.equal(d.background, `${page}${alpha}`);
    }
  }
  assert.deepEqual(themeLayout(packageData, { ...DEFAULT_SELECTION, glass: false, transparency: 0 }).background, packageData.background);
});

test("Image backgrounds require a validated app-relative path and otherwise fall back to Scenery", () => {
  const image = "backgrounds/agent-paddock-0a1b2c.webp";
  const d = themeLayout(packageData, { surface: "image", image });
  assert.deepEqual(d.background, { image: image, fit: "cover" });
  assert.equal("window_blur" in d, false);
  assert.deepEqual(themeLayout(d, DEFAULT_SELECTION), packageData);
  for (const invalid of [null, "/tmp/a.png", "backgrounds/../agent-paddock-1.png", "backgrounds/agent-paddock-../1.png",
    "~/agent-paddock-1.png", "backgrounds/agent-paddock-1.svg", "backgrounds/agent-paddock-1.png/..", 5]) {
    assert.equal(parseSelection({ image: invalid }).image, null, String(invalid));
    assert.deepEqual(themeLayout(packageData, { surface: "image", image: invalid }).background, packageData.background);
  }
  assert.equal(imageExtension("/a b/Foto.JPEG"), "jpeg");
  assert.equal(imageExtension("/a/photo.gif"), null);
});

test("Warn about low contrast over light backgrounds while retaining the chosen opacity", () => {
  assert.equal(backgroundWarning({ surface: "scenery", transparency: 90 }), false);
  assert.equal(backgroundWarning({ surface: "glass", backgroundTransparency: 0 }), false);
  assert.equal(backgroundWarning({ surface: "glass", backgroundTransparency: 100 }), true);
  const image = "backgrounds/agent-paddock-1.png";
  assert.equal(backgroundWarning({ surface: "image", image }), true);
  assert.equal(backgroundWarning({ surface: "image", image, transparency: 0 }), false);
  assert.equal(backgroundWarning({ surface: "image" }), false);
});

test("Startup upgrades old Desktop opacity while preserving manually edited layouts", async () => {
  for (const [manual, writing] of [[false, 1], [true, 0]]) {
    const d = fake();
    const previous = themeLayout(packageData, { surface: "glass" });
    previous.background = `${palette({}).page}d9`;
    d.record = { signature: themeSignature(previous), packageData: "p1" };
    if (manual) previous.background = "#000000d9";
    d.text = JSON.stringify(previous);
    d.selection = { theme: "paddock", accent: null, surface: "glass" };
    await d.apply({ startup: true });
    assert.equal(d.writes, writing);
  }
});

test("Solid mode adds a frame and returning to glass restores the packaged frame", () => {
  const closed = themeLayout(packageData, { ...DEFAULT_SELECTION, glass: false });
  const stack = find(closed, "screens");
  assert.deepEqual([stack.background, stack.radius, stack.border], ["#0e191b", 12, { width: 1, color: "border" }]);
  assert.equal("radius" in find(closed, "terminal"), false);
  assert.equal("background" in find(closed, "terminal"), false);
  assert.equal("radius" in find(closed, "office"), false);
  assert.notEqual(themeSignature(closed), themeSignature(packageData));
  assert.deepEqual(themeLayout(closed, DEFAULT_SELECTION), packageData);
});

test("Upgrade recognized pre-glass layouts and keep manually changed frames", async () => {
  const previousLayout = themeLayout(packageData, { theme: "midnight", glass: false });
  for (const [manual, writing] of [[false, 1], [true, 0]]) {
    const d = fake();
    const layoutData = structuredClone(previousLayout);
    d.record = { signature: previousSignature(layoutData), packageData: "p1" };
    if (manual) find(layoutData, "screens").radius = 4;
    d.text = JSON.stringify(layoutData);
    d.selection = { theme: "midnight" };
    await d.apply({ startup: true });
    assert.equal(d.writes, writing);
  }
});

test("Muted glass card text reaches 4.5:1 over the brightest background at maximum transparency", () => {
  const mixture = (top, bottom, alpha) => "#" + [1, 3, 5].map((i) =>
    Math.round(parseInt(top.slice(i, i + 2), 16) * alpha + parseInt(bottom.slice(i, i + 2), 16) * (1 - alpha))
      .toString(16).padStart(2, "0")).join("");
  const measure = (text, color, background) => contrast(text, mixture(color.slice(0, 7), background, parseInt(color.slice(7), 16) / 255));
  for (const { id } of THEMES) {
    for (const [surface, background] of [["scenery", SCENERY_BRIGHTEST], ["glass", "#ffffff"], ["image", "#ffffff"]]) {
      const selection = { theme: id, surface, transparency: 90 };
      for (const space of ["card", "selected", "blocked"]) {
        const color = cardBackground(selection, space);
        assert.ok(parseInt(color.slice(7), 16) / 255 >= 0.82 - 1 / 255, `${id} ${space}: ${color}`);
        assert.ok(measure(palette(selection).muted, color, background) >= 4.45, `${id} ${surface} ${space}`);
      }
    }
    // Scenery keeps the menu and pills readable without cards.
    const selection = { theme: id, transparency: 90 };
    assert.ok(measure(palette(selection).text, glassBackground(selection), SCENERY_BRIGHTEST) >= 4.5, `${id} text`);
    assert.ok(measure(palette(selection).muted, glassBackground(selection), SCENERY_BRIGHTEST) >= 4.45, `${id} muted`);
  }
});

test("Text outside cards uses a readable pill only on Desktop or Image backgrounds", () => {
  const mixture = (top, alpha) => "#" + [1, 3, 5].map((i) =>
    Math.round(parseInt(top.slice(i, i + 2), 16) * alpha + 255 * (1 - alpha)).toString(16).padStart(2, "0")).join("");
  for (const surface of ["scenery", "plain"]) assert.equal(labelBackground({ surface }), null);
  for (const surface of ["glass", "image"]) assert.equal(labelBackground({ surface, glass: false }), null);
  for (const { id } of THEMES) {
    for (const surface of ["glass", "image"]) {
      for (const transparency of [0, 70, 90]) {
        const selection = { theme: id, surface, transparency };
        const pill = labelBackground(selection);
        const last = mixture(pill.slice(0, 7), parseInt(pill.slice(7), 16) / 255);
        for (const text of [palette(selection).text, palette(selection).muted]) {
          assert.ok(contrast(text, last) >= 4.5, `${id} ${surface} ${transparency}: ${text} / ${last}`);
        }
      }
    }
  }
});
