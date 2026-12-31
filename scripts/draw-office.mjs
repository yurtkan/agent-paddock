// Generate the office sprites with node scripts/draw-office.mjs.
// Render scales 2 through 4 in half steps. Each world unit spans twice the scale in pixels.
// Draw the sprites without fractional sampling on Retina and 1× displays.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { drawSharedRoom, officeBoard, officePlanter } from "../agent-paddock/mods/agent-paddock/core/office-plan.js";

const LAYERS = [2, 2.5, 3, 3.5, 4];
const ROOT = new URL("../agent-paddock/mods/agent-paddock/", import.meta.url);
const OUTPUT = new URL("screens/office/", ROOT);

// Read tool colors from the shared theme.
const theme = readFileSync(new URL("shared/theme.js", ROOT), "utf8");
const themeColor = (name) => {
  const m = theme.match(new RegExp(`\\b${name}: "(#[0-9a-f]{6})"`));
  if (!m) throw new Error(`Color "${name}" was not found in theme.js.`);
  return m[1];
};
const TOOL = { claude: themeColor("claude"), codex: themeColor("codex"), agy: themeColor("agy"), other: "#a9bebb" };

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function component(kind, data) {
  const body = Buffer.concat([Buffer.from(kind), data]);
  const last = Buffer.alloc(8 + body.length);
  last.writeUInt32BE(data.length, 0);
  body.copy(last, 4);
  last.writeUInt32BE(crc32(body), last.length - 4);
  return last;
}

/** The drawing callback receives rectangle and bordered-box primitives. */
function generate(name, width, height, draw) {
  const point = new Uint8Array(width * height * 4);
  const r = (x, y, w, h, color) => {
    const k = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const a = color.length > 7 ? parseInt(color.slice(7), 16) / 255 : 1;
    for (let j = Math.max(0, y); j < Math.min(height, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(width, x + w); i++) {
        const p = (j * width + i) * 4;
        const bottom = point[p + 3] / 255;
        const total = a + bottom * (1 - a);
        for (let c = 0; c < 3; c++) point[p + c] = Math.round((k[c] * a + point[p + c] * bottom * (1 - a)) / (total || 1));
        point[p + 3] = Math.round(total * 255);
      }
    }
  };
  const bx = (x, y, w, h, color, top) => {
    r(x - 1, y - 1, w + 2, h + 2, LN);
    r(x, y, w, h, color);
    if (top) r(x, y, w, 1, top);
  };
  draw(r, bx);
  for (const layer of LAYERS) write(new URL(`${layer}/${name}.png`, OUTPUT), point, width, height, layer * 2);
}

function write(file, point, width, height, scale) {
  const W = width * scale;
  const H = height * scale;
  const rows = Buffer.alloc(H * (W * 4 + 1));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4;
      rows.set(point.subarray(p, p + 4), y * (W * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    component("IHDR", ihdr), component("IDAT", deflateSync(rows, { level: 9 })), component("IEND", Buffer.alloc(0)),
  ]));
}

const LN = "#10171a";
const SURFACE = ["#5d4332", "#3d4f61", "#45563f", "#554259"];
const WALL = ["#22343b", "#242f49", "#28392f", "#382a3f"];
const desk = (r, bx, x, y) => {
  r(x + 2, y + 14, 32, 3, "#00000033");
  bx(x, y, 36, 12, "#8d6040", "#b38258");
  r(x, y + 9, 36, 3, "#5d3c24");
  bx(x + 11, y - 8, 14, 10, "#2b3338");
  r(x + 12, y - 7, 12, 7, "#14252b");
  r(x + 16, y + 2, 4, 1, "#2b3338");
  r(x + 12, y + 5, 12, 3, "#3a4348");
  r(x + 13, y + 6, 10, 1, "#6f7c80");
  bx(x + 2, y + 2, 6, 5, "#ecebdf");
  r(x + 31, y + 1, 2, 4, "#c6a75c");
  r(x + 29, y - 2, 5, 3, "#e0bf6e");
  bx(x + 13, y + 18, 10, 4, "#33424a");
};

for (const layer of LAYERS) mkdirSync(new URL(`${layer}/`, OUTPUT), { recursive: true });

