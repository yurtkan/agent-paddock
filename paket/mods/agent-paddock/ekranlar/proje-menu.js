// Proje seçicinin açılır listesi (openOverlay popup).
import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { h_flex, v_flex, Button, ScrollHandle } from "gpui-base";
import { exec, props, closeOverlay, checking, window } from "herdr";
import { ayarAc } from "../ortak/ayarlar.js";
import { renk } from "../ortak/tema.js";
import { camKart, camPencere, camSatir, hap, kose, ikon, mesaj, iskelet, dugme, durumNoktasi } from "../ortak/parcalar.js";
import { projeler, projeSec, seciliProje, listeDurumu, anahtarYol, projeKapat, kapatmaHedefi, yeniProjeAc } from "../ortak/proje.js";
import { PanoErisim } from "../ortak/pano.js";
import { yerelTumAjanlar } from "../ortak/yanit.js";
import { bekleyenler } from "../ortak/bildirimler.js";

export default class ProjeMenu {
  constructor(view) { this.view = view; this.dallar = {}; }

  init(cx) {
    this.kaydir = ScrollHandle.new();
    // Odak tutamaçları satır anahtarına (proje yolu) bağlıdır.
    this.odak = new Map();
    this.tutamaclariKur(cx);
    // Satırlardaki bekleyen sayısı pano sorularını da sayar.
    this.erisim = new PanoErisim(() => listeDurumu() === "loading" ? null : projeler().map((p) => p.yol),
      () => window()?.visible !== false);
    if (checking()) return;
    cx.timer.after(0, (cx) => this.erisim.esitle(cx));
    cx.timer.every(500, (cx) => this.erisim.esitle(cx));
    const secili = seciliProje()?.yol;
    this.ilk = secili ? anahtarYol(secili) : "hepsi";
    // Açık alanı olmayan projelerde dalı git'ten oku.
    const eksik = projeler().filter((p) => !p.spaceler.length);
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

  close() { this.erisim.kapat(); }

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
    // 1-9 satırı seçer (Türkçe klavyede Alt+rakam simge yazdığı için değiştiricisiz).
    if (/^[1-9]$/.test(e.key) && e.keystroke === e.key) {
      const k = sira[Number(e.key) - 1];
      if (!k || k === "yeni") return;
      cx.stop_propagation();
      return this.sec(k === "hepsi" ? null : projeler().find((p) => anahtarYol(p.yol) === k)?.yol);
    }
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
    return camKart(v_flex().flex_none().gap(8).p(12).rounded(kose("icKart")).bg(t.selected)
      .child(div().truncate().font_medium().text_color(t.foreground).child(proje.ad))
      .child(div().text_size(13).text_color(t.muted).child([
        this.onay.degisti ? m("Terminaller değişti.") : null,
        m("{n} terminal kapanacak.", { n: hedef.terminal }),
        hedef.yardimci ? m("{n} yardımcı ajan da kapanır.", { n: hedef.yardimci }) : null,
        m("Dosyalar silinmez."),
      ].filter(Boolean).join(" ")))
      .child(h_flex().gap(8)
        .child(dugme(`proje-kapat-onay-${k}`, m("Kapat"), (cx) => this.onayla(proje.yol, cx), { birincil: true }))
        .child(this.izle(dugme(`proje-vazgec-${k}`, m("Vazgeç"), (cx) => {
          this.onay = null;
          this.odakla(k, cx);
        }), k))), { secili: true, tur: "icKart" });
  }

  // Ayar simgesi hep görünür; ✕ satırın üstüne binen katmanda, üzerine gelince ya da odakta.
  etkinSatir(k) { return this.ustunde === k || Boolean(this.odak.get(k)?.is_focused()); }

