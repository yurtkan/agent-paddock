// Genel bakışın saf hesapları: bekleyenler, ajan sınıflama, dağılım, git çıktısı.
import { m } from "./dil.js";
import { sure } from "./sure.js";

export const ARACLAR = ["claude", "codex", "agy"];
export const DURUMLAR = ["blocked", "working", "done", "idle"];

export function programAraci(program) {
  const ad = program?.key ?? "";
  if (ad.startsWith("claude")) return "claude";
  if (ad.startsWith("codex")) return "codex";
  return ad === "agy" || ad.startsWith("antigravity") ? "agy" : null;
}

export const acikGorevler = (kayitlar) => kayitlar.filter((k) => k.gorev.asama !== "bitti");

/** agents() ile bölmesiz alt ajanlar (terminals() + parent zinciri), her adres bir kez.
 *  bolmeler: adres → space. Alt ajanın space'i ilk yerleşik atasınınkidir; "ac" açılacak terminaldir. */
export function tumAjanlar(ajanlar, terminaller, bolmeler) {
  const kayit = new Map(terminaller.map((t) => [t.address, t]));
  const liste = new Map(ajanlar.map((a) => [a.address, { ...a, parent: kayit.get(a.address)?.parent, ac: a.address }]));
  const yerli = new Map([...bolmeler, ...ajanlar.map((a) => [a.address, a.space])]);
  for (const t of terminaller) {
    if (t.state !== "live" || !t.status || liste.has(t.address)) continue;
    let ac = t.address;
    for (const gorulen = new Set(); ac && !yerli.has(ac) && !gorulen.has(ac); ac = kayit.get(ac)?.parent) gorulen.add(ac);
    if (!yerli.has(ac)) continue;
    liste.set(t.address, {
      address: t.address, status: t.status, program: t.program, space: yerli.get(ac),
      since: t.status_ms ?? null, pane_name: t.name, parent: t.parent, ac,
    });
  }
  return [...liste.values()];
}

/** Ajan bu projede mi? spaceler: projenin space kimlikleri. Bütün ekranlar bunu kullanır. */
export const projede = (ajan, spaceler) => Boolean(spaceler?.includes(ajan.space));

/** Sorulu görevler ve soranı olmadıkları blocked ajanlar. projeSpaceleri: yol → space kimlikleri. */
export function bekleyenListesi(kayitlar, ajanlar, projeSpaceleri) {
  const sorular = kayitlar.filter((k) => k.gorev.soru).sort((a, b) => a.gorev.soru.zaman - b.gorev.soru.zaman);
  const soran = (ajan) => sorular.some((k) =>
    (k.gorev.soru.ajan ?? k.gorev.yazanAjan) === ajan.address && projede(ajan, projeSpaceleri.get(k.yol)));
  return [
    ...sorular.map((k) => ({ tur: "soru", ...k })),
    ...ajanlar.filter((a) => a.status === "blocked" && !soran(a)).map((ajan) => ({ tur: "ajan", ajan })),
  ];
}

/** Açık görev başına { yol, gorev, yazan, denetleyen, yonetici }. Başka projenin ajanı sayılmaz.
 *  Yönetici: yazanı (yoksa denetleyeni) başlatan ajan. */
export function semaSatirlari(kayitlar, ajanlar, projeSpaceleri) {
  return acikGorevler(kayitlar).map(({ yol, gorev }) => {
    const bul = (adres) => (adres
      ? ajanlar.find((a) => a.address === adres && projede(a, projeSpaceleri.get(yol))) ?? null : null);
    const yazan = bul(gorev.yazanAjan);
    const denetleyen = bul(gorev.denetleyenAjan);
    return { yol, gorev, yazan, denetleyen, yonetici: bul(yazan?.parent) ?? bul(denetleyen?.parent) };
  });
}

export const bekleme = (ms) => (Math.round(ms / 60_000) < 1 ? m("az önce") : m("{sure} bekliyor", { sure: sure(ms) }));

