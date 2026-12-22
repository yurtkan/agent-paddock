// Ofis görsellerini üretir: node scripts/ofis-ciz.mjs
// Bağımlılıksız ve tekrarlanabilir. Ekrandaki her kat (2 ile 4 arasında yarım adımlar) için ayrı klasör: 1 dünya birimi =
// 2×kat piksel. Retina'da 1:1, 1x ekranda tam 2:1 basılır: pikseller keskin kalır.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { ortakOdaCiz, ofisTahta, ofisSaksi } from "../paket/mods/agent-paddock/cekirdek/ofis-plan.js";

const KATLAR = [2, 2.5, 3, 3.5, 4];
const KOK = new URL("../paket/mods/agent-paddock/", import.meta.url);
const CIKIS = new URL("ekranlar/ofis/", KOK);

// Araç renkleri temanın tek kaynağından okunur.
const tema = readFileSync(new URL("ortak/tema.js", KOK), "utf8");
const temaRengi = (ad) => {
  const m = tema.match(new RegExp(`\\b${ad}: "(#[0-9a-f]{6})"`));
  if (!m) throw new Error(`tema.js içinde "${ad}" rengi bulunamadı.`);
  return m[1];
};
const ARAC = { claude: temaRengi("claude"), codex: temaRengi("codex"), agy: temaRengi("agy"), diger: "#a9bebb" };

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
function parca(tur, veri) {
  const govde = Buffer.concat([Buffer.from(tur), veri]);
  const son = Buffer.alloc(8 + govde.length);
  son.writeUInt32BE(veri.length, 0);
  govde.copy(son, 4);
  son.writeUInt32BE(crc32(govde), son.length - 4);
  return son;
}

/** ciz(r, bx): r(x, y, en, boy, "#rrggbb[aa]"), bx: koyu çerçeveli kutu. */
function uret(ad, en, boy, ciz) {
  const nokta = new Uint8Array(en * boy * 4);
  const r = (x, y, w, h, renk) => {
    const k = [1, 3, 5].map((i) => parseInt(renk.slice(i, i + 2), 16));
    const a = renk.length > 7 ? parseInt(renk.slice(7), 16) / 255 : 1;
    for (let j = Math.max(0, y); j < Math.min(boy, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(en, x + w); i++) {
        const p = (j * en + i) * 4;
        const alt = nokta[p + 3] / 255;
        const toplam = a + alt * (1 - a);
        for (let c = 0; c < 3; c++) nokta[p + c] = Math.round((k[c] * a + nokta[p + c] * alt * (1 - a)) / (toplam || 1));
        nokta[p + 3] = Math.round(toplam * 255);
      }
    }
  };
  const bx = (x, y, w, h, renk, ust) => {
    r(x - 1, y - 1, w + 2, h + 2, LN);
    r(x, y, w, h, renk);
    if (ust) r(x, y, w, 1, ust);
  };
  ciz(r, bx);
  for (const kat of KATLAR) yaz(new URL(`${kat}/${ad}.png`, CIKIS), nokta, en, boy, kat * 2);
}

function yaz(dosya, nokta, en, boy, olcek) {
  const W = en * olcek;
  const H = boy * olcek;
  const satirlar = Buffer.alloc(H * (W * 4 + 1));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (Math.floor(y / olcek) * en + Math.floor(x / olcek)) * 4;
      satirlar.set(nokta.subarray(p, p + 4), y * (W * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  writeFileSync(dosya, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    parca("IHDR", ihdr), parca("IDAT", deflateSync(satirlar, { level: 9 })), parca("IEND", Buffer.alloc(0)),
  ]));
}

