import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { checking, closeOverlay, hc, notify, setShared, shared } from "herdr";
import { ajanAdi, aracKaresi, baglanti, camPencere, dugme, camAlan, kose } from "../ortak/parcalar.js";
import { renk } from "../ortak/tema.js";
import { PanoErisim } from "../ortak/pano.js";
import { bosaltilir } from "../cekirdek/etkilesim.js";
import { IZINDE, soruYanitla } from "../ortak/yanit.js";
import { ajanaGit, goreveGit } from "../ortak/git.js";

export const BILDIRIM_KAPALI = "agent-paddock.bildirimKapali";
export const BILDIRIM_GONDERIM = "agent-paddock.bildirimGonderim";
export const BILDIRIM_TASLAK = "agent-paddock.bildirimTaslak";
export const BILDIRIM_OLCU = "agent-paddock.bildirimOlcu";
// ortak/bildirimler.js ile ortak: açık kartın kimliği ve yarım kalan yanıt.
const GOZ_AT = "agent-paddock.bildirimGozAt";
const TASLAK = BILDIRIM_TASLAK;
const SATIR = 12;

export default class Bildirim {
  constructor(_view, props) {
    this.p = props;
    this.hata = props.hata;
    this.gozAt = Boolean(props.gozAt);
    this.satirlar = null;
  }

  init(cx) {
    if (checking()) return;
    this.yanit = InputState.new({ placeholder: m("Başka bir yanıt yaz") });
    this.yanit.set_value(shared(TASLAK)?.[this.p.kimlik] ?? "");
    // Kart yeniden boyutlanınca yeni örnek açılır; yazılan her değişiklikte saklanır.
    this.yanit.on("change", () => this.taslakYaz(this.yanit.value()));
    this.yanit.on("submit", (_e, cx) => this.serbestYanit(cx));
    if (this.gozAt) this.oku(cx);
  }

  taslakYaz(metin) {
    const { [this.p.kimlik]: _, ...kalan } = shared(TASLAK) ?? {};
    setShared(TASLAK, metin ? { ...kalan, [this.p.kimlik]: metin } : kalan);
  }

  // Yanıt alanı yalnızca seçenekli kart açıkken vardır.
  serbestYanit(cx) {
    const metin = this.yanit.value();
    if (metin.trim()) this.yanitla(cx, metin);
  }

  kapat() {
    setShared(GOZ_AT, null);
    closeOverlay(this.p.overlay);
  }

  close() {
    this.kapandi = true;
    setShared(BILDIRIM_KAPALI, this.p.ornek);
  }