// Draw four room palettes at 128 by 124 pixels.
for (let i = 0; i < 4; i++) {
  generate(`room-${i}`, 128, 124, (r, bx) => {
    r(0, 0, 128, 124, LN);
    officeBoard(r, 2, 32, 124, 88, SURFACE[i]);
    r(2, 2, 124, 30, WALL[i]);
    r(2, 30, 124, 2, "#0000004d");
    bx(6, 14, 28, 13, "#e6e6da");
    r(8, 17, 14, 1, "#4d8396");
    r(8, 20, 20, 1, "#8b9390");
    r(8, 23, 10, 1, "#c9744f");
    // Night window.
    bx(44, 5, 74, 23, "#1a2140");
    r(44, 5, 74, 8, "#141934");
    r(44, 20, 74, 8, "#263056");
    for (const [x, y] of [[50, 8], [63, 11], [88, 7], [101, 12], [110, 9]]) r(x, y, 1, 1, "#cfd6ee");
    if (i === 1) {
      r(104, 8, 6, 6, "#f1e6c4");
      r(103, 8, 3, 4, "#141934");
    }
    for (let q = 0; q < 9; q++) {
      const h = 6 + ((q * 7 + i * 5) % 10);
      const x = 45 + q * 8;
      r(x, 28 - h, 7, h, q % 2 ? "#0d1226" : "#121936");
      for (let u = 0; u < h - 2; u += 3) {
        for (let v = 0; v < 2; v++) {
          if ((q * 5 + u * 3 + v * 7 + i) % 4 < 2) r(x + 1 + v * 3, 30 - h + u, 2, 1, (q + u) % 5 ? "#e8b765" : "#8fb7d8");
        }
      }
    }
    r(80, 5, 2, 23, LN);
    r(44, 28, 74, 2, "#4a3627");
    for (const y of [46, 89]) for (const x of [18, 74]) desk(r, bx, x, y);
    officePlanter(r, bx, 5, 111);
    r(2, 120, 124, 3, LN);
    r(52, 118, 24, 6, SURFACE[i]);
  });
}

generate("room-empty", 128, 124, (r) => {
  r(0, 0, 128, 124, LN);
  officeBoard(r, 2, 32, 124, 88, "#182226");
  r(2, 2, 124, 30, "#141d21");
  r(2, 30, 124, 2, "#0000004d");
});
generate("room-dim", 124, 88, (r) => r(0, 0, 124, 88, "#060d1a8c"));
generate("hallway", 14, 14, (r) => {
  r(0, 0, 14, 14, "#26343a");
  r(0, 0, 1, 14, "#00000033");
});
generate("rug", 128, 6, (r) => {
  r(0, 0, 128, 6, "#6e3340");
  r(0, 0, 128, 1, "#92485a");
  r(0, 5, 128, 1, "#4d222d");
});

// Share furniture drawing with the wider runtime rooms.
for (const zone of ["review", "reception", "break"]) {
  generate(zone, 128, 86, (r) => drawSharedRoom(zone, 128, r, LN));
}
generate("scene-floor", 128, 226, (r) => r(0, 0, 128, 226, LN));

