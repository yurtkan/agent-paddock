// "ust" parçasının arka plan işleri: seçimi, ekranı ve terminal gövdesini dışarıdan
// gelen değişikliklerle eşitler, yeni proje isteğini (agent-paddock.indirme) yürütür.
// Kendiliğinden terminal açmaz.
import { m } from "../cekirdek/dil.js";
import { exec, machines, spaces, run, shared, setShared, notify, window } from "herdr";
import {
  EKRANLAR, ekranaGit, projeSec, projeAc, projeBul, projeKaydet, seciliProje, listeDurumu, anahtarYol, duzendekiEkran, yeniKimlik, govdeSec, spaceSec, kapatildiMi,
} from "../ortak/proje.js";

import { sonSecim } from "../cekirdek/hiz.js";

export const surenler = ["istek", "suruyor", "aciliyor"];

const SON_UZAK_MAKINE = "agent-paddock.terminalSonUzakMakine";

// Yerel bir proje seçilince veya etkin alan yereldeyse uzak kapsam kullanılmaz.
export function uzakTerminalKapsami(alanlar, makineler, proje, sonMakine = null) {
  const etkin = alanlar.find((s) => s.active);
  const makine = etkin ? etkin.machine : sonMakine;
  if (proje || !makine) return null;
  const durum = makineler.find((x) => x.name === makine)?.layout ?? "unavailable";
  const alan = durum === "ready" ? etkin ?? null : null;
  return {
    makine, durum, alan,
    alanlar: durum === "ready" ? alanlar.filter((s) => s.machine === makine) : [],
  };
}

export function uzakAjanlariSec(kapsam, ajanlar) {
  const kimlikler = new Set(kapsam.alanlar.map((s) => s.id));
  return ajanlar.filter((a) => kimlikler.has(a.space));
}

export function terminalGovdesi({ uzak, etkin, secili, yerelDurum, gecis }) {
  if (uzak) return { govde: uzak.alan ? "main" : "terminal-bos" };
  if (yerelDurum !== "ready") return etkin?.machine ? { govde: "terminal-bos" } : null;
  const uyuyor = secili ? secili.spaceler.includes(etkin?.id) : Boolean(etkin && !etkin.machine);
  if (uyuyor) return gecis ? null : { govde: "main" };
  return { govde: "terminal-bos", space: gecis ? undefined : secili?.spaceler[0] };
}

export const uzakTerminalOku = (proje, alanlar = spaces()) =>
  uzakTerminalKapsami(alanlar, machines(), proje, sessionStorage.getItem(SON_UZAK_MAKINE));

function uzakMakineyiHatirla(etkin) {
  // Bağlantı kesilince etkin alan listeden düşebilir. Yerel alan seçilirse eski uzak makineyi unut.
  if (!etkin) return;
  const onceki = sessionStorage.getItem(SON_UZAK_MAKINE);
  const ad = etkin.machine ?? null;
  if (ad === onceki) return;
  if (ad) sessionStorage.setItem(SON_UZAK_MAKINE, ad);
  else sessionStorage.removeItem(SON_UZAK_MAKINE);
}

export default class Nobet {
  basla(cx) {
    // Önceki çalışmadan "sürüyor" kalan iş bir daha ilerlemez.
    const is = shared("agent-paddock.indirme");
    if (surenler.includes(is?.durum)) this.yaz({ durum: "hata", hata: m("İşlem yarıda kaldı. Klasörü denetleyip yeniden dene.") });
    setShared("agent-paddock.pencere", null);
    this.geriYuklenecek = { ekran: shared("agent-paddock.ekran"), yol: shared("agent-paddock.proje"),
      kimlik: shared("agent-paddock.kimlik"), ekranYuklendi: false };
    cx.timer.after(0, (cx) => this.tik(cx));
    cx.timer.every(1000, (cx) => this.tik(cx));
  }

  yaz(alanlar) { setShared("agent-paddock.indirme", { ...shared("agent-paddock.indirme"), ...alanlar }); }

  tik(cx) {
    if (this.geriYuklenecek && duzendekiEkran()) {
      uzakMakineyiHatirla(spaces().find((s) => s.active));
      const kayit = this.geriYuklenecek;
      const durum = listeDurumu();
      const son = sonSecim(kayit.ekran, kayit.yol, EKRANLAR.map(([id]) => id), kayit.yol && projeBul(kayit.yol));
      if (!kayit.ekranYuklendi) {
        kayit.ekranYuklendi = true;
        if (shared("agent-paddock.ekran") === kayit.ekran && duzendekiEkran() !== son.ekran) ekranaGit(son.ekran);
      }
      if (durum === "loading" && shared("agent-paddock.kimlik") === kayit.kimlik) return;
      this.geriYuklenecek = null;
      if (shared("agent-paddock.kimlik") === kayit.kimlik && (durum === "ready" || son.yol)) projeSec(son.yol);
      return;
    }
    // Pencere görünmezken ekran eşitlemesi yok, yalnızca bekleyen işler yürür.
    if (window()?.visible !== false) {
      const ekran = duzendekiEkran();
      if (ekran && ekran !== shared("agent-paddock.ekran")) setShared("agent-paddock.ekran", ekran);
    }
    this.karsilastir();
    this.uygula();
    this.esitle();
    this.baslat(cx);
  }

