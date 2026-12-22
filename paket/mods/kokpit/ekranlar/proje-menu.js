// Proje seçicinin açılır listesi (openOverlay popup).
import { div } from "gpui-kit";
import { v_flex, Button, ScrollHandle } from "gpui-base";
import { exec, props, openOverlay, closeOverlay, checking } from "herdr";
import { renk, OLCU } from "../ortak/tema.js";
import { ikon, mesaj, iskelet } from "../ortak/parcalar.js";
import { projeler, projeAjanlari, projeSec, seciliProje, listeDurumu, yerelAjanlar, anahtarYol } from "../ortak/proje.js";

export default class ProjeMenu {
  constructor(view) { this.view = view; this.dallar = {}; }

  init(cx) {
    this.kaydir = ScrollHandle.new();
    // Odak tutamaçları satır anahtarına (proje yolu) bağlıdır.
    this.odak = new Map();
    for (const k of this.sira()) this.tutamac(k, cx);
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

  tutamac(anahtar, cx) {
    if (!this.odak.has(anahtar)) this.odak.set(anahtar, cx.focus_handle());
    return this.odak.get(anahtar);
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
    openOverlay({ mod: "kokpit", kind: "dialog", modal: true, width: 520, height: 520, props: { parca: "yeni-proje" } });
  }

  satir(cx, anahtar, secili, ad, alt, bekleyen, tikla) {
    const t = renk();
    return Button.new(`proje-${anahtar}`)
      .track_focus(this.tutamac(anahtar, cx))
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
        const ajanlar = projeAjanlari(p);
        const dal = p.dal || this.dallar[p.yol];
        return this.satir(cx, anahtarYol(p.yol), anahtarYol(p.yol) === secili, p.ad, `${dal ? `${dal}, ` : ""}${ajanlar.length} açık ajan`, bekleyen(ajanlar), () => this.sec(p.yol));
      }),
    ];
    if (durum === "unavailable") satirlar.push(mesaj("Açık projeler okunamadı", "herdr-core'a ulaşılamıyor. Herdr'ı yeniden başlat.", { hata: true }));
    else if (!liste.length) satirlar.push(div().p(12).text_color(renk().muted).child("Henüz proje yok."));
    return satirlar;
  }

  render(cx) {
    this.ilkOdak(cx);
    const t = renk();
    return v_flex().id("proje-menu").size_full().p(8).bg(t.popover).text_size(14)
      .on_key_down((e, cx) => this.tus(e, cx))
      .child(v_flex().id("proje-liste").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.kaydir).children(this.satirlar(cx)))
      .child(div().flex_none().h(1).my(4).bg(t.border))
      .child(Button.new("proje-yeni")
        .track_focus(this.tutamac("yeni", cx))
        .flex().flex_none().items_center().justify_start().gap(8).h(40).px(12).rounded(OLCU.kose).cursor_pointer()
        .border_1().border_color("#00000000").font_medium().text_color(t.accent)
        .hover((s) => s.bg(t.selected)).focus((s) => s.border_color(t.accent))
        .on_click(() => this.yeni())
        .child(ikon("plus").text_color(t.accent))
        .child("Yeni proje ekle"));
  }
}
