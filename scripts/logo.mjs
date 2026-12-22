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
const UST = PAY + 6;

// PADDOCK bir çittir: harfler direk, aralarındaki ve uçlardaki tahtalar korkuluk.
const CIT_UCU = 4;
const KORKULUK = [3, 6];
// Çitin üstünde araç renginde üç koyun (y: yapağı, a: gölgesi, k: yüz ve bacak, g: göz).
const KOYUN = [".yyyyy.k..", "yyyyyykkk.", "yyyyyykgkk", "yyyyyyykkk", ".aaaaaa...", ".k....k..."];
const KOYUNLU = [1, 3, 5];
const YAPAGI = [["#e58a67", "#a85c40"], ["#d3e3e6", "#94a9ad"], ["#7db4ef", "#4c7fb5"]];

const RENK = {
  dark: { agent: "#eaf3f1", agentAlt: "#6f8a87", paddock: "#8fdccb", paddockAlt: "#3f7f74", yuz: "#54433b", tahta: "#a9794c", tahtaAlt: "#6b4a2d" },
  light: { agent: "#142123", agentAlt: "#8fa5a2", paddock: "#1c7f70", paddockAlt: "#0d463d", yuz: "#2b211d", tahta: "#b98652", tahtaAlt: "#7a5431" },
};

function ciz({ agent, agentAlt, paddock, paddockAlt, yuz, tahta, tahtaAlt }) {
  const kare = new Map();
  const koy = (x, y, renk) => kare.set(`${x},${y}`, renk);
  let x = PAY;
  const harfArasi = new Set();
  let koyun = 0;
  let citBasi = 0;
  for (const [kelime, ust, alt] of [["AGENT", agent, agentAlt], ["PADDOCK", paddock, paddockAlt]]) {
    if (kelime === "PADDOCK") {
      x += CIT_UCU;
      citBasi = x;
    }
    for (const [sira, h] of [...kelime].entries()) {
      const satirlar = HARF[h];
      const dolu = (i, j) => satirlar[j]?.[i] === "#";
      for (let j = 0; j <= satirlar.length; j++) for (let i = 0; i < satirlar[0].length; i++) {
        if (dolu(i, j)) koy(x + i, UST + j, ust);
        else if (dolu(i, j - 1)) koy(x + i, UST + j, alt);
      }
      if (kelime === "PADDOCK" && KOYUNLU.includes(sira)) {
        const [y, a] = YAPAGI[koyun++];
        const boya = { y, a, k: yuz, g: "#f7f3ea" };
        KOYUN.forEach((satir, j) => [...satir].forEach((k, i) => { if (boya[k]) koy(x - 1 + i, PAY + j, boya[k]); }));
      }
      x += satirlar[0].length;
      for (let i = 0; i < HARF_ARASI; i++) harfArasi.add(x++);
    }
    x += KELIME_ARASI - HARF_ARASI;
  }
  const citSonu = x - KELIME_ARASI;
  // Korkuluk yalnız harflerin arasında ve uçlarda görünür; harfin içinden geçmez.
  const bos = (i) => i < citBasi || i >= citSonu || harfArasi.has(i);
  for (let i = citBasi - CIT_UCU; i < citSonu + CIT_UCU; i++) {
    const direk = i < citBasi - CIT_UCU + 2 || i >= citSonu + CIT_UCU - 2;
    for (let j = 1; direk && j < 9; j++) koy(i, UST + j, tahta);
    if (direk) koy(i, UST + 9, tahtaAlt);
    for (const j of direk || !bos(i) ? [] : KORKULUK) {
      koy(i, UST + j, tahta);
      koy(i, UST + j + 1, tahtaAlt);
    }
  }
  const en = citSonu + CIT_UCU + PAY;
  const boy = UST + 10 + PAY;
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
