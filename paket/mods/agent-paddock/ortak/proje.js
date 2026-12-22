// Proje = klasör. Liste: açık space klasörleri ile elle eklenenlerin birleşimi.
import { m } from "../cekirdek/dil.js";
import { spaces, panes, agents, machines, layout, run, shared, setShared, window, openOverlay, terminals, settings, home, appHome, readTextFile, writeTextFile } from "herdr";
import { alanGozle, alanKlasoru, ilkTerminaller } from "../cekirdek/alan-klasoru.js";
import { yolAnahtari } from "../cekirdek/yol.js";
import { altTerminaller } from "../cekirdek/alt.js";
import { OLCU, TEMA } from "./tema.js";
import { secimCoz } from "../cekirdek/temalar.js";
import { secimBellegi, temaYazari } from "../cekirdek/tema-yazim.js";

export const EKRANLAR = [
  ["genel", "Genel bakış", "home"],
  ["gorevler", "Görevler", "board"],
  ["terminal", "Terminal", "term"],
  ["kullanim", "Kullanım", "use"],
  ["ofis", "Ofis", "office"],
];

export const klasorAdi = (yol) => yol.split(/[\\/]/).filter(Boolean).pop() ?? yol;
// Proje eklerken ad verilmişse o görünür.
export const projeAdi = (yol) => shared("agent-paddock.adlar")?.[anahtarYol(yol)] || klasorAdi(yol);
export const platform = () => window()?.platform ?? "macos";
export const anahtarYol = (yol) => yolAnahtari(yol, platform());

export const ALAN_KLASORLERI = "agent-paddock.alanKlasorleri";

/** Uzak alanları olduğu gibi, yerel alanları güncel proje klasörüyle döndürür. */
export function guncelSpaceler(alanlar = spaces()) {
  const kayit = shared(ALAN_KLASORLERI) ?? {};
  const ilk = ilkTerminaller(panes());
  const ortam = { kayitli: kayitli(), ev: home(), platform: platform() };
  return alanlar.map((s) => {
    if (s.machine) return s;
    const bulunan = Object.hasOwn(kayit, s.id) ? kayit[s.id] : null;
    if (bulunan) return { ...s, ...bulunan };
    const gozlem = alanGozle(s, ilk.get(s.tabs[0]?.id));
    return { ...s, folder: alanKlasoru({ ...gozlem, ...ortam }), branch: gozlem.branch };
  });
}

export const yerelSpaceler = () => guncelSpaceler(spaces().filter((s) => !s.machine));

export function projeler() {
  const liste = new Map();
  const ekle = (yol) => {
    const k = anahtarYol(yol);
    if (!liste.has(k)) liste.set(k, { yol, ad: projeAdi(yol), dal: null, spaceler: [] });
    return liste.get(k);
  };
  for (const s of yerelSpaceler()) {
    if (!s.folder) continue;
    const p = ekle(s.folder);
    p.spaceler.push(s.id);
    p.dal ??= s.branch;
  }
  for (const yol of shared("agent-paddock.projeler") ?? []) ekle(yol);
  return [...liste.values()];
}

export function projeBul(yol) {
  const k = anahtarYol(yol);
  return projeler().find((p) => anahtarYol(p.yol) === k) ?? null;
}

/** "loading" | "ready" | "unavailable": bu bilgisayarın space listesi. */
export const listeDurumu = () => machines().find((x) => x.name === null)?.layout ?? "ready";

/** Seçili proje; null = tüm projeler. Liste yüklenirken, erişilemezken ya da proje
 *  listeden düştüğünde seçim korunur, ad yoldan üretilir. */
export function seciliProje() {
  const yol = shared("agent-paddock.proje");
  return yol ? (projeBul(yol) ?? { yol, ad: projeAdi(yol), dal: null, spaceler: [] }) : null;
}

/** Her seçim isteği yeni kimlik alır; geride kalan iş seçimi değiştirmez. */
export function yeniKimlik() {
  const kimlik = (shared("agent-paddock.kimlik") ?? 0) + 1;
  setShared("agent-paddock.kimlik", kimlik);
  return kimlik;
}
const guncel = (kimlik) => shared("agent-paddock.kimlik") === kimlik;

const kayitli = () => shared("agent-paddock.projeler") ?? [];
export function projeKaydet(yol) {
  const k = anahtarYol(yol);
  if (!kayitli().some((y) => anahtarYol(y) === k)) setShared("agent-paddock.projeler", [...kayitli(), yol]);
}

/** Terminal gövdesi: "main" (etkin sekme) | "terminal-bos". */
export function govdeSec(govde) {
  if (yiginda("terminal-govde") !== govde) run("layout.select", { stack: "terminal-govde", child: govde });
}

