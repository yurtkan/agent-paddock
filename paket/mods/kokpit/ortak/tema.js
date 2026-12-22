// Renk ve ölçülerin tek kaynağı. Tema renkleri düzendeki "colors" ile gelir;
// temada karşılığı olmayan anlam, araç ve proje renkleri burada.
import { theme } from "herdr";

export function renk() {
  return {
    ...theme(),
    // theme().background alfa 0 (cam için); opak zemin gereken yerde bu kullanılır.
    zemin: "#091214",
    blockbg: "#3a2a24",
    blockCizgi: "#ffb08a4d",
    sutunSira: "#ffb08a59",
    // Turuncu rozet ve etiketlerin üstündeki yazı.
    rozet: "#2b1206",
    accentUstu: "#a9e8da",
    cipUstu: "#33494b",
    track: "#eaf3f124",
    camDugme: "#ffffff12",
    camSecili: "#ffffff24",
    claude: "#e58a67",
    codex: "#d3e3e6",
    agy: "#7db4ef",
    projeler: ["#8fdccb", "#d3b6ee", "#eed08a"],
  };
}

export const ARAC_AD = { claude: "Claude", codex: "Codex", agy: "Antigravity" };
export const DURUM_AD = { working: "Çalışıyor", blocked: "Seni bekliyor", done: "Bitti", idle: "Boşta" };
export const OLCU = { menu: 200, ust: 56, yan: 280, kose: 8, dugme: 36, bosluk: 24 };

export const KOTA_AD = { "5saat": "5 saatlik sınır", hafta: "Haftalık sınır" };