const LN = "#10171a";
const ZEMIN = ["#5d4332", "#3d4f61", "#45563f", "#554259"];
const DUVAR = ["#22343b", "#242f49", "#28392f", "#382a3f"];
const masa = (r, bx, x, y) => {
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

for (const kat of KATLAR) mkdirSync(new URL(`${kat}/`, CIKIS), { recursive: true });

// Proje odaları: 128×124, dört renk.
for (let i = 0; i < 4; i++) {
  uret(`oda-${i}`, 128, 124, (r, bx) => {
    r(0, 0, 128, 124, LN);
    ofisTahta(r, 2, 32, 124, 88, ZEMIN[i]);
    r(2, 2, 124, 30, DUVAR[i]);
    r(2, 30, 124, 2, "#0000004d");
    bx(6, 14, 28, 13, "#e6e6da");
    r(8, 17, 14, 1, "#4d8396");
    r(8, 20, 20, 1, "#8b9390");
    r(8, 23, 10, 1, "#c9744f");
    // Gece penceresi.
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
    for (const y of [46, 89]) for (const x of [18, 74]) masa(r, bx, x, y);
    ofisSaksi(r, bx, 5, 111);
    r(2, 120, 124, 3, LN);
    r(52, 118, 24, 6, ZEMIN[i]);
  });
}

uret("oda-bos", 128, 124, (r) => {
  r(0, 0, 128, 124, LN);
  ofisTahta(r, 2, 32, 124, 88, "#182226");
  r(2, 2, 124, 30, "#141d21");
  r(2, 30, 124, 2, "#0000004d");
});
uret("oda-los", 124, 88, (r) => r(0, 0, 124, 88, "#060d1a8c"));
uret("koridor", 14, 14, (r) => {
  r(0, 0, 14, 14, "#26343a");
  r(0, 0, 1, 14, "#00000033");
});
uret("hali", 128, 6, (r) => {
  r(0, 0, 128, 6, "#6e3340");
  r(0, 0, 128, 1, "#92485a");
  r(0, 5, 128, 1, "#4d222d");
});

// Dar ortak odalar aynı tariften üretilir; geniş sahnede tarif gerçek oda genişliğiyle çizilir.
for (const bolge of ["denetim", "karsilama", "mola"]) {
  uret(bolge, 128, 86, (r) => ortakOdaCiz(bolge, 128, r, LN));
}
uret("sahne-zemin", 128, 226, (r) => r(0, 0, 128, 226, LN));

// Karakterler: 14×28; ayak ortası (7, 27). Saç ve gövde katmanları ayrı çizilir.
const SACLAR = ["#3f281b", "#25232b", "#7d4b25", "#c39a52", "#8b8f96"];
const TENLER = ["#efc09a", "#d59b72", "#a86f4c"];
const DURUSLAR = ["masa", "masa-yaz", "ayakta", "on", "yuru-0", "yuru-1"];
function adam(r, c, ten, durus) {
  const X = 1;
  const Y = durus === "yuru-1" ? 5 : 6;
  const yuruyor = durus.startsWith("yuru");
  const masada = durus.startsWith("masa");
  const sirt = masada || durus === "ayakta";
  const adim = durus === "yuru-1";
  const yazan = durus === "masa-yaz";
  const k = (x, y, w, h, renk) => r(X + x, Y + y, w, h, renk);
  k(0, 20, 12, 2, "#00000055");
  if (yuruyor || durus === "ayakta") {
    k(2, 15, 8, 6, LN);
    k(3, 15, 2, yuruyor && adim ? 3 : 5, "#3a4a63");
    k(7, 15, 2, yuruyor && !adim ? 3 : 5, "#3a4a63");
  }
  k(-1, 8, 14, 8, LN);
  k(1, 8, 10, 9, LN);
  k(2, 8, 8, 8, c);
  k(2, 13, 8, 3, "#00000026");
  const kol = masada ? (yazan ? [8, 7] : [7, 8]) : [9, 9];
  k(0, kol[0], 2, 5, c);
  k(10, kol[1], 2, 5, c);
  const el = masada ? (yazan ? [8, 7] : [7, 8]) : [13, 13];
  k(0, el[0], 2, 2, ten);
  k(10, el[1], 2, 2, ten);
  k(0, -2, 12, 11, LN);
  k(1, 1, 10, 7, ten);
  if (!sirt) {
    k(4, 4, 1, 2, LN);
    k(7, 4, 1, 2, LN);
  }
  if (masada) {
    // Sandalye arkalığı.
    k(1, 15, 10, 5, LN);
    k(2, 15, 8, 4, "#41525c");
  }
}
for (const [arac, renk] of Object.entries(ARAC)) {
  TENLER.forEach((ten, i) => {
    for (const durus of DURUSLAR) uret(`adam-${arac}-${i}-${durus}`, 14, 28, (r) => adam(r, renk, ten, durus));
  });
}
SACLAR.forEach((sac, i) => {
  for (const arka of [0, 1]) {
    for (const percem of [0, 1]) {
      uret(`sac-${i}-${arka}-${percem}`, 10, 10, (r) => {
        r(0, 2, 10, arka ? 8 : 4, sac);
        if (percem) r(2, 0, 6, 2, sac);
        if (!arka) {
          r(0, 5, 2, 4, sac);
          r(8, 5, 2, 4, sac);
        }
      });
    }
  }
});

// Yönetici tacı: karakter kutusuyla aynı boyda, üstüne konur.
uret("tac", 14, 28, (r) => {
  r(3, 2, 8, 3, LN);
  r(4, 2, 6, 2, "#eed08a");
  r(4, 1, 1, 1, "#eed08a");
  r(6, 0, 2, 2, "#eed08a");
  r(9, 1, 1, 1, "#eed08a");
});

const balon = (ad, isaret) => uret(ad, 10, 12, (r) => {
  r(0, 0, 10, 11, LN);
  r(3, 11, 4, 1, LN);
  r(1, 1, 8, 9, "#fff6ec");
  r(4, 10, 2, 1, "#fff6ec");
  isaret(r);
});
balon("balon-soru", (r) => {
  r(4, 2, 2, 4, "#a63d12");
  r(4, 7, 2, 2, "#a63d12");
});
balon("balon-bitti", (r) => {
  for (const [x, y, w, h] of [[2, 5, 2, 2], [3, 6, 2, 2], [5, 4, 1, 3], [6, 3, 1, 2]]) r(x, y, w, h, "#2c6a1f");
});

// Tuvaldeki doğrusal radyal geçiş, dünya pikselinin merkezinde örneklenir.
for (const [ad, yaricap, renk, alfa] of [
  ["lamba-isigi", 20, "#ffcf7a", 0x66],
  ["ekran-isigi", 14, "#8fdccb", 0x40],
]) {
  const kanallar = [1, 3, 5].map((i) => parseInt(renk.slice(i, i + 2), 16));
  const hex = (deger) => Math.round(deger).toString(16).padStart(2, "0");
  uret(ad, yaricap * 2, yaricap * 2, (r) => {
    for (let y = 0; y < yaricap * 2; y++) {
      for (let x = 0; x < yaricap * 2; x++) {
        const uzaklik = Math.hypot(x + 0.5 - yaricap, y + 0.5 - yaricap);
        const s = Math.min(1, Math.max(0, (uzaklik - 1) / (yaricap - 1)));
        const isik = 1 - s;
        const a = Math.round(alfa * isik);
        if (a) r(x, y, 1, 1, `#${kanallar.map((k) => hex(k * isik)).join("")}${hex(a)}`);
      }
    }
  });
}

uret("ekran", 12, 7, (r) => {
  r(1, 0, 5, 1, "#b3dd9c");
  r(1, 2, 8, 1, "#8fdccb");
  r(1, 4, 4, 1, "#b3dd9c");
});
uret("denetim-isareti", 7, 1, (r) => r(0, 0, 7, 1, "#ffb08a"));

console.log(`Görseller yazıldı: ${CIKIS.pathname}`);
