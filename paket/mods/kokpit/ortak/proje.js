// Proje = klasör. Liste: açık space klasörleri ile elle eklenenlerin birleşimi.
import { spaces, agents, machines, layout, run, shared, setShared, window } from "herdr";
import { yolAnahtari } from "../cekirdek/yol.js";

export const EKRANLAR = [
  ["genel", "Genel bakış", "home"],
  ["gorevler", "Görevler", "board"],
  ["terminal", "Terminal", "term"],
  ["kullanim", "Kullanım", "use"],
  ["ofis", "Ofis", "office"],
];

export const projeAdi = (yol) => yol.split(/[\\/]/).filter(Boolean).pop() ?? yol;
export const platform = () => window()?.platform ?? "macos";
export const anahtarYol = (yol) => yolAnahtari(yol, platform());

/** Bu bilgisayardaki space'ler (ilk sürümün kapsamı). */
export const yerelSpaceler = () => spaces().filter((s) => !s.machine);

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
  for (const yol of shared("kokpit.projeler") ?? []) ekle(yol);
  return [...liste.values()];
}

export function projeBul(yol) {
  const k = anahtarYol(yol);
  return projeler().find((p) => anahtarYol(p.yol) === k) ?? null;
}

/** "loading" | "ready" | "unavailable": bu bilgisayarın space listesi. */
export const listeDurumu = () => machines().find((m) => m.name === null)?.layout ?? "ready";

/** Seçili proje; null = tüm projeler. Liste yüklenirken, erişilemezken ya da proje
 *  listeden düştüğünde seçim korunur, ad yoldan üretilir. */
export function seciliProje() {
  const yol = shared("kokpit.proje");
  return yol ? (projeBul(yol) ?? { yol, ad: projeAdi(yol), dal: null, spaceler: [] }) : null;
}

/** Her seçim isteği yeni kimlik alır; geride kalan iş seçimi değiştirmez. */
export function yeniKimlik() {
  const kimlik = (shared("kokpit.kimlik") ?? 0) + 1;
  setShared("kokpit.kimlik", kimlik);
  return kimlik;
}
const guncel = (kimlik) => shared("kokpit.kimlik") === kimlik;

/** Seçimi "ust" yürütür: space açık ve etkin olunca yazılır. */
export function projeSec(yol) {
  const kimlik = yeniKimlik();
  if (yol) return setShared("kokpit.acilacak", { yol, kimlik });
  setShared("kokpit.acilacak", null);
  setShared("kokpit.proje", null);
}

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
export const duzendekiEkran = () => dugum(layout(), "ekranlar")?.active ?? null;
// Düzen esas alınır: ekran menü dışından (layout.select) da değişebilir.
export const etkinEkran = () => duzendekiEkran() ?? shared("kokpit.ekran") ?? "genel";
export function ekranaGit(ekran) {
  run("layout.select", { stack: "ekranlar", child: ekran });
  setShared("kokpit.ekran", ekran);
}

/** Gerekirse space açar (odağı almadan) ve projeyi listeye ekler. İstek hâlâ güncelse
 *  space'i seçer ve seçimi yazar. "nobet": açılmakta olan klasörler ve etkin space takibi. */
export async function projeAc(cx, yol, kimlik, nobet) {
  const { acilan } = nobet;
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
  // Space yoksa açarız; Herdr başka space göstermiyorsa onu kendisi etkinleştirir.
  if (!bul()) {
    const ilk = !acilan.has(k);
    if (ilk) {
      acilan.add(k);
      run("space.new", { folder: yol, machine: "", focus: false });
    }
    const oldu = await bekle(() => Boolean(bul()));
    if (bul()?.active) nobet.sectim(bul().id);
    if (ilk) acilan.delete(k);
    if (!oldu) throw new Error("Klasör hazır ama space açılamadı. Yeniden dene; yalnızca açma adımı çalışır.");
  }
  const elle = shared("kokpit.projeler") ?? [];
  if (!elle.some((y) => anahtarYol(y) === k)) setShared("kokpit.projeler", [...elle, yol]);
  nobet.izle();
  if (!guncel(kimlik)) return;
  if (!bul().active) {
    nobet.sectim(bul().id);
    run("space.select", { id: bul().id });
  }
  const etkin = await bekle(() => !guncel(kimlik) || Boolean(bul()?.active));
  if (!guncel(kimlik)) return;
  if (!etkin) throw new Error("Space açıldı ama etkinleştirilemedi. Projeyi yeniden seç.");
  setShared("kokpit.proje", yol);
}
