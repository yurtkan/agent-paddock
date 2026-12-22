import { randomUUID } from "crypto";
import { div } from "gpui-kit";
import { h_flex, Button } from "gpui-base";
import { run, window, checking, keys, setShared, shared } from "herdr";
import { renk, OLCU } from "../ortak/tema.js";
import { anahtar, dugme, ikon, suruklemesiz } from "../ortak/parcalar.js";
import { EKRANLAR, ekranaGit, etkinEkran, seciliProje, yerelAjanlar, projeMenuAc, darMi, menuEni } from "../ortak/proje.js";
import { araAc } from "../ortak/git.js";
import { Bildirimler } from "../ortak/bildirimler.js";
import { projeAjani } from "../ortak/yanit.js";
import { gorevIstegi } from "../cekirdek/etkilesim.js";
import Nobet from "./nobet.js";
import { terminalAcik } from "./gorevler.js";

// Görevler ekranındaki iş ona istek olarak bırakılır.
const gorevIste = (ad) => setShared("kokpit.gorevIstek", gorevIstegi(ad, seciliProje()?.yol ?? null, randomUUID()));

export default class Ust {
  // Üst çubuk hep açık olduğu için arka plan işleri buradan yürür.
  init(cx) {
    if (checking()) return;
    this.nobet = new Nobet();
    this.nobet.basla(cx);
    this.bildirimler = new Bildirimler();
    cx.timer.every(500, (cx) => {
      this.bildirimler.tik(cx);
      this.soranlariYaz();
      this.darUygula(cx);
    });
  }

  // 860 px ve altında menü simgelere iner, terminalin yan paneli gizlenir.
  darUygula(cx) {
    if (shared("layout") !== "kokpit" || window()?.visible === false) return;
    const dar = darMi();
    if (dar === this.dar) return;
    this.dar = dar;
    run("layout.resize", { id: "sidebar", px: menuEni() });
    run(dar ? "layout.hide" : "layout.show", { id: "yan" });
    cx.notify();
  }

  // Terminal paneli, bölme başlığı ve çipler pano okumadan bu listeye bakar.
  soranlariYaz() {
    const { durum, gorevler } = this.bildirimler.erisim.oku();
    if (durum === "yukleniyor") return;
    const liste = gorevler.filter((k) => k.gorev.soru)
      .map((k) => projeAjani(k.yol, k.gorev.soru.ajan ?? k.gorev.yazanAjan)?.address).filter(Boolean).sort();
    if (JSON.stringify(shared("kokpit.soranlar") ?? []) !== JSON.stringify(liste)) setShared("kokpit.soranlar", liste);
  }

  komut(komut) { if (komut === "ara") araAc(); }

  close() { this.bildirimler?.kapat(); }

