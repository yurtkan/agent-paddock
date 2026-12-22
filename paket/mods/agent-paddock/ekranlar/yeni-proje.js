// Yeni proje penceresi (openOverlay dialog): klasör aç, GitHub'dan indir, boş proje.
// Pencere kapanınca iş kaybolmasın diye yalnızca isteği yazar; işi "ust" (nobet.js) yürütür.
import { m } from "../cekirdek/dil.js";
import { randomUUID } from "crypto";
import { div } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input } from "gpui-base";
import { exec, home, notify, pickFolder, closeOverlay, readTextFile, shared, setShared, checking, writeTextFile } from "herdr";
import { renk } from "../ortak/tema.js";
import { dugme, anahtar, baslik, ikon, mesaj, iskelet, camPencere, camAlan, hap, kose } from "../ortak/parcalar.js";
import { klasorAdi, platform, anahtarYol, yeniKimlik } from "../ortak/proje.js";
import { mutlakMi } from "../cekirdek/yol.js";
import { bosPano, yaz } from "../cekirdek/pano.js";
import { surenler } from "./nobet.js";

const HAZIRLIK = "agent-paddock.yeniProjeHazirlik";
const KAYNAKLAR = [["klasor", "Klasör aç"], ["github", "GitHub'dan indir"], ["bos", "Boş proje"]];
const tamYol = (yol) => yol.trim().replace(/^~(?=$|[\\/])/, home());
const depoAdi = (adres) => klasorAdi(adres.trim().replace(/[\\/]+$/, "").replace(/\.git$/, "")).split(":").pop();

export default class YeniProje {
  constructor(_view, props) {
    this.p = props;
    this.kaynak = "klasor";
    this.hata = null;
    this.pano = true;
  }

  get is() { return shared("agent-paddock.indirme") ?? null; }
  get hazirlaniyor() { return Boolean(sessionStorage.getItem(HAZIRLIK)); }
  get mesgul() { return this.hazirlaniyor || surenler.includes(this.is?.durum); }

  init(cx) {
    this.adres = InputState.new({ placeholder: m("https://github.com/kullanici/proje") });
    this.hedef = InputState.new({ placeholder: m("~/Dev/yeni-proje") });
    this.klasor = InputState.new({ placeholder: m("~/Dev/yeni-proje") });
    this.yol = InputState.new({ placeholder: m("~/Dev/yeni-proje") });
    this.ad = InputState.new({ placeholder: "" });
    this.yol.on("submit", (_e, cx) => this.ekle(cx));
    this.ad.on("submit", (_e, cx) => this.ekle(cx));
    // Hedef klasör, kullanıcı elle değiştirmedikçe adresten önerilir.
    this.oneri = "";
    this.adres.on("change", (_e, cx) => {
      if (this.hedef.value() === this.oneri) {
        const ad = depoAdi(this.adres.value());
        this.oneri = ad ? `~/Dev/${ad}` : "";
        this.hedef.set_value(this.oneri);
      }
      cx.notify();
    });
    this.adres.on("submit", (_e, cx) => this.indir(cx));
    this.hedef.on("submit", (_e, cx) => this.indir(cx));
    this.klasor.on("submit", (_e, cx) => this.olustur(cx));
    if (checking()) return;
    setShared("agent-paddock.pencere", this.p.overlay);
    // Süren ya da hatayla biten iş varsa onu göster.
    const is = this.is;
    if (is?.durum === "bitti") setShared("agent-paddock.indirme", null);
    else if (is) {
      if (surenler.includes(is.durum)) this.isKimligi = is.kimlik;
      this.kaynak = is.tur;
      if (is.tur === "github") {
        this.adres.set_value(is.adres);
        this.oneri = is.hedef;
        this.hedef.set_value(is.hedef);
      } else if (is.tur === "bos") this.klasor.set_value(is.hedef);
      else this.yol.set_value(is.hedef);
    }
    cx.timer.every(300, () => {
      if (this.is?.durum === "bitti" && this.is.kimlik === this.isKimligi) {
        setShared("agent-paddock.indirme", null);
        this.kapat();
      }
    });
  }

