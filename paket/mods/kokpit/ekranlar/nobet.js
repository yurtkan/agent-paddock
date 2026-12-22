// "ust" parçasının arka plan işleri: seçimi, ekranı ve terminal gövdesini dışarıdan
// gelen değişikliklerle eşitler, yeni proje isteğini (kokpit.indirme) yürütür.
// Kendiliğinden terminal açmaz.
import { exec, spaces, run, shared, setShared, notify, window } from "herdr";
import {
  EKRANLAR, ekranaGit, projeSec, projeAc, projeBul, projeKaydet, seciliProje, listeDurumu, anahtarYol, duzendekiEkran, yeniKimlik, govdeSec, spaceSec, kapatildiMi,
} from "../ortak/proje.js";

import { sonSecim } from "../cekirdek/hiz.js";

export const surenler = ["istek", "suruyor", "aciliyor"];

export default class Nobet {
  basla(cx) {
    // Önceki çalışmadan "sürüyor" kalan iş bir daha ilerlemez.
    const is = shared("kokpit.indirme");
    if (surenler.includes(is?.durum)) this.yaz({ durum: "hata", hata: "İşlem yarıda kaldı. Klasörü denetleyip yeniden dene." });
    setShared("kokpit.pencere", null);
    this.geriYuklenecek = { ekran: shared("kokpit.ekran"), yol: shared("kokpit.proje"),
      kimlik: shared("kokpit.kimlik"), ekranYuklendi: false };
    cx.timer.after(0, (cx) => this.tik(cx));
    cx.timer.every(1000, (cx) => this.tik(cx));
  }

  yaz(alanlar) { setShared("kokpit.indirme", { ...shared("kokpit.indirme"), ...alanlar }); }

  tik(cx) {
    if (this.geriYuklenecek && duzendekiEkran()) {
      const kayit = this.geriYuklenecek;
      const durum = listeDurumu();
      const son = sonSecim(kayit.ekran, kayit.yol, EKRANLAR.map(([id]) => id), kayit.yol && projeBul(kayit.yol));
      if (!kayit.ekranYuklendi) {
        kayit.ekranYuklendi = true;
        if (shared("kokpit.ekran") === kayit.ekran && duzendekiEkran() !== son.ekran) ekranaGit(son.ekran);
      }
      if (durum === "loading" && shared("kokpit.kimlik") === kayit.kimlik) return;
      this.geriYuklenecek = null;
      if (shared("kokpit.kimlik") === kayit.kimlik && (durum === "ready" || son.yol)) projeSec(son.yol);
      return;
    }
    // Pencere görünmezken ekran eşitlemesi yok, yalnızca bekleyen işler yürür.
    if (window()?.visible !== false) {
      const ekran = duzendekiEkran();
      if (ekran && ekran !== shared("kokpit.ekran")) setShared("kokpit.ekran", ekran);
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
    if (!this.calisiyor && shared("kokpit.indirme")?.durum === "istek") this.yurut(cx);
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
    this.degisim = { onceki, etkin, kimlik: shared("kokpit.kimlik") };
    return true;
  }

  // Dışarıdan değişim: seçili proje varsa yeni space'in projesine geçer;
  // "Tüm projeler" olduğu gibi kalır.
  uygula() {
    const degisim = this.degisim;
    if (!degisim) return;
    this.degisim = null;
    const { onceki, etkin, kimlik } = degisim;
    // Ertelenirken yeni bir seçim yapıldıysa ya da etkin space yine değiştiyse geçersiz.
    if (shared("kokpit.kimlik") !== kimlik || spaces().find((s) => s.active)?.id !== etkin.id) return;
    // Önceki space kapandıysa seçim korunur.
    if (onceki !== null && !spaces().some((s) => s.id === onceki)) return;
    const secili = shared("kokpit.proje");
    if (etkin.folder && !etkin.machine && secili && anahtarYol(secili) === anahtarYol(etkin.folder)) return;
    // Geride kalan işler seçimi geri alamaz. Hiç space yokken açılan, kendi açma işimiz olabilir.
    if (onceki !== null) yeniKimlik();
    if (etkin.machine || !etkin.folder || !secili) return;
    const proje = projeBul(etkin.folder);
    if (proje) setShared("kokpit.proje", proje.yol);
  }

  // Terminal ekranında başka projenin ya da uzak makinenin terminali görünmesin.
  // Seçim değişmek üzereyken "main" açılmaz.
  gereken() {
    const etkin = spaces().find((s) => s.active);
    // Uzak terminal, yerel liste henüz hazır değilken de gösterilmez.
    if (listeDurumu() !== "ready") return etkin?.machine ? { govde: "terminal-bos" } : null;
    const secili = seciliProje();
    const uyuyor = secili ? secili.spaceler.includes(etkin?.id) : Boolean(etkin && !etkin.machine);
    if (uyuyor) return this.degisim ? null : { govde: "main" };
    return { govde: "terminal-bos", space: this.degisim ? undefined : secili?.spaceler[0] };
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
      throw new Error(`git çalıştırılamadı. Git'in kurulu olduğunu denetle. (${e?.message ?? e})`);
    }
    if (r.code === 0) return;
    const satirlar = r.stderr.split("\n").filter((s) => s.trim());
    const nedenler = satirlar.filter((s) => /^(fatal|error):/.test(s));
    const neden = (nedenler.length ? nedenler : satirlar).slice(-3).join("\n") || `git ${r.code} koduyla bitti.`;
    throw new Error(`${neden}\nAdresi, klasörü ve erişim iznini denetleyip yeniden dene.`);
  }

  yurut(cx) {
    this.calisiyor = true;
    const { tur, adres, hedef, hazir, kimlik } = shared("kokpit.indirme");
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
        if (kapatildiMi(hedef, kimlik)) setShared("kokpit.indirme", null);
        else {
          this.yaz({ durum: "bitti" });
          if (!shared("kokpit.pencere")) notify({ title: "Proje hazır", body: hedef, level: "success" });
        }
      } catch (e) {
        const hata = String(e?.message ?? e);
        this.yaz({ durum: "hata", hata });
        if (!shared("kokpit.pencere")) notify({ title: "Proje eklenemedi", body: hata, level: "error" });
      }
      this.calisiyor = false;
    });
  }
}
