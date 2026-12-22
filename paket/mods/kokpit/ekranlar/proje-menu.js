// Proje seçicinin açılır listesi (openOverlay popup).
import { div } from "gpui-kit";
import { h_flex, v_flex, Button, ScrollHandle } from "gpui-base";
import { exec, props, closeOverlay, checking } from "herdr";
import { ayarAc } from "../ortak/ayarlar.js";
import { renk, OLCU } from "../ortak/tema.js";
import { ikon, mesaj, iskelet, dugme } from "../ortak/parcalar.js";
import { projeler, projeAjanlari, projeSec, seciliProje, listeDurumu, yerelAjanlar, anahtarYol,
  projeKapat, kapatmaHedefi, yeniProjeAc } from "../ortak/proje.js";

export default class ProjeMenu {
  constructor(view) { this.view = view; this.dallar = {}; }

  init(cx) {
    this.kaydir = ScrollHandle.new();
    // Odak tutamaçları satır anahtarına (proje yolu) bağlıdır.
    this.odak = new Map();
    this.tutamaclariKur(cx);
    if (checking()) return;
    const secili = seciliProje()?.yol;
    this.ilk = secili ? anahtarYol(secili) : "hepsi";
    // Herdr'ın dalını bilmediği projelerde git'ten oku.
    const eksik = projeler().filter((p) => !p.dal);
    cx.spawn(async (cx) => {
      await Promise.all(eksik.map(async (p) => {
        try {
          const r = await exec("git", ["-C", p.yol, "branch", "--show-current"]);
          if (r.code === 0) this.dallar[p.yol] = r.stdout.trim();
        } catch {} // git yoksa dal gösterilmez
      }));
      cx.notify();
    });
  }

  // Çizilen satırlar, yukarıdan aşağıya.
  sira() {
    if (listeDurumu() === "loading") return ["yeni"];
    return ["hepsi", ...projeler().map((p) => anahtarYol(p.yol)), "yeni"];
  }

  // Yalnızca init ve görevlerde: Herdr render sırasında tutamaç üretmeye izin vermiyor.
  tutamaclariKur(cx) {
    for (const k of this.sira()) if (!this.odak.has(k)) this.odak.set(k, cx.focus_handle());
  }