  close() {
    if (checking()) return;
    this.hazirligiBirak(this.hazirlik);
    if (shared("agent-paddock.pencere") === this.p.overlay) setShared("agent-paddock.pencere", null);
  }

  hazirligiBirak(kimlik) {
    if (kimlik && sessionStorage.getItem(HAZIRLIK) === kimlik) sessionStorage.removeItem(HAZIRLIK);
  }

  kapat() { closeOverlay(this.p.overlay); }

  gerekliYol(girdi) {
    const yol = tamYol(girdi.value());
    if (!mutlakMi(yol, platform())) throw new Error(m("Tam klasör yolu yaz, örneğin ~/Dev/yeni-proje."));
    return yol;
  }

  isteYaz(tur, { adres = "", hedef }) {
    const onceki = this.is;
    // Klasör önceki denemede hazırlandıysa yalnızca açma adımı çalışır.
    const hazir = tur === "klasor" || Boolean(onceki?.hazir && onceki.tur === tur && onceki.adres === adres && anahtarYol(onceki.hedef) === anahtarYol(hedef));
    const kimlik = yeniKimlik();
    setShared("agent-paddock.indirme", { tur, adres, hedef, hazir, kimlik, durum: "istek", hata: null });
    this.isKimligi = kimlik;
  }

  iste(cx, tur, hazirla) {
    if (this.mesgul) return;
    this.hata = null;
    try {
      this.isteYaz(tur, hazirla());
    } catch (e) {
      this.hata = String(e?.message ?? e);
    }
    cx.notify();
  }

  sec(cx) {
    if (this.mesgul) return;
    cx.spawn(async (cx) => {
      try {
        const yol = await pickFolder({ prompt: m("Projeyi aç") });
        if (yol && !this.mesgul && this.kaynak === "klasor") this.yol.set_value(yol);
      } catch (e) {
        this.hata = m("Klasör seçilemedi. Yeniden dene. ({hata})", { hata: e?.message ?? e });
      }
      cx.notify();
    });
  }

  // "Klasör aç": klasör denetlenir, istenirse boş pano dosyası yazılır, sonra açma istenir.
  ekle(cx) {
    if (this.mesgul) return;
    this.hata = null;
    let hedef;
    try {
      hedef = this.gerekliYol(this.yol);
    } catch (e) {
      this.hata = String(e?.message ?? e);
      cx.notify();
      return;
    }
    const ad = this.ad.value().trim();
    const pano = this.pano;
    const kimlik = this.hazirlik = randomUUID();
    sessionStorage.setItem(HAZIRLIK, kimlik);
    const guncel = () => sessionStorage.getItem(HAZIRLIK) === kimlik;
    cx.spawn(async (cx) => {
      try {
        const sonuc = await exec("git", ["-C", hedef, "version"]);
        if (!guncel()) return;
        if (sonuc.code !== 0) throw new Error(m("Klasör bulunamadı. Yolu denetle ya da “Klasör seç”i kullan."));
        if (pano) await this.panoOlustur(hedef, guncel);
        if (!guncel()) return;
        if (ad) setShared("agent-paddock.adlar", { ...shared("agent-paddock.adlar"), [anahtarYol(hedef)]: ad });
        this.isteYaz("klasor", { hedef });
      } catch (e) {
        if (guncel()) this.hata = String(e?.message ?? e);
      } finally {
        this.hazirligiBirak(kimlik);
        cx.notify();
      }
    });
    cx.notify();
  }

  // Var olan panoya dokunulmaz. Yazılamazsa proje yine eklenir.
  async panoOlustur(hedef, guncel) {
    const dosya = `${hedef.replace(/[\\/]+$/, "")}/.herdr/pano.json`;
    try {
      if (await readTextFile(dosya) === null && guncel()) await writeTextFile(dosya, yaz(bosPano()), null);
    } catch (e) {
      if (guncel()) notify({ title: m("Pano dosyası oluşturulamadı"), body: m("İlk görevde oluşur. ({hata})", { hata: e?.message ?? e }), level: "warning" });
    }
  }

  indir(cx) {
    this.iste(cx, "github", () => {
      const adres = this.adres.value().trim();
      if (!adres) throw new Error(m("GitHub adresini yaz."));
      return { adres, hedef: this.gerekliYol(this.hedef) };
    });
  }