// Draw 14-by-28 sprites with feet centered at (7, 27). Render hair separately.
const HAIRS = ["#3f281b", "#25232b", "#7d4b25", "#c39a52", "#8b8f96"];
const SKINS = ["#efc09a", "#d59b72", "#a86f4c"];
const POSES = ["desk", "desk-typing", "standing", "front", "walk-0", "walk-1"];
function person(r, c, skin, pose) {
  const X = 1;
  const Y = pose === "walk-1" ? 5 : 6;
  const walking = pose.startsWith("walk");
  const atDesk = pose.startsWith("desk");
  const backView = atDesk || pose === "standing";
  const step = pose === "walk-1";
  const writer = pose === "desk-typing";
  const k = (x, y, w, h, color) => r(X + x, Y + y, w, h, color);
  k(0, 20, 12, 2, "#00000055");
  if (walking || pose === "standing") {
    k(2, 15, 8, 6, LN);
    k(3, 15, 2, walking && step ? 3 : 5, "#3a4a63");
    k(7, 15, 2, walking && !step ? 3 : 5, "#3a4a63");
  }
  k(-1, 8, 14, 8, LN);
  k(1, 8, 10, 9, LN);
  k(2, 8, 8, 8, c);
  k(2, 13, 8, 3, "#00000026");
  const arm = atDesk ? (writer ? [8, 7] : [7, 8]) : [9, 9];
  k(0, arm[0], 2, 5, c);
  k(10, arm[1], 2, 5, c);
  const el = atDesk ? (writer ? [8, 7] : [7, 8]) : [13, 13];
  k(0, el[0], 2, 2, skin);
  k(10, el[1], 2, 2, skin);
  k(0, -2, 12, 11, LN);
  k(1, 1, 10, 7, skin);
  if (!backView) {
    k(4, 4, 1, 2, LN);
    k(7, 4, 1, 2, LN);
  }
  if (atDesk) {
    // Chair back.
    k(1, 15, 10, 5, LN);
    k(2, 15, 8, 4, "#41525c");
  }
}
for (const [tool, color] of Object.entries(TOOL)) {
  SKINS.forEach((skin, i) => {
    for (const pose of POSES) generate(`person-${tool}-${i}-${pose}`, 14, 28, (r) => person(r, color, skin, pose));
  });
}
HAIRS.forEach((hair, i) => {
  for (const background of [0, 1]) {
    for (const fringe of [0, 1]) {
      generate(`hair-${i}-${background}-${fringe}`, 10, 10, (r) => {
        r(0, 2, 10, background ? 8 : 4, hair);
        if (fringe) r(2, 0, 6, 2, hair);
        if (!background) {
          r(0, 5, 2, 4, hair);
          r(8, 5, 2, 4, hair);
        }
      });
    }
  }
});

// Align the manager crown with the character sprite.
generate("crown", 14, 28, (r) => {
  r(3, 2, 8, 3, LN);
  r(4, 2, 6, 2, "#eed08a");
  r(4, 1, 1, 1, "#eed08a");
  r(6, 0, 2, 2, "#eed08a");
  r(9, 1, 1, 1, "#eed08a");
});

const bubble = (name, mark) => generate(name, 10, 12, (r) => {
  r(0, 0, 10, 11, LN);
  r(3, 11, 4, 1, LN);
  r(1, 1, 8, 9, "#fff6ec");
  r(4, 10, 2, 1, "#fff6ec");
  mark(r);
});
bubble("question-bubble", (r) => {
  r(4, 2, 2, 4, "#a63d12");
  r(4, 7, 2, 2, "#a63d12");
});
bubble("done-bubble", (r) => {
  for (const [x, y, w, h] of [[2, 5, 2, 2], [3, 6, 2, 2], [5, 4, 1, 3], [6, 3, 1, 2]]) r(x, y, w, h, "#2c6a1f");
});

// Sample radial light at each world pixel's center.
for (const [name, radius, color, alpha] of [
  ["lamp-glow", 20, "#ffcf7a", 0x66],
  ["screen-glow", 14, "#8fdccb", 0x40],
]) {
  const channels = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const hex = (value) => Math.round(value).toString(16).padStart(2, "0");
  generate(name, radius * 2, radius * 2, (r) => {
    for (let y = 0; y < radius * 2; y++) {
      for (let x = 0; x < radius * 2; x++) {
        const distance = Math.hypot(x + 0.5 - radius, y + 0.5 - radius);
        const s = Math.min(1, Math.max(0, (distance - 1) / (radius - 1)));
        const glow = 1 - s;
        const a = Math.round(alpha * glow);
        if (a) r(x, y, 1, 1, `#${channels.map((k) => hex(k * glow)).join("")}${hex(a)}`);
      }
    }
  });
}

generate("screen", 12, 7, (r) => {
  r(1, 0, 5, 1, "#b3dd9c");
  r(1, 2, 8, 1, "#8fdccb");
  r(1, 4, 4, 1, "#b3dd9c");
});
generate("review-mark", 7, 1, (r) => r(0, 0, 7, 1, "#ffb08a"));

console.log(`Sprites written to: ${OUTPUT.pathname}`);