/** Yanlış terminal bir an bile görünmesin: önce boş hal, sonra space; "main"i "ust" açar. */
export function spaceSec(id) {
  govdeSec("terminal-bos");
  run("space.select", { id });
}

/** Yalnızca seçimi yazar, terminal açmaz. Projenin space'i varsa etkinleştirir. */
export function projeSec(yol) {
  yeniKimlik();
  const etkin = spaces().find((s) => s.active);
  const proje = yol ? projeBul(yol) : null;
  const uyuyor = yol ? Boolean(proje?.spaceler.includes(etkin?.id)) : Boolean(etkin && !etkin.machine);
  if (!uyuyor) govdeSec("terminal-bos");
  setShared("agent-paddock.proje", yol);
  if (!uyuyor && proje?.spaceler.length) run("space.select", { id: proje.spaceler[0] });
}

/** Bu terminallerle birlikte kapanacak, bölmesi olmayan alt ajanlar. */
export const yardimcilar = (kapananlar) => altTerminaller(terminals(), kapananlar, panes().map((p) => p.terminal).filter(Boolean));

/** Kapatılacakların tek listesi: space kimlikleri, terminal ve yardımcı sayısı, değişim imzası. */
export function kapatmaHedefi(yol) {
  const k = anahtarYol(yol);
  const uyan = yerelSpaceler().filter((s) => s.folder && anahtarYol(s.folder) === k);
  const sekmeler = new Set(uyan.flatMap((s) => s.tabs.map((t) => t.id)));
  const terminaller = panes().filter((p) => p.terminal && sekmeler.has(p.tab)).map((p) => p.terminal);
  const spaceler = uyan.map((s) => s.id);
  const alt = yardimcilar(terminaller).map((t) => t.address);
  return { yol, spaceler, terminal: terminaller.length, yardimci: alt.length, imza: [...spaceler, ...terminaller, ...alt].sort().join() };
}

/** Bu klasör, istek (kimlik) verildikten sonra kapatıldı mı? */
export const kapatildiMi = (yol, kimlik) => (shared("agent-paddock.kapanan")?.[anahtarYol(yol)] ?? 0) > kimlik;

/** Projenin bütün yerel terminallerini kapatır, listeden çıkarır, bekleyen açmayı iptal eder. */
export function projeKapat({ yol, spaceler }) {
  const k = anahtarYol(yol);
  setShared("agent-paddock.kapanan", { ...shared("agent-paddock.kapanan"), [k]: yeniKimlik() });
  const secili = shared("agent-paddock.proje");
  if (secili && anahtarYol(secili) === k) setShared("agent-paddock.proje", null);
  setShared("agent-paddock.projeler", kayitli().filter((y) => anahtarYol(y) !== k));
  if (spaces().some((s) => s.active && spaceler.includes(s.id))) govdeSec("terminal-bos");
  for (const id of spaceler) run("space.close", { id, confirmed: true });
}

export const yeniProjeAc = () =>
  openOverlay({ mod: "agent-paddock", kind: "dialog", modal: true, width: 600, height: 0.76, frame: "none", props: { parca: "yeni-proje" } });

/** 860 px ve altında menü simgelere iner. */
export const darMi = () => globalThis.window.viewport_size().width / (settings().zoom ?? 1) <= 860;
export const menuEni = () => (darMi() ? OLCU.darMenu : OLCU.menu);

export function projeMenuAc() {
  // Satır 48 px; "Tüm projeler", ayraç, "Yeni proje ekle" ve iç boşluklar.
  const yukseklik = Math.min(480, Math.max(1, projeler().length) * 48 + 48 + 17 + 44 + 18);
  openOverlay({ mod: "agent-paddock", kind: "popup", at: { x: menuEni() + OLCU.kenar, y: OLCU.ust - OLCU.kenar + 4 }, width: 360, height: yukseklik,
    ...(secimCoz(shared(TEMA)).cam && { frame: "none" }), props: { parca: "proje-menu" } });
}

export const ajanMenusuAc = () =>
  openOverlay({ mod: "agent-paddock", kind: "popup", width: 260, height: 320,
    ...(secimCoz(shared(TEMA)).cam && { frame: "none" }), props: { parca: "baslat-menu" } });

export function yerelAjanlar() {
  const yerel = new Set(yerelSpaceler().map((s) => s.id));
  return agents().filter((a) => yerel.has(a.space));
}
export const projeAjanlari = (proje) => agents().filter((a) => proje.spaceler.includes(a.space));
/** Seçili projenin (yoksa hepsinin) seni bekleyen ajanları. */
export function bekleyenler() {
  const p = seciliProje();
  return (p ? projeAjanlari(p) : yerelAjanlar()).filter((a) => a.status === "blocked");
}