  olustur(cx) {
    this.iste(cx, "bos", () => ({ hedef: this.gerekliYol(this.klasor) }));
  }

  alan(etiket, durum) {
    const t = renk();
    return v_flex().gap(4)
      .child(div().text_size(13).text_color(t.muted).child(etiket))
      .child(camAlan(h_flex().h(40).px(12).items_center().rounded(hap(40)).border_1().border_color(t.border).bg(t.sayfa), hap(40))
        .child(Input.new(durum).flex_1().disabled(this.mesgul).text_color(t.foreground)));
  }

  form() {
    const t = renk();
    if (this.kaynak === "github") return v_flex().gap(16)
      .child(this.alan(m("GitHub adresi"), this.adres))
      .child(this.alan(m("Hedef klasör"), this.hedef));
    if (this.kaynak === "bos") return this.alan(m("Oluşturulacak klasör"), this.klasor);
    return v_flex().gap(12)
      .child(h_flex().items_end().gap(8)
        .child(this.alan(m("Klasör yolu"), this.yol).flex_1().min_w_0())
        .child(dugme("yeni-sec", m("Klasör seç"), (cx) => this.sec(cx), { kapali: this.mesgul }).h(40).rounded(hap(40))))
      .child(this.alan(m("Proje adı"), this.ad))
      .child(Button.new("yeni-pano").flex().flex_none().items_center().justify_start().w_full().gap(8).h(28).rounded(kose("cip")).cursor_pointer()
        .border_1().border_color("#00000000").focus((s) => s.border_color(t.odak))
        .accessibility_label(m(this.pano ? "Pano dosyası oluştur, seçili" : "Pano dosyası oluştur, seçili değil"))
        .disabled(this.mesgul)
        .on_click((_e, cx) => { if (!this.mesgul) { this.pano = !this.pano; cx.notify(); } })
        .child(div().flex().flex_none().items_center().justify_center().size(16).rounded(4).border_1()
          .border_color(this.pano ? t.accent : t.muted)
          .when(this.pano, (el) => el.bg(t.accent).child(ikon("ok", 12).text_color(t.accent_foreground))))
        .child(div().child(m("Proje klasöründe pano dosyası oluştur"))));
  }

  render() {
    const t = renk();
    const is = this.is;
    const hata = this.hata ?? (is?.durum === "hata" && is.tur === this.kaynak ? is.hata : null);
    const [etiket, eylem] = {
      klasor: [m("Projeyi ekle"), (cx) => this.ekle(cx)],
      github: [m("İndir ve aç"), (cx) => this.indir(cx)],
      bos: [m("Oluştur ve aç"), (cx) => this.olustur(cx)],
    }[this.kaynak];
    const kutu = camPencere(v_flex().id("yeni-proje").max_h_full().min_h(0).p(16).gap(16).rounded(kose("panel"))
      .border_1().border_color(t.border).bg(t.popover).text_size(14).text_color(t.foreground)
      .child(baslik(m("Yeni proje ekle")))
      .child(anahtar("kaynak", KAYNAKLAR.map(([k, ad]) => [k, m(ad)]), this.kaynak, (k, cx) => {
        if (this.mesgul) return;
        this.kaynak = k;
        this.hata = null;
        cx.notify();
      }, { sola: true }))
      .child(v_flex().id("yeni-govde").flex_shrink(1).min_h(0).gap(12).overflow_y_scroll()
        .child(this.form())
        .when(this.mesgul && this.kaynak !== "klasor", (el) => el.child(iskelet()))
        .when(Boolean(hata), (el) => el.child(mesaj(m("Proje eklenemedi"), hata, { hata: true, tur: "icKart" }))))
      .child(h_flex().flex_none().gap(8)
        .child(dugme("yeni-tamam", this.mesgul ? m("Bekle…") : etiket, eylem, { birincil: true, kapali: this.mesgul }))
        .child(dugme("yeni-vazgec", m("Vazgeç"), () => this.kapat()))));
    // Pencere dikeyde ortalandığı için boyu %76: kutu üstten %12'de durur.
    return v_flex().size_full().child(kutu);
  }
}
