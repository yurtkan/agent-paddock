// Piksel logoyu üretir: docs/logo-dark.svg (koyu sayfa) ve docs/logo-light.svg (açık sayfa).
// Kullanım: node scripts/logo.mjs
import { writeFileSync } from "node:fs";

const HARF = {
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
const HARF_ARASI = 2;
const KELIME_ARASI = 6;
const PIKSEL = 8;
const PAY = 1;

// D, D ve O'nun içi birer garajdır; ajanların saçı ve gömleği araç renginde.
const AJANLAR = [
  { sac: "#4a2c20", gomlek: "#e58a67" },
  { sac: "#c79a4b", gomlek: "#d3e3e6" },
  { sac: "#2b2b38", gomlek: "#7db4ef" },
];
const TEN = "#f0c9a0";

const RENK = {
  dark: { agent: "#eaf3f1", agentAlt: "#6f8a87", paddock: "#8fdccb", paddockAlt: "#3f7f74", garaj: "#14282a" },
  light: { agent: "#142123", agentAlt: "#8fa5a2", paddock: "#1c7f70", paddockAlt: "#0d463d", garaj: "#cfe3df" },
};

function ciz({ agent, agentAlt, paddock, paddockAlt, garaj }) {
  const kare = new Map();
  const koy = (x, y, renk) => kare.set(`${x},${y}`, renk);
  let x = PAY;
  let ajan = 0;
  for (const [kelime, ust, alt] of [["AGENT", agent, agentAlt], ["PADDOCK", paddock, paddockAlt]]) {
    for (const h of kelime) {
      const satirlar = HARF[h];
      const dolu = (i, j) => satirlar[j]?.[i] === "#";
      for (let j = 0; j <= satirlar.length; j++) for (let i = 0; i < satirlar[0].length; i++) {
        if (dolu(i, j)) koy(x + i, PAY + j, ust);
        else if (dolu(i, j - 1)) koy(x + i, PAY + j, alt);
      }
      if (h === "D" || h === "O") {
        const { sac, gomlek } = AJANLAR[ajan++];
        const satir = [null, [sac, sac, sac], [TEN, TEN, TEN], [gomlek, gomlek, gomlek], [gomlek, gomlek, gomlek]];
        satir.forEach((renkler, j) => [0, 1, 2].forEach((i) => koy(x + 2 + i, PAY + 2 + j, renkler?.[i] ?? garaj)));
      }
      x += satirlar[0].length + HARF_ARASI;
    }
    x += KELIME_ARASI - HARF_ARASI;
  }
  const en = x - KELIME_ARASI + PAY;
  const boy = 10 + 2 * PAY;
  // Yan yana aynı renkli kareler tek dikdörtgen olur.
  const yollar = new Map();
  for (let j = 0; j < boy; j++) for (let i = 0; i < en;) {
    const renk = kare.get(`${i},${j}`);
    let son = i + 1;
    while (renk && kare.get(`${son},${j}`) === renk) son++;
    if (renk) yollar.set(renk, `${yollar.get(renk) ?? ""}M${i} ${j}h${son - i}v1h-${son - i}z`);
    i = son;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${en * PIKSEL}" height="${boy * PIKSEL}" viewBox="0 0 ${en} ${boy}" shape-rendering="crispEdges" role="img" aria-label="Agent Paddock">
<title>Agent Paddock</title>
${[...yollar].map(([renk, d]) => `<path fill="${renk}" d="${d}"/>`).join("\n")}
</svg>
`;
}

for (const [ad, renkler] of Object.entries(RENK)) {
  writeFileSync(new URL(`../docs/logo-${ad}.svg`, import.meta.url), ciz(renkler));
}
