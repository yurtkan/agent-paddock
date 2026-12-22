// Renk ve ölçülerin tek kaynağı. Tema renkleri düzendeki "colors" ile gelir;
// temada karşılığı olmayan anlam, araç ve proje renkleri burada.
import { shared, theme } from "herdr";
import { palet } from "../cekirdek/temalar.js";

/** Tema penceresinin seçimi: { tema, vurgu, zemin, cam, saydamlik }. */
export const TEMA = "agent-paddock.tema";
/** Seçili görsel dosyası bulunamayınca yazılan söz. */
export const TEMA_GORSEL_HATA = "agent-paddock.temaGorselHata";
/** Kaydırıcı sürüklenirken gösterilen, henüz seçime yazılmamış saydamlık. */
export const TEMA_ONIZLEME = "agent-paddock.saydamlikOnizleme";

export function renk() {
  const p = palet(shared(TEMA));
  return {
    ...theme(),
    // theme().background alfa 0 (cam için); opak zemin gereken yerde bu kullanılır.
    zemin: p.zemin,
    sayfa: p.sayfa,
    terminal: p.terminal,
    yan: p.yan,
    // Birincil düğmenin zemini, yazısı ve üzerine gelmesi aynı paletten: karşıtlık korunur.
    birincil: p.vurgu,
    birincilYazi: p.vurguYazi,
    accentUstu: p.vurguUstu,
    odak: p.odak,
    cipUstu: p.cip,
    track: `${p.yazi}24`,
    blockbg: p.blok,
    blockKenar: "#ffb08a80",
    blockCizgi: "#ffb08a4d",
    sutunSira: "#ffb08a59",
    // Turuncu rozet ve etiketlerin üstündeki yazı.
    rozet: "#2b1206",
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
export const OLCU = { menu: 200, darMenu: 60, ust: 72, yan: 300, dugme: 36, kenar: 12 };

export const KOTA_AD = { "5saat": "5 saatlik sınır", hafta: "Haftalık sınır" };
