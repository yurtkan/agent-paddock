// Yeni proje penceresi (openOverlay dialog): klasör aç, GitHub'dan indir, boş proje.
// Pencere kapanınca iş kaybolmasın diye yalnızca isteği yazar; işi "ust" (nobet.js) yürütür.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { home, pickFolder, props, closeOverlay, shared, setShared, checking } from "herdr";
import { renk, OLCU } from "../ortak/tema.js";
import { dugme, anahtar, baslik, mesaj, iskelet } from "../ortak/parcalar.js";
import { projeAdi, platform, anahtarYol, yeniKimlik } from "../ortak/proje.js";
import { mutlakMi } from "../cekirdek/yol.js";
import { surenler } from "./nobet.js";

const KAYNAKLAR = [["klasor", "Klasör aç"], ["github", "GitHub'dan indir"], ["bos", "Boş proje"]];
const tamYol = (yol) => yol.trim().replace(/^~(?=$|[\\/])/, home());
const depoAdi = (adres) => projeAdi(adres.trim().replace(/[\\/]+$/, "").replace(/\.git$/, "")).split(":").pop();

export default class YeniProje {
  constructor(view) {
    this.view = view;
    this.kaynak = "klasor";
    this.hata = null;
  }

  get is() { return shared("kokpit.indirme") ?? null; }
  get mesgul() { return surenler.includes(this.is?.durum); }

  init(cx) {
    this.adres = InputState.new({ placeholder: "https://github.com/kullanici/proje" });
    this.hedef = InputState.new({ placeholder: "~/Dev/yeni-proje" });
    this.klasor = InputState.new({ placeholder: "~/Dev/yeni-proje" });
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
    setShared("kokpit.pencere", props().overlay);
    // Süren ya da hatayla biten iş varsa onu göster.
    const is = this.is;
    if (is?.durum === "bitti") setShared("kokpit.indirme", null);
    else if (is) {
      this.kaynak = is.tur;
      if (is.tur === "github") {
        this.adres.set_value(is.adres);
        this.oneri = is.hedef;
        this.hedef.set_value(is.hedef);
      } else if (is.tur === "bos") this.klasor.set_value(is.hedef);
    }
    cx.timer.every(300, () => {
      if (this.bekliyor && this.is?.durum === "bitti") {
        setShared("kokpit.indirme", null);
        this.kapat();
      }
    });
  }

  close() {
    if (!checking()) setShared("kokpit.pencere", null);
  }

  kapat() { closeOverlay(props().overlay); }

  gerekliYol(girdi) {
    const yol = tamYol(girdi.value());
    if (!mutlakMi(yol, platform())) throw new Error("Tam klasör yolu yaz, örneğin ~/Dev/yeni-proje.");
    return yol;
  }

  iste(cx, tur, hazirla) {
    if (this.mesgul) return;
    this.hata = null;
    try {
      const { adres = "", hedef } = hazirla();
      const onceki = this.is;
      // Klasör önceki denemede hazırlandıysa yalnızca açma adımı çalışır.
      const hazir = tur === "klasor" || Boolean(onceki?.hazir && onceki.tur === tur && onceki.adres === adres && anahtarYol(onceki.hedef) === anahtarYol(hedef));
      this.bekliyor = true;
      setShared("kokpit.indirme", { tur, adres, hedef, hazir, kimlik: yeniKimlik(), durum: "istek", hata: null });
    } catch (e) {
      this.hata = String(e?.message ?? e);
    }
    cx.notify();
  }

  sec(cx) {
    cx.spawn(async (cx) => {
      try {
        const yol = await pickFolder({ prompt: "Projeyi aç" });
        if (yol) this.iste(cx, "klasor", () => ({ hedef: yol }));
      } catch (e) {
        this.hata = `Klasör seçilemedi. Yeniden dene. (${e?.message ?? e})`;
        cx.notify();
      }
    });
  }

  indir(cx) {
    this.iste(cx, "github", () => {
      const adres = this.adres.value().trim();
      if (!adres) throw new Error("GitHub adresini yaz.");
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
      .child(h_flex().h(40).px(12).items_center().rounded(OLCU.kose).border_1().border_color(t.border).bg(t.background)
        .child(Input.new(durum).flex_1().text_color(t.foreground)));
  }

  form() {
    const t = renk();
    if (this.kaynak === "github") return v_flex().gap(16)
      .child(this.alan("GitHub adresi", this.adres))
      .child(this.alan("Hedef klasör", this.hedef));
    if (this.kaynak === "bos") return this.alan("Oluşturulacak klasör", this.klasor);
    return div().text_color(t.muted).child("Bilgisayarındaki bir klasörü proje olarak ekle.");
  }

  render() {
    const t = renk();
    // Pencere açıkken başlayan ya da süren iş bittiğinde pencere kapanır.
    if (this.mesgul) this.bekliyor = true;
    const is = this.is;
    const hata = this.hata ?? (is?.durum === "hata" && is.tur === this.kaynak ? is.hata : null);
    const [etiket, eylem] = {
      klasor: ["Klasör seç", (cx) => this.sec(cx)],
      github: ["İndir ve aç", (cx) => this.indir(cx)],
      bos: ["Oluştur ve aç", (cx) => this.olustur(cx)],
    }[this.kaynak];
    return v_flex().id("yeni-proje").size_full().p(20).gap(16).bg(t.popover).text_size(14).text_color(t.foreground)
      .child(baslik("Yeni proje ekle"))
      .child(anahtar("kaynak", KAYNAKLAR, this.kaynak, (k, cx) => {
        if (this.mesgul) return;
        this.kaynak = k;
        this.hata = null;
        cx.notify();
      }))
      .child(v_flex().id("yeni-govde").flex_1().min_h(0).gap(12).overflow_y_scrollbar()
        .child(this.form())
        .when(this.mesgul && this.kaynak !== "klasor", (el) => el.child(iskelet()))
        .when(Boolean(hata), (el) => el.child(mesaj("Proje eklenemedi", hata, { hata: true }))))
      .child(h_flex().flex_none().gap(8)
        .child(dugme("yeni-tamam", this.mesgul ? "Bekle…" : etiket, eylem, { birincil: true, kapali: this.mesgul }))
        .child(dugme("yeni-vazgec", "Vazgeç", () => this.kapat())));
  }
}