  // Menü açıkken gelen satırın tutamacı bir sonraki çizime yetişir.
  eksikTutamac(cx) {
    if (this.kuruluyor || this.sira().every((k) => this.odak.has(k))) return;
    this.kuruluyor = true;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.tutamaclariKur(cx);
      this.kuruluyor = false;
      cx.notify();
    });
  }

  izle(el, anahtar) {
    const h = this.odak.get(anahtar);
    return h ? el.track_focus(h) : el;
  }

  git(sira, i) {
    this.odak.get(sira[i])?.focus();
    if (sira[i] !== "yeni") this.kaydir.scroll_to_item(i);
  }

  // Seçili satır ilk çizildiğinde odaklanır; kullanıcı odağı taşıdıysa dokunulmaz.
  ilkOdak(cx) {
    if (this.odaklandi || this.tasidi || checking()) return;
    if (!this.sira().includes("hepsi")) return;
    this.odaklandi = true;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      if (!this.tasidi) this.odaklan();
    });
  }

  odaklan() {
    const sira = this.sira();
    this.git(sira, Math.max(0, sira.indexOf(this.ilk)));
  }

  tus(e, cx) {
    const sira = this.sira();
    const n = sira.length;
    let i = sira.findIndex((k) => this.odak.get(k)?.is_focused());
    if ((e.key === "delete" || e.key === "backspace") && i >= 0) {
      const p = projeler().find((p) => anahtarYol(p.yol) === sira[i]);
      if (!p) return;
      cx.stop_propagation();
      return this.kapatIste(p, cx);
    }
    if (i < 0) i = Math.max(0, sira.indexOf(this.ilk));
    if (e.key === "down") i = (i + 1) % n;
    else if (e.key === "up") i = (i + n - 1) % n;
    else if (e.key === "home") i = 0;
    else if (e.key === "end") i = n - 1;
    else return;
    cx.stop_propagation();
    this.tasidi = true;
    this.git(sira, i);
    cx.notify();
  }

  sec(yol) {
    closeOverlay(props().overlay);
    projeSec(yol);
  }

  yeni() {
    closeOverlay(props().overlay);
    yeniProjeAc();
  }

  // Çizimden sonra odakla: yeni satır ya da düğme henüz ağaçta değil.
  odakla(anahtar, cx) {
    this.tasidi = true;
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.git(this.sira(), Math.max(0, this.sira().indexOf(anahtar)));
    });
  }

  // Açık terminal varsa satır onaya döner, yoksa hemen kapanır.
  kapatIste(proje, cx) {
    const hedef = kapatmaHedefi(proje.yol);
    if (!hedef.terminal) return this.kapat(hedef, cx);
    this.onay = { k: anahtarYol(proje.yol), imza: hedef.imza, degisti: false };
    this.odakla(this.onay.k, cx);
  }

  // Onaydan sonra hedefler değiştiyse yeniden sorulur.
  onayla(yol, cx) {
    const hedef = kapatmaHedefi(yol);
    if (hedef.terminal && hedef.imza !== this.onay?.imza) {
      this.onay = { k: anahtarYol(yol), imza: hedef.imza, degisti: true };
      return this.odakla(this.onay.k, cx);
    }
    this.kapat(hedef, cx);
  }

  kapat(hedef, cx) {
    const sira = this.sira();
    const sonraki = sira[sira.indexOf(anahtarYol(hedef.yol)) + 1];
    this.onay = null;
    projeKapat(hedef);
    this.odakla(sonraki, cx);
  }

  onaySatiri(cx, proje) {
    const t = renk();
    const k = anahtarYol(proje.yol);
    const hedef = kapatmaHedefi(proje.yol);
    return v_flex().flex_none().gap(8).p(12).rounded(OLCU.kose).bg(t.selected)
      .child(div().truncate().font_medium().text_color(t.foreground).child(proje.ad))
      .child(div().text_size(13).text_color(t.muted).child(`${this.onay.degisti ? "Terminaller değişti. " : ""}${hedef.terminal} terminal kapanacak. ${hedef.yardimci ? `${hedef.yardimci} yardımcı ajan da kapanır. ` : ""}Dosyalar silinmez.`))
      .child(h_flex().gap(8)
        .child(dugme(`proje-kapat-onay-${k}`, "Kapat", (cx) => this.onayla(proje.yol, cx), { birincil: true }))
        .child(this.izle(dugme(`proje-vazgec-${k}`, "Vazgeç", (cx) => {
          this.onay = null;
          this.odakla(k, cx);
        }), k)));
  }

  projeSatiri(cx, proje, satir) {
    const t = renk();
    const k = anahtarYol(proje.yol);
    return h_flex().flex_none().items_center().gap(4)
      .child(satir.flex_1().min_w_0())
      .child(dugme(`proje-ayar-${k}`, "Ayarlar", () => {
        closeOverlay(props().overlay);
        ayarAc(proje.yol);
      }))
      .child(Button.new(`proje-kapat-${k}`).accessibility_label(`${proje.ad} projesini kapat`)
        .flex().flex_none().items_center().justify_center().size(28).rounded(OLCU.kose).cursor_pointer()
        .border_1().border_color("#00000000").text_size(12).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).focus((s) => s.border_color(t.accent))
        .on_click((_e, cx) => this.kapatIste(proje, cx))
        .child("✕"));
  }

  satir(cx, anahtar, secili, ad, alt, bekleyen, tikla) {
    const t = renk();
    return this.izle(Button.new(`proje-${anahtar}`), anahtar)
      .flex().flex_none().items_center().gap(12).h(48).px(12).rounded(OLCU.kose).cursor_pointer()
      .border_1().border_color("#00000000")
      .when(secili, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.selected)).focus((s) => s.border_color(t.accent))
      .on_click(tikla)
      .child(v_flex().flex_1().min_w_0()
        .child(div().truncate().font_medium().text_color(t.foreground).child(ad))
        .child(div().truncate().text_size(13).text_color(t.muted).child(alt)))
      .when(bekleyen > 0, (el) => el.child(div().flex_none().text_size(13).text_color(t.blocked).child(`${bekleyen} bekliyor`)));
  }

  satirlar(cx) {
    const durum = listeDurumu();
    if (durum === "loading") return [iskelet()];
    const liste = projeler();
    const yol = seciliProje()?.yol;
    const secili = yol ? anahtarYol(yol) : null;
    const bekleyen = (ajanlar) => ajanlar.filter((a) => a.status === "blocked").length;
    const hepsi = yerelAjanlar();
    const satirlar = [
      this.satir(cx, "hepsi", secili === null, "Tüm projeler", `${liste.length} proje, ${hepsi.length} açık ajan`, bekleyen(hepsi), () => this.sec(null)),
      ...liste.map((p) => {
        if (this.onay?.k === anahtarYol(p.yol)) return this.onaySatiri(cx, p);
        const ajanlar = projeAjanlari(p);
        const dal = p.dal || this.dallar[p.yol];
        return this.projeSatiri(cx, p, this.satir(cx, anahtarYol(p.yol), anahtarYol(p.yol) === secili, p.ad, `${dal ? `${dal}, ` : ""}${ajanlar.length} açık ajan`, bekleyen(ajanlar), () => this.sec(p.yol)));
      }),
    ];
    if (durum === "unavailable") satirlar.push(mesaj("Açık projeler okunamadı", "herdr-core'a ulaşılamıyor. Herdr'ı yeniden başlat.", { hata: true }));
    else if (!liste.length) satirlar.push(div().p(12).text_color(renk().muted).child("Henüz proje yok."));
    return satirlar;
  }

  render(cx) {
    this.eksikTutamac(cx);
    this.ilkOdak(cx);
    const t = renk();
    return v_flex().id("proje-menu").size_full().p(8).bg(t.popover).text_size(14)
      .on_key_down((e, cx) => this.tus(e, cx))
      .child(v_flex().id("proje-liste").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.kaydir).children(this.satirlar(cx)))
      .child(div().flex_none().h(1).my(4).bg(t.border))
      .child(this.izle(Button.new("proje-yeni"), "yeni")
        .flex().flex_none().items_center().justify_start().gap(8).h(40).px(12).rounded(OLCU.kose).cursor_pointer()
        .border_1().border_color("#00000000").font_medium().text_color(t.accent)
        .hover((s) => s.bg(t.selected)).focus((s) => s.border_color(t.accent))
        .on_click(() => this.yeni())
        .child(ikon("plus").text_color(t.accent))
        .child("Yeni proje ekle"));
  }
}