/** Araç satırları × durum sütunları. Tanınmayan programlar yalnızca varsa "diger" satırında. */
export function ajanTablosu(ajanlar) {
  const satir = (arac) => ({ arac, hucreler: Object.fromEntries(DURUMLAR.map((d) => [d, []])) });
  const satirlar = new Map([...ARACLAR, "diger"].map((a) => [a, satir(a)]));
  for (const ajan of ajanlar) {
    const hucreler = satirlar.get(programAraci(ajan.program) ?? "diger").hucreler;
    (hucreler[ajan.status] ?? hucreler.idle).push(ajan);
  }
  return [...satirlar.values()].filter((s) => s.arac !== "diger" || DURUMLAR.some((d) => s.hucreler[d].length));
}

/** Şemada hiçbir düğümde görünmeyen ajanlar. */
export function baglisizAjanlar(satirlar, ajanlar) {
  const bagli = new Set(satirlar.flatMap((s) => [s.yazan, s.denetleyen, s.yonetici]).map((a) => a?.address));
  return ajanlar.filter((a) => !bagli.has(a.address));
}

/** Açık görevlerin yazan araca göre payı; yazanı seçilmemiş görevler sayılmaz. */
export function yazanDagilimi(kayitlar) {
  const acik = acikGorevler(kayitlar);
  const sayilar = ARACLAR.map((arac) => [arac, acik.filter((k) => k.gorev.yazan?.arac === arac).length]);
  const toplam = sayilar.reduce((t, [, sayi]) => t + sayi, 0);
  return sayilar.filter(([, sayi]) => sayi).map(([arac, sayi]) => ({ arac, sayi, oran: sayi / toplam }));
}

// Proje klasörüyle sınırlı; .herdr sayılmaz.
export const GIT_DURUM = ["status", "--porcelain", "-b", "--untracked-files=all", "--", ".", ":(exclude).herdr"];
export const GIT_LOG = ["log", "-1", "--format=%ct%x09%s", "--", "."];
export const commitYok = (durum) => /^## (No commits yet|Initial commit) on /.test(durum);

/** Komut başarısızsa: null = depo ya da git yok (satır gizli), { hata } = "Git okunamadı". */
export const gitHatasi = (metin, kod) =>
  (kod === 127 || /not a git repository|os error 2\b|command not found|program not found/i.test(metin) ? null : { hata: true });

/** yol ya da üst klasörlerinden birinde .git var mı? oku: readTextFile (yoksa null). Klasör okunamaz
 *  hatası da "var" demektir. */
export async function depoVar(yol, oku) {
  const varMi = (p) => oku(p).then((metin) => metin !== null, () => true);
  let klasor = yol.replace(/[\\/]+$/, "");
  while (klasor) {
    if (await varMi(`${klasor}/.git/HEAD`) || await varMi(`${klasor}/.git`)) return true;
    klasor = klasor.slice(0, Math.max(0, klasor.lastIndexOf("/"), klasor.lastIndexOf("\\"))).replace(/[\\/]+$/, "");
  }
  return false;
}

/** Hata metni İngilizce gelsin diye yerel ayar sabitlenir. exec ortam değişkeni alamaz; Windows'ta
 *  env yoktur, Git for Windows çeviri içermez. */
export const gitKomutu = (platform, args) => (platform === "windows"
  ? ["git", args] : ["env", ["LC_ALL=C", "LANGUAGE=C", "git", ...args]]);

/** Listeden çıkan projelerin önbelleğini siler; komutu süren kayıt bitene kadar kalır. */
export function gitTemizle(onbellek, yollar) {
  for (const [yol, kayit] of onbellek) if (!yollar.includes(yol) && !kayit.okunuyor) onbellek.delete(yol);
}

/** durum: `git status --porcelain -b` çıktısı; log: `git log -1 --format=%ct%x09%s` çıktısı veya "". */
export function gitCoz(durum, log) {
  const satirlar = durum.split(/\r?\n/).filter(Boolean);
  const bas = satirlar.find((s) => s.startsWith("## "))?.slice(3) ?? "";
  const dal = bas.startsWith("HEAD (") ? null
    : bas.replace(/^(No commits yet on|Initial commit on) /, "").split("...")[0] || null;
  const [saniye, ...ileti] = log.trim().split("\t");
  return {
    dal,
    degisen: satirlar.filter((s) => !s.startsWith("## ")).length,
    commit: ileti.length ? { zaman: Number(saniye) * 1000, ileti: ileti.join("\t") } : null,
  };
}