  // "ust" render'ı: terminal gövdesi hemen eşleşir, paylaşılan değer yazan işler sonraya kalır.
  ciz(cx) {
    if (this.geriYuklenecek) return;
    const degisti = this.karsilastir();
    const is = this.gereken();
    if (is?.govde) govdeSec(is.govde);
    if (degisti || is?.space) cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.uygula();
      this.esitle();
    });
    this.baslat(cx);
  }

  // "ust" render'ından da çağrılır: burada paylaşılan değer yazılmaz, işler cx.spawn ile başlar.
  baslat(cx) {
    if (!this.calisiyor && shared("agent-paddock.indirme")?.durum === "istek") this.yurut(cx);
  }

  // Yalnızca karşılaştırır: etkin space değiştiyse not eder.
  // sonSpace: undefined = henüz bakılmadı, null = hiç space yok.
  karsilastir() {
    const liste = spaces();
    if (!liste.length) {
      if (listeDurumu() === "ready") this.sonSpace = null;
      return false;
    }
    const etkin = liste.find((s) => s.active);
    if (!etkin) return false;
    const onceki = this.sonSpace;
    if (onceki === etkin.id) return false;
    this.sonSpace = etkin.id;
    if (onceki === undefined) return false;
    this.degisim = { onceki, etkin, kimlik: shared("agent-paddock.kimlik") };
    return true;
  }

  // Dışarıdan değişim: seçili proje varsa yeni space'in projesine geçer;
  // "Tüm projeler" olduğu gibi kalır.
  uygula() {
    const etkinAlan = spaces().find((s) => s.active);
    uzakMakineyiHatirla(etkinAlan);
    const degisim = this.degisim;
    if (!degisim) return;
    this.degisim = null;
    const { onceki, etkin, kimlik } = degisim;
    // Ertelenirken yeni bir seçim yapıldıysa ya da etkin space yine değiştiyse geçersiz.
    if (shared("agent-paddock.kimlik") !== kimlik || etkinAlan?.id !== etkin.id) return;
    // Önceki space kapandıysa seçim korunur.
    if (onceki !== null && !spaces().some((s) => s.id === onceki)) return;
    const secili = shared("agent-paddock.proje");
    if (etkin.folder && !etkin.machine && secili && anahtarYol(secili) === anahtarYol(etkin.folder)) return;
    // Geride kalan işler seçimi geri alamaz. Hiç space yokken açılan, kendi açma işimiz olabilir.
    if (onceki !== null) yeniKimlik();
    if (etkin.machine || !etkin.folder || !secili) return;
    const proje = projeBul(etkin.folder);
    if (proje) setShared("agent-paddock.proje", proje.yol);
  }

  gereken() {
    const alanlar = spaces();
    const secili = seciliProje();
    return terminalGovdesi({
      uzak: uzakTerminalOku(secili, alanlar), etkin: alanlar.find((s) => s.active),
      secili, yerelDurum: listeDurumu(), gecis: Boolean(this.degisim),
    });
  }

  esitle() {
    const secili = seciliProje();
    // Açık terminali olan seçili proje, terminalleri kapanınca da listede kalsın.
    if (secili?.spaceler.length) projeKaydet(secili.yol);
    const is = this.gereken();
    if (is?.space) spaceSec(is.space);
    else if (is) govdeSec(is.govde);
  }

  async git(args) {
    let r;
    try {
      r = await exec("git", args, { timeout: 600000 });
    } catch (e) {
      throw new Error(m("git çalıştırılamadı. Git'in kurulu olduğunu denetle. ({hata})", { hata: e?.message ?? e }));
    }
    if (r.code === 0) return;
    const satirlar = r.stderr.split("\n").filter((s) => s.trim());
    const nedenler = satirlar.filter((s) => /^(fatal|error):/.test(s));
    const neden = (nedenler.length ? nedenler : satirlar).slice(-3).join("\n") || m("git {kod} koduyla bitti.", { kod: r.code });
    throw new Error(`${neden}\n${m("Adresi, klasörü ve erişim iznini denetleyip yeniden dene.")}`);
  }

  yurut(cx) {
    this.calisiyor = true;
    const { tur, adres, hedef, hazir, kimlik } = shared("agent-paddock.indirme");
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      try {
        // Hazır denen klasör silinmiş olabilir: kendisi hâlâ bir depo kökü mü diye bakılır.
        const atla = tur === "klasor" || (hazir && (await exec("git", ["-C", hedef, "rev-parse", "--show-cdup"]).then((r) => r.code === 0 && !r.stdout.trim(), () => false)));
        if (!atla) {
          this.yaz({ durum: "suruyor", hazir: false });
          // "git init" klasör yoksa oluşturur.
          await this.git(tur === "github" ? ["clone", "--", adres, hedef] : ["init", "--", hedef]);
        }
        this.yaz({ durum: "aciliyor", hazir: true });
        await projeAc(cx, hedef, kimlik);
        // Proje bu sırada kapatıldıysa istek sessizce düşer.
        if (kapatildiMi(hedef, kimlik)) setShared("agent-paddock.indirme", null);
        else {
          this.yaz({ durum: "bitti" });
          if (!shared("agent-paddock.pencere")) notify({ title: m("Proje hazır"), body: hedef, level: "success" });
        }
      } catch (e) {
        const hata = String(e?.message ?? e);
        this.yaz({ durum: "hata", hata });
        if (!shared("agent-paddock.pencere")) notify({ title: m("Proje eklenemedi"), body: hata, level: "error" });
      }
      this.calisiyor = false;
    });
  }
}