  projeSatiri(cx, proje, satir) {
    const t = renk();
    const k = anahtarYol(proje.yol);
    const gorunur = this.etkinSatir(k);
    const ayar = Button.new(`proje-ayar-${k}`).accessibility_label(m("{ad} proje ayarları", { ad: proje.ad })).tooltip(m("Proje ayarları"))
      .flex().flex_none().items_center().justify_center().size(28).rounded(hap(28, 4)).cursor_pointer()
      .border_1().border_color("#00000000")
      .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.odak))
      .on_click(() => {
        closeOverlay(props().overlay);
        ayarAc(proje.yol);
      })
      .child(ikon("gear").text_color(t.muted));
    const kapat = Button.new(`proje-kapat-${k}`).accessibility_label(m("{ad} projesini kapat", { ad: proje.ad }))
      .flex().flex_none().items_center().justify_center().size(28).rounded(hap(28, 4)).cursor_pointer()
      .border_1().border_color(t.border).bg(t.selected).text_size(12).text_color(t.foreground)
      .hover((s) => s.border_color(t.muted))
      .on_click((_e, cx) => this.kapatIste(proje, cx))
      .child("✕");
    kapat.when(!gorunur, (el) => el.opacity(0)).focus((s) => s.opacity(1).border_color(t.odak));
    return div().id(`proje-satir-${k}`).relative().flex().flex_col().flex_none()
      .on_hover((ustunde, cx) => {
        if (ustunde) this.ustunde = k;
        else if (this.ustunde === k) this.ustunde = null;
        cx.notify();
      })
      .child(satir)
      .child(h_flex().absolute().top(10).right(8).gap(4).child(kapat).child(ayar));
  }

  satir(cx, anahtar, secili, ad, alt, bekleyen, rakam, tikla) {
    const t = renk();
    // ✕ göründüğünde altında kalan sayı ve rakam gizlenir. Sağdaki 36 px ayar simgesinindir.
    const gizli = anahtar !== "hepsi" && this.etkinSatir(anahtar);
    return camSatir(this.izle(Button.new(`proje-${anahtar}`), anahtar)
      .flex().flex_none().items_center().gap(12).h(48).pl(8).pr(gizli ? 76 : 44).rounded(kose("satir")).cursor_pointer()
      .border_1().border_color("#00000000")
      .when(secili, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.selected)).focus((s) => s.border_color(t.odak))
      .accessibility_label([ad, alt, bekleyen ? m("{n} bekliyor", { n: bekleyen }) : null].filter(Boolean).join(", "))
      .on_click(tikla)
      .child(v_flex().flex_1().min_w_0().line_height("20px")
        .child(div().truncate().font_medium().text_color(t.foreground).child(ad))
        .child(div().truncate().text_size(13).text_color(t.muted).child(alt)))
      .child(h_flex().flex_none().items_center().gap(12)
        // ✕ göründüğünde sayı onun soluna kayar, rakam gizlenir.
        .when(bekleyen > 0, (el) => el.child(durumNoktasi("blocked", { metin: String(bekleyen) })))
        .when(!gizli, (el) => el.child(div().w(12).flex_none().text_right().text_size(12).font_family("JetBrains Mono")
          .text_color(t.muted).child(rakam <= 9 ? String(rakam) : "")))), secili);
  }

  satirlar(cx) {
    const durum = listeDurumu();
    if (durum === "loading") return [iskelet()];
    const liste = projeler();
    const yol = seciliProje()?.yol;
    const secili = yol ? anahtarYol(yol) : null;
    const hepsi = yerelTumAjanlar();
    const bekleyen = bekleyenler(this.erisim.oku().gorevler, liste);
    const sayi = (p) => bekleyen.filter((b) => (b.tur === "soru" ? b.yol === p.yol : p.spaceler.includes(b.ajan.space))).length;
    const satirlar = [
      this.satir(cx, "hepsi", secili === null, m("Tüm projeler"), `${m("{n} proje", { n: liste.length })}, ${m("{n} açık ajan", { n: hepsi.length })}`, bekleyen.length, 1, () => this.sec(null)),
      ...liste.map((p, i) => {
        if (this.onay?.k === anahtarYol(p.yol)) return this.onaySatiri(cx, p);
        const ajanSayisi = hepsi.filter((a) => p.spaceler.includes(a.space)).length;
        const dal = p.spaceler.length ? p.dal : this.dallar[p.yol];
        return this.projeSatiri(cx, p, this.satir(cx, anahtarYol(p.yol), anahtarYol(p.yol) === secili, p.ad,
          `${dal ? `${dal}, ` : ""}${m("{n} açık ajan", { n: ajanSayisi })}`, sayi(p), i + 2, () => this.sec(p.yol)));
      }),
    ];
    if (durum === "unavailable") satirlar.push(mesaj(m("Açık projeler okunamadı"), m("herdr-core'a ulaşılamıyor. Herdr'ı yeniden başlat."), { hata: true, tur: "icKart" }));
    else if (!liste.length) satirlar.push(div().p(12).text_color(renk().muted).child(m("Henüz proje yok.")));
    return satirlar;
  }

  render(cx) {
    this.eksikTutamac(cx);
    this.ilkOdak(cx);
    const t = renk();
    return camPencere(v_flex().id("proje-menu").size_full().p(8).bg(t.popover).text_size(14).line_height("20px")
      .on_key_down((e, cx) => this.tus(e, cx))
      .child(v_flex().id("proje-liste").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.kaydir).children(this.satirlar(cx)))
      .child(div().flex_none().h(1).my(8).bg(t.border))
      .child(camSatir(this.izle(Button.new("proje-yeni"), "yeni")
        .flex().flex_none().items_center().justify_start().gap(12).h(44).px(8).rounded(kose("satir")).cursor_pointer()
        .border_1().border_color("#00000000").font_medium().text_color(t.accent)
        .hover((s) => s.bg(t.selected)).focus((s) => s.border_color(t.odak))
        .on_click(() => this.yeni())
        .child(ikon("plus", 18).text_color(t.accent))
        .child(m("Yeni proje ekle")))));
  }
}
