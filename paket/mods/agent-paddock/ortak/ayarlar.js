import { dil, m } from "../cekirdek/dil.js";
import { hc, readTextFile, openOverlay, run, settings, shared, setShared, spaces } from "herdr";
import { ayarlariCoz } from "../cekirdek/ayarlar.js";
import { kullanimAyarCoz } from "../cekirdek/kullanim-ayar.js";
import { secimCoz } from "../cekirdek/temalar.js";
import { anahtarYol, ekranaGit, menuEni, projeSec, projeler, seciliProje } from "./proje.js";
import { OLCU } from "./tema.js";
import { nodeCalistir } from "./kota.js";

export const ayarDosyasi = (yol) => `${yol.replace(/[\\/]+$/, "")}/.herdr/ayarlar.json`;

export async function ayarOku(yol) {
  const dosya = ayarDosyasi(yol);
  try {
    const metin = await readTextFile(dosya);
    return { metin, ayarlar: ayarlariCoz(metin) };
  } catch (e) {
    throw new Error(`${e?.message ?? e} ${m("{dosya} dosyasını düzeltip yeniden dene.", { dosya })}`);
  }
}

export async function ayarYaz(yol, ayarlar, onceki) {
  const r = await nodeCalistir("pano.mjs", ["--proje", yol, "ayar-yaz", JSON.stringify({ ayarlar, onceki })]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || m("Ayarlar kaydedilemedi. Yeniden dene."));
}

export const ayarAc = (yol) =>
  openOverlay({ mod: "agent-paddock", kind: "dialog", modal: true, width: 520, height: 480, ...camCercevesi(), props: { parca: "ayarlar", yol } });

const ONAY = "agent-paddock.talimatOnayi";
export const onayGerekli = (yol, talimat) => Boolean(talimat && shared(ONAY)?.[anahtarYol(yol)] !== talimat);
export const talimatOnayla = (yol, talimat) => setShared(ONAY, { ...shared(ONAY), [anahtarYol(yol)]: talimat });

/** Paddock ayarları. Ofis ekranı "ofisHareket"i buradan okur. */
export function paddockAyar() {
  const ayar = { acilis: "son", bildirim: true, ofisHareket: true, ...shared("agent-paddock.ayar") };
  return { ...ayar, dil: ayar.dil === "tr" ? "tr" : "en" };
}
export const paddockAyarYaz = (degisiklik) => setShared("agent-paddock.ayar", { ...paddockAyar(), ...degisiklik });

/** Kullanım göstergesinin ayarları; yan panel, Kullanım ve Genel bakış buradan okur. */
export const kullanimAyari = () => kullanimAyarCoz(shared("agent-paddock.ayar.kullanim"));
export const kullanimAyarYaz = (degisiklik) => setShared("agent-paddock.ayar.kullanim", { ...kullanimAyari(), ...degisiklik });

// Cam açıkken pencere kendi köşesini çizer; Herdr'ın çerçevesi çift kenar yapardı.
const camCercevesi = () => (secimCoz(shared("agent-paddock.tema")).cam ? { frame: "none" } : {});

export function paddockAyarAc() {
  // Küçük pencereye sığar.
  const zoom = settings().zoom ?? 1;
  const { width, height } = globalThis.window.viewport_size();
  const sigdir = (en, pencere) => Math.max(1, Math.min(en, Math.floor(pencere / zoom) - 24));
  openOverlay({ mod: "agent-paddock", kind: "dialog", width: sigdir(680, width), height: sigdir(560, height),
    ...camCercevesi(), props: { parca: "paddock-ayar" } });
}

// Tema penceresi menünün yanında, alta dayalı açılır.
export function temaAc() {
  const zoom = settings().zoom ?? 1;
  const boy = globalThis.window.viewport_size().height;
  // Herdr açılır pencereyi içeriğe göre boylar; alttan hizalamak için boy sabit verilir.
  // 680: Masaüstü/Görsel satırları ve uyarı dahil bütün gövde. Sığmazsa gövde kayar.
  const height = Math.max(1, Math.min(680, Math.floor(boy / zoom) - 24));
  openOverlay({ mod: "agent-paddock", kind: "popup", at: { x: (menuEni() + OLCU.kenar) * zoom, y: boy - (height + 12) * zoom },
    width: 340, height, ...camCercevesi(), props: { parca: "tema-menu", boy: height } });
}

export const MAKINE_SATIR_BOYU = 32;
export const MAKINE_DUGME_BOYU = 36;
// Menü bloğunun alt ve sol payı: kenar 12 + panel dolgusu 8.
export const MENU_ALT_PAYI = 20;
export const etkinMakine = () => spaces().find((s) => s.active)?.machine ?? null;
export const makineAdi = (ad) => ad ?? m("Bu bilgisayar");
export const makineSimgesi = (ad) => ad === null ? "monitor" : "machine";

export function makineListesi(cekirdek) {
  // UI listesindeki geçici makineleri göstermemek için kalıcı çekirdek kaydını kullan.
  const kalici = new Set(cekirdek.filter((x) => !x?.temporary && typeof x?.name === "string" && x.name).map((x) => x.name));
  return [null, ...[...kalici].sort((a, b) => a.localeCompare(b, dil()))];
}

export function makineSec(ad) {
  const alanlar = spaces().filter((s) => (s.machine ?? null) === ad);
  const alan = alanlar.find((s) => s.active) ?? alanlar[0];
  const proje = seciliProje();
  if (proje && !proje.spaceler.includes(alan?.id)) projeSec(null);
  if (alan) run("space.select", { id: alan.id });
  else run("space.new", { machine: ad ?? "" });
  ekranaGit("terminal");
}

let makineMenuNesli = 0;
export function makineMenuAc(cx, once) {
  const nesil = ++makineMenuNesli;
  cx.spawn(async () => {
    let cekirdek = [];
    let hata = null;
    try {
      const sonuc = await hc(["machine", "ls", "--json"]);
      if (sonuc.code !== 0) throw new Error(m("Makine listesi okunamadı."));
      cekirdek = JSON.parse(sonuc.stdout).machines;
      if (!Array.isArray(cekirdek)) throw new Error(m("Makine listesi okunamadı."));
    } catch {
      hata = m("Makineler okunamadı. Menüyü yeniden aç.");
    }
    if (nesil !== makineMenuNesli) return;
    const adlar = makineListesi(Array.isArray(cekirdek) ? cekirdek : []);
    const zoom = settings().zoom ?? 1;
    const boy = globalThis.window.viewport_size().height;
    const alt = MENU_ALT_PAYI + MAKINE_DUGME_BOYU + 4;
    const icerik = (adlar.length + 2) * MAKINE_SATIR_BOYU + 27 + (hata ? 40 : 0);
    const height = Math.max(1, Math.min(320, icerik, Math.floor(boy / zoom) - alt - 4));
    once?.();
    openOverlay({ mod: "agent-paddock", kind: "popup", frame: "none",
      at: { x: MENU_ALT_PAYI * zoom, y: Math.max(0, boy - (alt + height) * zoom) },
      width: 220, height, props: { parca: "makine-menu", boy: height, adlar, hata } });
  });
}

/** Sol menünün alt grubu; aramada da aynı liste. [kimlik, ad, simge, aç] */
export const MENU_ALT = [
  ["herdr-ayar", "Herdr ayarları", "gear", () => run("app.settings", { section: "look" })],
  ["paddock-ayar", "Paddock ayarları", "sliders", paddockAyarAc],
  ["tema", "Tema", "palette", temaAc],
  ["makineler", "Makineler", "machine", makineMenuAc],
];