const dugum = (n, id) => (n?.id === id ? n : (n?.children ?? []).map((c) => dugum(c, id)).find(Boolean));
export const yiginda = (id) => dugum(layout(), id)?.active ?? null;
export const duzendekiEkran = () => yiginda("ekranlar");
// Düzen esas alınır: ekran menü dışından (layout.select) da değişebilir.
export const etkinEkran = () => duzendekiEkran() ?? shared("agent-paddock.ekran") ?? "genel";
export function ekranaGit(ekran) {
  run("layout.select", { stack: "ekranlar", child: ekran });
  setShared("agent-paddock.ekran", ekran);
}

export const TEMA_ISTEK = "agent-paddock.temaIstek";
export const TEMA_HATA = "agent-paddock.temaHata";
const TEMA_KAYIT = "agent-paddock.temaKayit";
const TEMA_ISLENEN = "agent-paddock.temaIslenen";

const bellek = secimBellegi(() => secimCoz(shared(TEMA)), (secim) => setShared(TEMA, secim));
export const temaSecimi = () => bellek.al();

const duzenDosyasi = () => `${appHome()}/layouts/agent-paddock.json`;
const yazar = temaYazari({
  oku: () => readTextFile(duzenDosyasi()),
  yaz: (metin, beklenen) => writeTextFile(duzenDosyasi(), metin, beklenen),
  secim: temaSecimi,
  acik: () => layout(),
  // Kurucu yazar; yoksa (deneme kopyası) açılışta dosyaya dokunulmaz.
  paket: async () => (await readTextFile(`${appHome()}/mods/agent-paddock/paket-ozeti.txt`))?.trim() || null,
  sonKayit: () => shared(TEMA_KAYIT) ?? null,
  kayitYaz: (kayit) => setShared(TEMA_KAYIT, kayit),
});

/** Seçili temayı düzen dosyasına yazar. Yalnız menü çağırır: tek yazar. Agent Paddock düzeni açık
 *  değilse ya da dosya zaten uyuyorsa bir şey yazmaz. */
export async function temaUygula() {
  if (shared("layout") !== "agent-paddock") return;
  // Yeni bir seçim yoksa bu açılıştaki kendiliğinden uygulamadır: elle düzenlenmiş dosya korunur.
  const istek = shared(TEMA_ISTEK) ?? null;
  const acilis = istek === (shared(TEMA_ISLENEN) ?? null);
  setShared(TEMA_ISLENEN, istek);
  try {
    await yazar({ acilis });
    setShared(TEMA_HATA, null);
  } catch (e) {
    setShared(TEMA_HATA, `${m("Tema uygulanamadı.")} ${e?.message ?? e}`);
  }
}

export function temaSec(degisiklik) {
  bellek.sec(degisiklik);
  setShared(TEMA_ISTEK, yeniKimlik());
}

/** Kullanıcı istediğinde: gerekirse space açar, projeyi listeye ekler ve seçer.
 *  İstek geride kaldıysa seçime dokunmaz ve false döner. */
export async function projeAc(cx, yol, kimlik) {
  const k = anahtarYol(yol);
  // Aynı klasörde birden çok space varsa etkin olan korunur.
  const bul = () => {
    const uyan = yerelSpaceler().filter((s) => s.folder && anahtarYol(s.folder) === k);
    return uyan.find((s) => s.active) ?? uyan[0];
  };
  const bekle = async (kosul) => {
    for (let i = 0; i < 50 && !kosul(); i++) await cx.sleep(200);
    return kosul();
  };
  if (kapatildiMi(yol, kimlik)) return false;
  if (!bul()) {
    run("space.new", { folder: yol, machine: "", focus: false });
    const geldi = await bekle(() => kapatildiMi(yol, kimlik) || Boolean(bul()));
    if (!geldi) throw new Error(m("Klasör hazır ama space açılamadı. Yeniden dene; yalnızca açma adımı çalışır."));
  }
  // Beklerken proje kapatıldıysa kayıt ve seçim yapılmaz; açılan space'e dokunulmaz.
  if (kapatildiMi(yol, kimlik)) return false;
  projeKaydet(yol);
  if (!guncel(kimlik)) return false;
  if (!bul().active) govdeSec("terminal-bos");
  setShared("agent-paddock.proje", yol);
  if (!bul().active) run("space.select", { id: bul().id });
  const etkin = await bekle(() => !guncel(kimlik) || Boolean(bul()?.active));
  if (!guncel(kimlik)) return false;
  if (!etkin) throw new Error(m("Space açıldı ama etkinleştirilemedi. Projeyi yeniden seç."));
  return true;
}
