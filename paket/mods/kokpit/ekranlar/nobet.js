// "ust" parçasının arka plan işleri: seçimi ve ekranı dışarıdan gelen değişikliklerle
// eşitler, yeni proje isteğini
// (kokpit.indirme) ve space'i olmayan projeyi açmayı (kokpit.acilacak) yürütür.
import { exec, spaces, shared, setShared, notify, window } from "herdr";
import { projeAc, projeBul, anahtarYol, duzendekiEkran, yeniKimlik } from "../ortak/proje.js";

export const surenler = ["istek", "suruyor", "aciliyor"];

export default class Nobet {
  basla(cx) {
    this.acilan = new Set();
    // Önceki çalışmadan "sürüyor" kalan iş bir daha ilerlemez.
    const is = shared("kokpit.indirme");
    if (surenler.includes(is?.durum)) this.yaz({ durum: "hata", hata: "İşlem yarıda kaldı. Klasörü denetleyip yeniden dene." });
    setShared("kokpit.pencere", null);
    setShared("kokpit.acilacak", null);
    cx.timer.every(1000, (cx) => this.tik(cx));
  }

  yaz(alanlar) { setShared("kokpit.indirme", { ...shared("kokpit.indirme"), ...alanlar }); }

  tik(cx) {
    // Pencere görünmezken eşitleme yok, yalnızca bekleyen işler yürür.
    if (window()?.visible !== false) {
      const ekran = duzendekiEkran();
      if (ekran && ekran !== shared("kokpit.ekran")) setShared("kokpit.ekran", ekran);
    }
    this.baslat(cx);
  }

  // "ust" render'ı: etkin space değişimi anında yakalanır, yazma işi sonraya bırakılır.
  ciz(cx) {
    if (this.karsilastir()) cx.spawn(async (cx) => { await cx.sleep(0); this.uygula(); });
    this.baslat(cx);
  }

  // "ust" render'ından da çağrılır: burada paylaşılan değer yazılmaz, işler cx.spawn ile başlar.
  baslat(cx) {
    if (!this.calisiyor && shared("kokpit.indirme")?.durum === "istek") this.yurut(cx);
    const istek = shared("kokpit.acilacak");
    if (istek && istek.kimlik !== this.islenen) this.ac(cx, istek);
  }

  ac(cx, { yol, kimlik }) {
    this.islenen = kimlik;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      try {
        await projeAc(cx, yol, kimlik, this);
      } catch (e) {
        notify({ title: "Proje açılamadı", body: `${yol}: ${e?.message ?? e} Klasörün durduğunu denetle.`, level: "error" });
      }
      if (shared("kokpit.acilacak")?.kimlik === kimlik) setShared("kokpit.acilacak", null);
    });
  }

  // Yalnızca karşılaştırır. Bizim açma işimizin yol açmadığı bir değişim varsa not eder.
  karsilastir() {
    const etkin = spaces().find((s) => s.active);
    if (!etkin) return false;
    const onceki = this.sonSpace;
    if (onceki === etkin.id) return false;
    this.sonSpace = etkin.id;
    const bizim = this.beklenen === etkin.id || Boolean(etkin.folder && !etkin.machine && this.acilan.has(anahtarYol(etkin.folder)));
    this.beklenen = null;
    if (onceki === undefined || bizim) return false;
    this.degisim = { onceki, etkin };
    return true;
  }

  // Dışarıdan değişim: geride kalan işler seçimi geri alamaz. Seçili proje varsa yeni
  // space'in projesine geçer; "Tüm projeler" olduğu gibi kalır.
  uygula() {
    const degisim = this.degisim;
    if (!degisim) return;
    this.degisim = null;
    const { onceki, etkin } = degisim;
    yeniKimlik();
    if (etkin.machine || !etkin.folder) return;
    // Önceki space kapandıysa seçim korunur.
    if (!spaces().some((s) => s.id === onceki)) return;
    const secili = shared("kokpit.proje");
    if (!secili || anahtarYol(secili) === anahtarYol(etkin.folder)) return;
    const proje = projeBul(etkin.folder);
    if (proje) setShared("kokpit.proje", proje.yol);
  }

  // Açma işi space'i etkinleştirmeden hemen önce çağırır.
  sectim(id) {
    if (id !== this.sonSpace) this.beklenen = id;
  }

  // Açma işi seçimi yazmadan önce: pencere çizilmiyorsa da dış değişim kaçmasın.
  izle() {
    this.karsilastir();
    this.uygula();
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
        await projeAc(cx, hedef, kimlik, this);
        this.yaz({ durum: "bitti" });
        if (!shared("kokpit.pencere")) notify({ title: "Proje hazır", body: hedef, level: "success" });
      } catch (e) {
        const hata = String(e?.message ?? e);
        this.yaz({ durum: "hata", hata });
        if (!shared("kokpit.pencere")) notify({ title: "Proje eklenemedi", body: hata, level: "error" });
      }
      this.calisiyor = false;
    });
  }
}