  pencereDugmesi(id, ad, komut, simge) {
    const t = renk();
    return suruklemesiz(Button.new(id)).accessibility_label(ad)
      .flex().items_center().justify_center().w(36).h(32).rounded(OLCU.kose).cursor_pointer()
      .border_1().border_color("#00000000")
      .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak))
      .on_click(() => run(komut))
      .child(simge);
  }

  aramaAlani(kisayol) {
    const t = renk();
    return suruklemesiz(Button.new("ara")).accessibility_label("Ara ve git")
      .flex().items_center().gap(8).w(darMi() ? 36 : 340).min_w_0().flex_shrink(1).h(OLCU.dugme).px(darMi() ? 8 : 12).rounded(OLCU.kose)
      .cursor_pointer().bg(t.camDugme).border_1().border_color(t.border).text_color(t.muted)
      .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.odak))
      .on_click(() => araAc())
      .child(ikon("find", 18).text_color(t.muted))
      .when(!darMi(), (el) => el.child(div().flex_1().min_w_0().truncate().child("Ara ve git")))
      .when(Boolean(kisayol) && !darMi(), (el) => el.child(div().flex_none().text_size(12).font_family("JetBrains Mono").child(kisayol)));
  }

  // Görevler'e özel: geri al ve Pano / Bölünmüş.
  gorevDenetimleri(cx) {
    const t = renk();
    const bolunmus = terminalAcik();
    const geri = Boolean(shared("kokpit.geriAlVar"));
    return [
      dugme("geri-al", ikon("undo", 18).text_color(t.foreground), () => gorevIste("geriAl"), { kapali: !geri })
        .accessibility_label("Geri al").tooltip("Geri al"),
      anahtar("gorev-gorunum", [["pano", "Pano"], ["bolunmus", "Bölünmüş"]], bolunmus ? "bolunmus" : "pano", (deger, cx) => {
        run(deger === "bolunmus" ? "layout.show" : "layout.hide", { id: "gorev-terminal" });
        cx.notify();
      }).flex_none(),
    ];
  }

  render(cx) {
    // Tıklanan istek ve space değişimi zamanlayıcıyı beklemesin.
    this.nobet?.ciz(cx);
    const t = renk();
    const secili = seciliProje();
    const baskaBekleyen = secili ? yerelAjanlar().filter((a) => a.status === "blocked" && !secili.spaceler.includes(a.space)).length : 0;
    const ekran = EKRANLAR.find(([k]) => k === etkinEkran()) ?? EKRANLAR[0];
    const gorevler = ekran[0] === "gorevler";
    const soyle = gorevler ? shared("kokpit.soyle") : null;
    const w = window();
    const beklenen = w?.platform === "macos" ? "cmd-k" : "ctrl-shift-k";
    const kisayol = keys().some((k) => k.keys === beklenen && k.action === "kokpit.ara")
      ? (beklenen === "cmd-k" ? "⌘K" : "Ctrl+Shift+K") : "";
    return h_flex().size_full().items_center().gap(12).pl(8).pr(16).text_size(14).line_height("20px")
      .child(suruklemesiz(Button.new("proje-secici"))
        .flex().items_center().gap(8).h(OLCU.dugme).px(12).mr(4).rounded(OLCU.kose).flex_none().cursor_pointer()
        .bg(t.camDugme).border_1().border_color(t.border).font_medium().text_color(t.foreground)
        .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.odak))
        .on_click(() => projeMenuAc())
        .child(div().max_w(240).truncate().child(secili?.ad ?? "Tüm projeler"))
        .when(baskaBekleyen > 0, (el) => el.child(div().text_size(13).text_color(t.blocked).child(`${baskaBekleyen} başka projede`)))
        .child(ikon("down").text_color(t.muted)))
      .child(div().flex_1().min_w_0().truncate().text_size(20).line_height("28px").font_semibold()
        .text_color(t.foreground).child(ekran[1]))
      .when(Boolean(soyle), (el) => el.child(div().id("soyle").max_w(280).min_w_0().truncate().text_size(13)
        .text_color(soyle.hata ? t.blocked : t.done).tooltip(soyle.metin).child(soyle.metin)))
      .child(this.aramaAlani(kisayol))
      .when(gorevler, (el) => el.children(this.gorevDenetimleri(cx)))
      .when(gorevler || ekran[0] === "genel", (el) => el.child(dugme("yeni-gorev",
        h_flex().items_center().gap(8).child(ikon("plus", 18).text_color(t.accent_foreground)).child("Yeni görev"),
        () => {
          gorevIste("yeni");
          ekranaGit("gorevler");
        }, { birincil: true }).accessibility_label("Yeni görev")))
      .when(Boolean(w?.buttons), (el) => el.child(h_flex().gap(4)
        .child(this.pencereDugmesi("kucult", "Küçült", "window.minimize", div().w(12).h(1).bg(t.foreground)))
        .child(this.pencereDugmesi("buyut", w.maximized ? "Geri yükle" : "Büyüt", "window.maximize", div().size(w.maximized ? 8 : 10).border_1().border_color(t.foreground)))
        .child(this.pencereDugmesi("kapat", "Kapat", "window.close", div().text_size(14).text_color(t.foreground).child("✕")))));
  }
}