  oku(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["read", this.p.adres, "--lines", String(SATIR)]);
        this.satirlar = r.code === 0 ? r.stdout.trimEnd().split(/\r?\n/).slice(-SATIR) : [r.stderr.trim() || m("Terminal okunamadı.")];
      } catch (e) {
        this.satirlar = [m("Terminal okunamadı. {hata}", { hata: e?.message ?? e })];
      }
      cx.notify();
    });
  }

  gozAtAc(cx) {
    setShared(GOZ_AT, this.p.kimlik);
    this.gozAt = true;
    this.oku(cx);
    cx.notify();
  }

  ac(cx) {
    const { yol, gorev, adres } = this.p;
    try {
      if (gorev) goreveGit(yol, gorev.no);
      else ajanaGit(yol, adres);
      this.kapat();
    } catch (e) {
      this.hata = e.message;
      cx.notify();
    }
  }

  terminal(cx) {
    try {
      ajanaGit(this.p.yol, this.p.adres);
      this.kapat();
    } catch (e) {
      this.hata = e.message;
      cx.notify();
    }
  }

  yanitla(cx, metin) {
    if (this.mesgul) return;
    this.mesgul = true;
    this.hata = null;
    const { yol, gorev, adres, ornek } = this.p;
    setShared(BILDIRIM_GONDERIM, ornek);
    cx.spawn(async (cx) => {
      try {
        await soruYanitla(cx, new PanoErisim(() => [], () => false), yol, gorev, metin.trim(), adres);
        // Kart yeniden açılmış olabilir: güncel taslak paylaşılan durumdakidir.
        if (bosaltilir(shared(TASLAK)?.[this.p.kimlik], metin)) this.taslakYaz("");
        if (!this.kapandi) this.kapat();
      } catch (e) {
        this.hata = String(e?.message ?? e);
        if (this.kapandi) notify({ title: m("Yanıt işlemi tamamlanamadı"), body: this.hata, level: "error" });
      } finally {
        this.mesgul = false;
        if (shared(BILDIRIM_GONDERIM) === ornek) setShared(BILDIRIM_GONDERIM, null);
        cx.notify();
      }
    }, { owner: null });
  }

  render() {
    const t = renk();
    const { gorev, ajan, proje, arac, adres, width, azamiBoy, zoom, icerikBoyu, ornek } = this.p;
    const olculuyor = icerikBoyu === null;
    const kapali = this.mesgul || olculuyor;
    const metin = (icerik) => div().w_full().min_w_0().whitespace_normal().child(icerik);
    const ust = h_flex().flex_none().items_center().justify_between().gap(12).text_size(13).text_color(t.muted)
      .child(h_flex().items_center().gap(8).min_w_0()
        .child(aracKaresi(arac))
        .child(div().min_w_0().truncate().child(`${adres ? ajanAdi(adres) : ajan}, ${proje}`)))
      .when(this.gozAt, (el) => el.child(baglanti("bildirim-kapat", m("Kapat"), () => this.kapat())));
    const soru = metin(gorev ? gorev.soru.metin : m("Ajan seni bekliyor.")).font_medium().flex_none();
    const hata = this.hata ? metin(this.hata).text_size(13).text_color(t.blocked).flex_none() : null;
    const secenekler = () => (gorev?.soru.secenekler ?? []).map((s, i) =>
      dugme(`bildirim-yanit-${i}`, div().min_w_0().whitespace_normal().child(s), (cx) => this.yanitla(cx, s),
        { birincil: i === 0, kapali })
        .h_auto().min_h(36).max_w_full().py(4).accessibility_label(s));

    const kart = camPencere(v_flex().id("bildirim").w(width).max_h(azamiBoy).rounded(kose("panel")).overflow_hidden()
      .border_1().border_color(t.blockKenar).bg(t.popover).text_color(t.foreground).text_size(14).line_height("20px")
      .when(olculuyor, (el) => el.opacity(0))
      .on_size_change(({ height }) => {
        const boy = Math.ceil(height / zoom);
        if (boy !== icerikBoyu && boy > 0) setShared(BILDIRIM_OLCU, { ornek, boy, hata: this.hata });
      }), { cerceve: true });
    if (!this.gozAt) {
      return kart.child(v_flex().px(16).py(12).min_h(0)
        .child(ust)
        .child(v_flex().id("bildirim-soru").min_h(0).overflow_y_scrollbar().pt(4).child(soru))
        .when(Boolean(hata), (el) => el.child(hata))
        .child(h_flex().flex_none().gap(8).pt(12)
          .child(dugme("bildirim-goz", m("Göz at ve yanıtla"), (cx) => this.gozAtAc(cx), { birincil: true, kapali }))
          .child(dugme("bildirim-sonra", m("Sonra"), () => this.kapat(), { kapali }))));
    }
    return kart
      .child(v_flex().flex_none().px(16).py(12).child(ust))
      // Kesit içeriği kadar, en çok 176 px.
      .child(v_flex().id("bildirim-terminal").max_h(176).min_h(0).overflow_y_scrollbar().px(16).py(12).bg(t.zemin)
        .font_family("JetBrains Mono").text_size(13.5).line_height("22px")
        .children((this.satirlar ?? [m("Okunuyor…")]).map((s) => div().flex_none().w_full().min_w_0().whitespace_normal().child(s || " "))))
      .child(v_flex().flex_none().px(16).py(12).gap(8)
        .child(v_flex().id("bildirim-soru").max_h(120).overflow_y_scrollbar().child(soru))
        .when(Boolean(hata), (el) => el.child(hata))
        .when(this.hata === IZINDE, (el) => el.child(h_flex()
          .child(dugme("bildirim-izin", m("Terminali aç"), (cx) => this.terminal(cx)))))
        .child(h_flex().flex_wrap().gap(8).pt(4)
          .children(secenekler())
          .when(!gorev, (el) => el.child(dugme("bildirim-ac", m("Terminali aç"), (cx) => this.ac(cx), { birincil: true, kapali })))
          // Yanıt alanı seçeneklerle aynı satırda; sığmazsa alta iner.
          .when(Boolean(gorev && this.yanit), (el) => el.child(h_flex().flex_1().flex_basis(260).min_w(216).gap(8)
            .child(camAlan(h_flex().flex_1().min_w_0().h(36).px(12).items_center().rounded(kose("alan")).border_1().border_color(t.border).bg(t.raised))
              .child(Input.new(this.yanit).flex_1().text_color(t.foreground)))
            .child(dugme("bildirim-gonder", m("Gönder"), (cx) => this.serbestYanit(cx), { kapali })))))
        .when(Boolean(gorev), (el) => el.child(h_flex().child(baglanti("bildirim-ac", m("Görevi aç"), (cx) => this.ac(cx))))));
  }
}
