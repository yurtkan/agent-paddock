// Generate the light and dark pixel logo variants.
// Usage: node scripts/logo.mjs.
import { writeFileSync } from "node:fs";

const LETTER = {
  A: [".#####.", "#######", "##...##", "##...##", "#######", "#######", "##...##", "##...##", "##...##"],
  G: [".#####.", "#######", "##...##", "##.....", "##.####", "##.####", "##...##", "#######", ".#####."],
  E: ["#######", "#######", "##.....", "######.", "######.", "##.....", "##.....", "#######", "#######"],
  N: ["##...##", "###..##", "####.##", "#######", "##.####", "##..###", "##...##", "##...##", "##...##"],
  T: ["########", "########", "...##...", "...##...", "...##...", "...##...", "...##...", "...##...", "...##..."],
  P: ["######.", "#######", "##...##", "##...##", "#######", "######.", "##.....", "##.....", "##....."],
  D: ["######.", "#######", "##...##", "##...##", "##...##", "##...##", "##...##", "#######", "######."],
  O: [".#####.", "#######", "##...##", "##...##", "##...##", "##...##", "##...##", "#######", ".#####."],
  C: [".#####.", "#######", "##...##", "##.....", "##.....", "##.....", "##...##", "#######", ".#####."],
  K: ["##...##", "##..###", "##.###.", "#####..", "####...", "#####..", "##.###.", "##..###", "##...##"],
};
const LETTER_GAP = 2;
const WORD_GAP = 6;
const PIXEL = 8;
const MARGIN = 1;
const TOP = MARGIN + 6;

// Use letters as fence posts, with boards between and beyond the letters.
const FENCE_CAP = 4;
const RAILS = [3, 6];
// Draw three sheep in the tool colors above the fence.
const SHEEP = [".yyyyy.k..", "yyyyyykkk.", "yyyyyykgkk", "yyyyyyykkk", ".aaaaaa...", ".k....k..."];
const SHEEP_LETTERS = [1, 3, 5];
const WOOL = [["#e58a67", "#a85c40"], ["#d3e3e6", "#94a9ad"], ["#7db4ef", "#4c7fb5"]];

const COLOR = {
  dark: { agent: "#eaf3f1", agentChildren: "#6f8a87", paddock: "#8fdccb", paddockShade: "#3f7f74", face: "#54433b", board: "#a9794c", boardChildren: "#6b4a2d" },
  light: { agent: "#142123", agentChildren: "#8fa5a2", paddock: "#1c7f70", paddockShade: "#0d463d", face: "#2b211d", board: "#b98652", boardChildren: "#7a5431" },
};

function draw({ agent, agentChildren, paddock, paddockShade, face, board, boardChildren }) {
  const square = new Map();
  const put = (x, y, color) => square.set(`${x},${y}`, color);
  let x = MARGIN;
  const letterGaps = new Set();
  let sheepIndex = 0;
  let fenceStart = 0;
  for (const [word, top, bottom] of [["AGENT", agent, agentChildren], ["PADDOCK", paddock, paddockShade]]) {
    if (word === "PADDOCK") {
      x += FENCE_CAP;
      fenceStart = x;
    }
    for (const [order, h] of [...word].entries()) {
      const rows = LETTER[h];
      const full = (i, j) => rows[j]?.[i] === "#";
      for (let j = 0; j <= rows.length; j++) for (let i = 0; i < rows[0].length; i++) {
        if (full(i, j)) put(x + i, TOP + j, top);
        else if (full(i, j - 1)) put(x + i, TOP + j, bottom);
      }
      if (word === "PADDOCK" && SHEEP_LETTERS.includes(order)) {
        const [y, a] = WOOL[sheepIndex++];
        const paint = { y, a, k: face, g: "#f7f3ea" };
        SHEEP.forEach((row, j) => [...row].forEach((k, i) => { if (paint[k]) put(x - 1 + i, MARGIN + j, paint[k]); }));
      }
      x += rows[0].length;
      for (let i = 0; i < LETTER_GAP; i++) letterGaps.add(x++);
    }
    x += WORD_GAP - LETTER_GAP;
  }
  const fenceEnd = x - WORD_GAP;
  // Keep fence rails between the letters and at the ends.
  const empty = (i) => i < fenceStart || i >= fenceEnd || letterGaps.has(i);
  for (let i = fenceStart - FENCE_CAP; i < fenceEnd + FENCE_CAP; i++) {
    const direk = i < fenceStart - FENCE_CAP + 2 || i >= fenceEnd + FENCE_CAP - 2;
    for (let j = 1; direk && j < 9; j++) put(i, TOP + j, board);
    if (direk) put(i, TOP + 9, boardChildren);
    for (const j of direk || !empty(i) ? [] : RAILS) {
      put(i, TOP + j, board);
      put(i, TOP + j + 1, boardChildren);
    }
  }
  const width = fenceEnd + FENCE_CAP + MARGIN;
  const height = TOP + 10 + MARGIN;
  // Merge adjacent pixels of the same color into one rectangle.
  const paths = new Map();
  for (let j = 0; j < height; j++) for (let i = 0; i < width;) {
    const color = square.get(`${i},${j}`);
    let last = i + 1;
    while (color && square.get(`${last},${j}`) === color) last++;
    if (color) paths.set(color, `${paths.get(color) ?? ""}M${i} ${j}h${last - i}v1h-${last - i}z`);
    i = last;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * PIXEL}" height="${height * PIXEL}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges" role="img" aria-label="Agent Paddock">
<title>Agent Paddock</title>
${[...paths].map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join("\n")}
</svg>
`;
}

for (const [name, colors] of Object.entries(COLOR)) {
  writeFileSync(new URL(`../docs/logo-${name}.svg`, import.meta.url), draw(colors));
}
