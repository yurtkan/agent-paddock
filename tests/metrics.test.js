import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { CARD_EDGE } from "../agent-paddock/mods/agent-paddock/core/speed.js";

const packageData = new URL("../agent-paddock/", import.meta.url);
const mod = new URL("mods/agent-paddock/", packageData);
const read = (path, root = mod) => readFileSync(new URL(path, root), "utf8");
// Read the constants from source because the modules require Herdr.
const constant = (path, name) => new Function(`return (${read(path).match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\});`))[1]})`)();
const METRICS = constant("shared/theme.js", "METRICS");
const RADIUS = constant("shared/components.js", "RADIUS");
const layoutData = JSON.parse(read("layouts/agent-paddock.json", packageData));
const find = (id, d = layoutData) => (d.id === id ? d : (d.children ?? []).map((c) => find(id, c)).find(Boolean));

test("Layout and component metrics share the same edge spacing", () => {
  assert.equal(find("sidebar").size.px, METRICS.menu);
  assert.equal(find("header").size.px, METRICS.edge + 48 + METRICS.edge);
  assert.equal(find("terminal-sidebar").size.px, METRICS.side);
  assert.equal(CARD_EDGE, METRICS.edge);
  // The left, right and bottom gaps combine a one-pixel block and layout spacing.
  for (const [id, gap] of [["body-row", "body-left"], ["body-row", "body-right"], ["body", "body-bottom"]]) {
    assert.equal(find(id).gap + find(gap).size.px, METRICS.edge, gap);
  }
  assert.equal(find("tasks").gap, METRICS.edge);
  assert.deepEqual(layoutData.traffic_lights, [METRICS.edge + 14, METRICS.edge + 14]);
});

test("Inner radii stay within outer radii", () => {
  for (const i of [0, 1]) {
    assert.ok(RADIUS.innerCard[i] <= RADIUS.card[i] && RADIUS.card[i] <= RADIUS.panel[i]);
    assert.ok(RADIUS.row[i] <= RADIUS.panel[i] - (i ? 4 : 8));
  }
  assert.equal(RADIUS.dropdown[0] - 4, RADIUS.row[0]);
  for (const id of ["terminal", "office", "task-terminal-frame"]) assert.equal(find(id).radius, RADIUS.panel[0], id);
});

test("Screen radii use only the allowed constants or radius helpers", () => {
  for (const folder of ["screens/", "screens/settings/", "shared/"]) {
    for (const name of readdirSync(new URL(folder, mod)).filter((a) => a.endsWith(".js"))) {
      for (const [, value] of read(folder + name).matchAll(/\.rounded\(([^()]*(?:\([^()]*\))?[^()]*)\)/g)) {
        assert.match(value, /^([124]|r|radius\(.*\)|pill\(.*\))$/, `${folder}${name}: rounded(${value})`);
      }
    }
  }
});
