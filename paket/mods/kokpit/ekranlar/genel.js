// Genel bakış: seni bekleyenler, ajanlar, projeler ve kota özeti.
import { div } from "gpui-kit";
import { h_flex, v_flex, Button } from "gpui-base";
import { agents, checking, exec, notify, panes, readTextFile, run, settings, spaces, terminals, window } from "herdr";
import {
  acikGorevler, ajanTablosu, baglisizAjanlar, bekleme, bekleyenListesi, commitYok, depoVar, DURUMLAR, GIT_DURUM, GIT_LOG,
  gitCoz, gitHatasi, gitKomutu, gitTemizle, programAraci, semaSatirlari, yazanDagilimi,
} from "../cekirdek/ozet.js";
import { sureOnce } from "../cekirdek/sure.js";
import { PanoErisim } from "../ortak/pano.js";
import { soruYanitla, yerelTumAjanlar } from "../ortak/yanit.js";
import { kotaIzle, kotaVerisi } from "../ortak/kota-veri.js";
import { kotaNotu } from "../ortak/kota-gorunum.js";
import {
  ekranaGit, etkinEkran, listeDurumu, platform, projeAdi, projeler, projeSec, seciliProje, yeniProjeAc,
} from "../ortak/proje.js";
import { anahtar, aracKaresi, baslik, dugme, durumNoktasi, iskelet, mesaj } from "../ortak/parcalar.js";
import { ARAC_AD, DURUM_AD, OLCU, renk } from "../ortak/tema.js";

const GORUNUM = "kokpit.genel.gorunum";
const GIT_ARALIGI = 30_000;
const GENIS = 880;
const ASAMALAR = [["plan", "Plan"], ["yapiliyor", "Yapılıyor"], ["denetim", "Denetim"], ["bekliyor", "Seni bekliyor"], ["bitti", "Bitti"]];

const aracAdi = (a) => (a ? `${ARAC_AD[a.arac]}${a.model === "varsayılan" ? "" : ` ${a.model}`}` : "Seçilmedi");
const ajanAdi = (a) => a.pane_name || (a.tab_name ? `${a.space_name} / ${a.tab_name}` : a.address);
const programAdi = (a) => ARAC_AD[programAraci(a.program)] ?? a.program?.name ?? "Ajan";

function terminaleGit(ajan) {
  try {
    ekranaGit("terminal");
    // Bölmesiz alt ajan yerine onu başlatan terminal açılır.
    run("agent.focus", { terminal: ajan.ac });
    if (panes().some((p) => p.terminal === ajan.ac)) run("pane.focus", { terminal: ajan.ac });
  } catch (hata) {
    notify({ title: "Terminal açılamadı", body: String(hata?.message ?? hata), level: "error" });
  }
}

// Tıklanabilir, odaklanabilir kutu.
const kutu = (id, tikla) => {
  const t = renk();
  return Button.new(id).flex().cursor_pointer().border_1().border_color(t.border).rounded(OLCU.kose)
    .text_color(t.foreground).line_height(1.5)
    .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.accent))
    .on_click((_e, cx) => tikla(cx));
};

const bolum = (id, ad, sag = null) => v_flex().id(id).flex_none().gap(12).min_w_0()
  .child(h_flex().items_center().justify_between().gap(12).flex_wrap()
    .child(baslik(ad))
    .when(Boolean(sag), (el) => el.child(sag)));

function ajanEtiketi(id, ajan, etiket = ajanAdi(ajan)) {
  const t = renk();
  return kutu(id, () => terminaleGit(ajan)).w_full().min_w_0().items_center().gap(8).min_h(28).px(8).rounded(4)
    .bg(t.selected).text_size(13)
    .accessibility_label(`${programAdi(ajan)}, ${ajanAdi(ajan)}, ${DURUM_AD[ajan.status] ?? "Açık"}`)
    .child(aracKaresi(programAraci(ajan.program)))
    .child(div().flex_1().min_w_0().truncate().child(etiket))
    .child(durumNoktasi(ajan.status));
}

const gorunur = () => window()?.visible === true && etkinEkran() === "genel";

// Şemadaki düğüm: ajan açıksa terminaline gider, değilse kesik çizgili boş kutu.
function dugum(id, ajan, ust, alt) {
  const t = renk();
  const icerik = v_flex().w_full().min_w_0()
    .child(h_flex().items_center().gap(8).min_w_0()
      .when(Boolean(ajan), (el) => el.child(durumNoktasi(ajan.status)))
      .child(div().min_w_0().truncate().font_medium().child(ust)))
    .child(div().truncate().text_color(t.muted).child(alt));
  if (!ajan) return v_flex().flex_1().min_w_0().px(12).py(8).rounded(OLCU.kose).border_1().border_dashed()
    .border_color(t.border).text_size(13).text_color(t.muted).child(icerik);
  return kutu(id, () => terminaleGit(ajan)).flex_1().min_w_0().px(12).py(8).bg(t.raised).text_size(13)
    .when(ajan.status === "blocked", (el) => el.border_color(t.blocked))
    .accessibility_label(`${ust}, ${alt}, ${DURUM_AD[ajan.status] ?? "Açık"}`)
    .child(icerik);
}

// Bağlantı çizgisi, ucundaki ajanın durumunu gösterir; çalışırken yanıp söner.
function cizgi(id, ajan) {
  const t = renk();
  const c = ajan?.status === "blocked" ? t.blocked : ajan?.status === "working" ? t.working : t.track;
  const el = div().w(24).h(2).flex_none().bg(c);
  return ajan?.status === "working" ? el.id(id).loop("opacity", { from: 0.2, to: 1, period: 1200 }) : el;
}

export default class Genel {
  init(cx) {
    this.gorunum = localStorage.getItem(GORUNUM) === "tablo" ? "tablo" : "sema";
    this.genislik = 0;
    this.git = new Map();
    this.mesgul = new Set();
    this.yanitHata = new Map();
    this.erisim = new PanoErisim(() => {
      const secili = seciliProje();
      if (secili) return [secili.yol];
      return listeDurumu() === "loading" ? null : projeler().map((p) => p.yol);
    }, gorunur);
    this.sonVeri = null;
    kotaIzle(cx, "genel");
    if (checking()) return;
    cx.timer.after(0, (cx) => this.yokla(cx));
    cx.timer.every(250, (cx) => this.yokla(cx));
  }

  close() { this.erisim.kapat(); }

  gosterilen() {
    const secili = seciliProje();
    return secili ? [secili] : projeler();
  }

  projeSpaceleri() { return new Map(this.gosterilen().map((p) => [p.yol, p.spaceler])); }

  // Pano izleme ve git okuma yalnızca ekran görünürken; dönünce hemen okunur.
  yokla(cx) {
    if (!gorunur()) {
      this.erisim.kapat();
      for (const kayit of this.git.values()) kayit.zaman = -Infinity;
      return;
    }
    this.erisim.esitle(cx);
    this.gitYokla(cx);
  }

  gitYokla(cx) {
    if (listeDurumu() === "ready") gitTemizle(this.git, [...projeler(), ...this.gosterilen()].map((p) => p.yol));
    const simdi = Date.now();
    for (const { yol } of this.gosterilen()) {
      let kayit = this.git.get(yol);
      if (!kayit) this.git.set(yol, kayit = { veri: undefined, zaman: -Infinity, okunuyor: false });
      if (kayit.okunuyor || simdi - kayit.zaman < GIT_ARALIGI) continue;
      kayit.okunuyor = true;
      kayit.zaman = simdi;
      cx.spawn(async (cx) => {
        const veri = await this.gitOku(yol);
        kayit.okunuyor = false;
        // Yarıda bırakılan okuma dönünce yeniden yapılır.
        if (veri === undefined) {
          kayit.zaman = -Infinity;
          return;
        }
        if (JSON.stringify(veri) === JSON.stringify(kayit.veri)) return;
        kayit.veri = veri;
        cx.notify();
      });
    }
  }

  // Windows'ta metne güvenilmez. rev-parse sahiplik reddinde de 128 döner: "depo yok" demek için
  // üst klasörlerde .git de bulunmamalı.
  async gitBasarisiz(yol, git, sonuc) {
    if (platform() !== "windows") return gitHatasi(sonuc.stderr, sonuc.code);
    const depo = (await git(["rev-parse", "--git-dir"])).code === 0 || await depoVar(yol, readTextFile);
    return depo ? { hata: true } : null;
  }

  // null: git yok ya da depo değil; { hata }: okunamadı; undefined: ekran ya da seçim değişti.
  async gitOku(yol) {
    const git = (args) => exec(...gitKomutu(platform(), ["--no-optional-locks", "-C", yol, ...args]), { timeout: 10_000 });
    try {
      const durum = await git(GIT_DURUM);
      if (durum.code !== 0) return await this.gitBasarisiz(yol, git, durum);
      if (commitYok(durum.stdout)) return gitCoz(durum.stdout, "");
      if (!gorunur() || !this.gosterilen().some((p) => p.yol === yol)) return undefined;
      const log = await git(GIT_LOG);
      return log.code === 0 ? gitCoz(durum.stdout, log.stdout) : await this.gitBasarisiz(yol, git, log);
    } catch (e) {
      return gitHatasi(String(e?.message ?? e));
    }
  }

  yanitGonder(cx, k, metin, beklenen) {
    const id = `${k.yol}#${k.gorev.no}`;
    if (this.mesgul.has(id)) return;
    this.mesgul.add(id);
    this.yanitHata.delete(id);
    cx.spawn(async (cx) => {
      try {
        await soruYanitla(cx, this.erisim, k.yol, k.gorev, metin, beklenen);
      } catch (e) {
        this.yanitHata.set(id, String(e?.message ?? e));
      }
      this.mesgul.delete(id);
      cx.notify();
    });
    cx.notify();
  }

  panoHatalari(veri) {
    return mesaj("Bir pano açılamadı", veri.hatalar.map((h) => h.mesaj).join(" "), { hata: true });
  }

  soruKarti(k, simdi) {
    const t = renk();
    const { yol, gorev } = k;
    const id = `${yol}#${gorev.no}`;
    const kapali = this.mesgul.has(id);
    const adres = gorev.soru.ajan ?? gorev.yazanAjan;
    return v_flex().flex_none().gap(8).p(16).rounded(12).bg(t.blockbg).border_1().border_color(t.blocked).w_full()
      .child(h_flex().justify_between().gap(12)
        .child(kotaNotu(`T-${gorev.no} ${gorev.ad} · ${projeAdi(yol)}`).min_w_0().truncate())
        .child(kotaNotu(bekleme(simdi - gorev.soru.zaman)).flex_none()))
      .child(kotaNotu(adres ? `Ajan ${adres}` : "Ajan bağlı değil"))
      .child(div().w_full().text_size(16).font_medium().child(gorev.soru.metin))
      .child(h_flex().flex_wrap().gap(8).children(gorev.soru.secenekler.length
        // Uzun seçenek kartı taşırmasın, satıra bölünsün.
        ? gorev.soru.secenekler.map((s, i) => dugme(`genel-yanit-${id}-${i}`, div().min_w_0().child(s),
          (cx) => this.yanitGonder(cx, k, s, adres), { birincil: i === 0, kapali })
          .h_auto().min_h(OLCU.dugme).py(8).max_w_full().accessibility_label(s))
        : [dugme(`genel-yanitla-${id}`, "Görevlerde yanıtla", () => ekranaGit("gorevler"), { birincil: true })]))
      .when(this.yanitHata.has(id), (el) => el.child(kotaNotu(this.yanitHata.get(id), true)));
  }

  ajanKarti(ajan, simdi) {
    const t = renk();
    const proje = this.gosterilen().find((p) => p.spaceler.includes(ajan.space));
    return h_flex().flex_none().items_center().justify_between().gap(12).p(16).rounded(12).bg(t.blockbg)
      .border_1().border_color(t.blocked)
      .child(v_flex().flex_1().min_w_0().gap(4)
        .child(h_flex().items_center().gap(8).min_w_0()
          .child(aracKaresi(programAraci(ajan.program)))
          .child(div().min_w_0().truncate().font_medium().child(`${programAdi(ajan)} · ${ajanAdi(ajan)}`)))
        .child(kotaNotu([proje?.ad ?? ajan.space_name, Number.isFinite(ajan.since) ? bekleme(simdi - ajan.since) : null]
          .filter(Boolean).join(" · ")).truncate()))
      .child(dugme(`genel-terminal-${ajan.address}`, ajan.ac === ajan.address ? "Terminalde aç" : "Başlatan terminali aç",
        () => terminaleGit(ajan), { birincil: true }));
  }

  bekleyenler(veri, ajanlar, simdi) {
    const el = bolum("genel-bekleyen", "Seni bekleyenler");
    const durum = listeDurumu();
    if (durum === "loading" || veri.durum === "yukleniyor") return el.child(iskelet());
    if (durum === "unavailable") el.child(mesaj("Ajanlara ulaşılamadı", "Herdr çalışıyor mu, kontrol et.", { hata: true }));
    if (veri.hatalar.length) el.child(this.panoHatalari(veri));
    const liste = bekleyenListesi(veri.gorevler, ajanlar, this.projeSpaceleri());
    if (!liste.length) {
      return durum === "unavailable" || veri.hatalar.length ? el : el.child(div().text_color(renk().muted).child("Seni bekleyen yok"));
    }
    return el.child(v_flex().gap(8).children(liste.map((b) => (b.tur === "soru" ? this.soruKarti(b, simdi) : this.ajanKarti(b.ajan, simdi)))));
  }

  sema(veri, ajanlar) {
    const t = renk();
    const tumu = yerelTumAjanlar();
    const satirlar = semaSatirlari(veri.gorevler, tumu, this.projeSpaceleri());
    const yoneticili = satirlar.some((s) => s.yonetici);
    const govde = v_flex().gap(8);
    if (satirlar.length) govde.child(h_flex().gap(24).text_size(13).text_color(t.muted)
      .children((yoneticili ? ["Yönetici", "Yazan", "Denetleyen"] : ["Yazan", "Denetleyen"])
        .map((ad) => div().flex_1().min_w_0().truncate().child(ad))));
    else if (!veri.hatalar.length) govde.child(div().text_color(t.muted).child("Açık görev yok"));
    for (const { yol, gorev, yazan, denetleyen, yonetici } of satirlar) {
      const id = `${yol}#${gorev.no}`;
      const gorevAdi = `T-${gorev.no} ${gorev.ad}`;
      // Başka projenin terminali "bağlı değil", hiç bulunmayan "açık değil".
      const bos = (adres) => (adres && !tumu.some((a) => a.address === adres) ? "Ajan açık değil" : "Ajan bağlı değil");
      const satir = h_flex().id(`sema-${id}`).flex_none().items_center();
      if (yonetici) {
        satir.child(dugum(`yonetici-${id}`, yonetici, programAdi(yonetici), ajanAdi(yonetici)))
          .child(cizgi("cizgi-yazan", yazan));
      } else if (yoneticili) {
        // Sütunlar kaymasın diye boş yer.
        satir.child(div().flex_1().min_w_0().px(12).border_1().border_color("#00000000"))
          .child(div().w(24).flex_none());
      }
      govde.child(satir
        .child(dugum(`yazan-${id}`, yazan, aracAdi(gorev.yazan), yazan ? gorevAdi : `${gorevAdi} · ${bos(gorev.yazanAjan)}`))
        .child(cizgi("cizgi-denetleyen", denetleyen))
        .child(dugum(`denetleyen-${id}`, denetleyen, aracAdi(gorev.denetleyen), denetleyen ? gorevAdi : bos(gorev.denetleyenAjan))));
    }
    const bosta = baglisizAjanlar(satirlar, ajanlar);
    if (bosta.length) govde.child(v_flex().gap(4).pt(8)
      .child(kotaNotu("Göreve bağlı değil"))
      .child(h_flex().flex_wrap().gap(8).children(bosta.map((a) => div().w(200).child(ajanEtiketi(`bosta-${a.address}`, a, `${programAdi(a)} · ${ajanAdi(a)}`))))));
    return govde;
  }

  tablo(ajanlar) {
    const t = renk();
    const hucre = () => v_flex().flex_1().min_w_0().gap(4);
    const satir = () => h_flex().flex_none().items_start().gap(8).py(8).border_t_1().border_color(t.border);
    return v_flex()
      .child(h_flex().gap(8).pb(4).text_size(13)
        .child(div().w(96).flex_none().text_color(t.muted).child("Araç"))
        .children(DURUMLAR.map((d) => div().flex_1().min_w_0().truncate().text_color(t[d]).child(DURUM_AD[d]))))
      .children(ajanTablosu(ajanlar).map((s) => satir()
        .child(h_flex().w(96).flex_none().items_center().gap(8).min_h(28)
          .child(aracKaresi(s.arac)).child(div().truncate().child(ARAC_AD[s.arac] ?? "Diğer")))
        .children(DURUMLAR.map((d) => hucre().children(s.hucreler[d].map((a) => ajanEtiketi(`tablo-${a.address}`, a)))))));
  }

  dagilim(veri) {
    const t = renk();
    const el = v_flex().id("genel-dagilim").gap(8).pt(8).child(kotaNotu("Açık görevleri kim yazıyor"));
    if (veri.durum === "yukleniyor") return el.child(iskelet());
    const paylar = yazanDagilimi(veri.gorevler);
    if (!paylar.length) {
      return el.child(kotaNotu(veri.hatalar.length ? "Dağılım hesaplanamadı. Pano dosyasını düzelt." : "Yazanı seçilmiş açık görev yok.", veri.hatalar.length > 0));
    }
    return el
      .child(h_flex().gap(4).h(8).children(paylar.map((p) =>
        div().h(8).flex_grow(p.sayi).flex_basis(0).rounded(2).bg(t[p.arac]))))
      .child(h_flex().flex_wrap().gap(16).text_size(13).children(paylar.map((p) =>
        h_flex().items_center().gap(8).child(aracKaresi(p.arac))
          .child(`${ARAC_AD[p.arac]} ${p.sayi} görev · %${Math.round(p.oran * 100)}`))));
  }

  ajanlar(veri, ajanlar) {
    const secici = anahtar("genel-gorunum", [["sema", "Şema"], ["tablo", "Tablo"]], this.gorunum, (deger, cx) => {
      this.gorunum = deger;
      localStorage.setItem(GORUNUM, deger);
      cx.notify();
    }).flex_none();
    const el = bolum("genel-ajanlar", "Ajanlar", secici);
    const durum = listeDurumu();
    if (durum === "loading" || veri.durum === "yukleniyor") return el.child(iskelet());
    if (durum === "unavailable") el.child(mesaj("Ajanlar gösterilemedi", "Ajan listesi alınamadı. Herdr çalışıyor mu, kontrol et.", { hata: true }));
    if (veri.hatalar.length) el.child(this.panoHatalari(veri));
    if (durum !== "unavailable") {
      if (!ajanlar.length && !acikGorevler(veri.gorevler).length) {
        if (!veri.hatalar.length) el.child(mesaj("Çalışan ajan yok", "Bir görev başlayınca yönetici ve ajanlar burada görünür."));
      } else el.child(this.gorunum === "sema" ? this.sema(veri, ajanlar)
        : ajanlar.length ? this.tablo(ajanlar) : div().text_color(renk().muted).child("Açık ajan yok"));
    }
    return el.child(this.dagilim(veri));
  }

  projeKarti(p, veri, tumu, simdi) {
    const t = renk();
    const gorevler = veri.gorevler.filter((k) => k.yol === p.yol);
    const hata = veri.hatalar.find((h) => h.yol === p.yol);
    const sayilar = ASAMALAR.map(([asama, ad]) => [asama, ad, gorevler.filter((k) => k.gorev.asama === asama).length]);
    const ajanlar = tumu.filter((a) => p.spaceler.includes(a.space));
    const bekleyen = ajanlar.filter((a) => a.status === "blocked").length;
    const git = this.git.get(p.yol)?.veri;
    const renkler = { plan: t.track, yapiliyor: t.accent, denetim: t.accent, bekliyor: t.blocked, bitti: t.done };
    const satir = (metin) => div().w_full().truncate().text_size(13).text_color(t.muted).child(metin);
    const dal = git?.dal ?? p.dal;
    return kutu(`genel-proje-${p.yol}`, () => {
      projeSec(p.yol);
      ekranaGit("gorevler");
    }).flex_col().items_start().justify_start().flex_1().min_w(236).gap(4).p(16).rounded(12).bg(t.raised)
      .accessibility_label(`${p.ad} projesinin görevleri`)
      .child(div().w_full().truncate().text_size(15).font_semibold().child(p.ad))
      .when(Boolean(dal), (el) => el.child(satir(dal)))
      .when(git === undefined, (el) => el.child(satir("Git okunuyor…")))
      .when(Boolean(git?.hata), (el) => el.child(satir("Git okunamadı").text_color(t.blocked)))
      .when(Boolean(git && !git.hata), (el) => el
        .child(satir(git.commit ? `${git.commit.ileti} · ${sureOnce(git.commit.zaman, simdi)}` : "Henüz commit yok"))
        .child(satir(git.degisen ? `${git.degisen} dosya commit bekliyor` : "Commit bekleyen dosya yok")))
      .when(gorevler.length > 0, (el) => el.child(h_flex().w_full().gap(4).h(4).my(8).children(sayilar.filter((s) => s[2]).map(([asama, , sayi]) =>
        div().h(4).flex_grow(sayi).flex_basis(0).rounded(2).bg(renkler[asama]).when(asama === "denetim", (el) => el.opacity(0.5))))))
      .child(hata ? div().text_size(13).text_color(t.blocked).child("Pano okunamadı")
        : satir(gorevler.length ? sayilar.filter((s) => s[2]).map(([, ad, sayi]) => `${ad} ${sayi}`).join(" · ") : "Görev yok"))
      .child(h_flex().gap(12).text_size(13)
        .child(div().text_color(t.muted).child(`${ajanlar.length} açık ajan`))
        .when(bekleyen > 0, (el) => el.child(div().text_color(t.blocked).child(`${bekleyen} bekliyor`))));
  }

  projeBolumu(veri, ajanlar, simdi) {
    const el = bolum("genel-projeler", "Projeler");
    const durum = listeDurumu();
    if (durum === "loading" || veri.durum === "yukleniyor") return el.child(iskelet());
    if (durum === "unavailable") el.child(mesaj("Açık projeler okunamadı", "herdr-core'a ulaşılamıyor. Herdr'ı yeniden başlat.", { hata: true }));
    const liste = this.gosterilen();
    if (!liste.length) return el.child(kotaNotu("Gösterilecek proje yok."));
    return el.child(h_flex().flex_wrap().items_stretch().gap(12).children(liste.map((p) => this.projeKarti(p, veri, ajanlar, simdi))));
  }

  kota() {
    const t = renk();
    const veri = kotaVerisi();
    const haftalik = (arac) => {
      const kayit = arac.durum === "tamam" || arac.durum === "hata" || veri.hata ? arac.sonIyi : null;
      const yuzde = kayit?.pencereler.find((p) => p.id === "hafta")?.yuzde;
      if (!Number.isFinite(yuzde)) return "veri yok";
      return `%${Math.round(yuzde)}${veri.hata || arac.durum === "hata" ? " (eski)" : ""}`;
    };
    const icerik = veri.araclar?.length
      ? h_flex().w_full().flex_wrap().gap(12).children(veri.araclar.map((a) => h_flex().items_center().gap(8)
        .child(aracKaresi(a.id)).child(`${a.ad ?? ARAC_AD[a.id]} ${haftalik(a)}`)))
      : veri.hata ? null : kotaNotu(veri.araclar ? "Kullanım verisi yok." : "Kota okunuyor…");
    const hatalar = veri.hata ? [`Kota okunamadı. ${veri.hata}`]
      : (veri.araclar ?? []).filter((a) => a.durum === "hata").map((a) => `${a.ad ?? ARAC_AD[a.id]}: ${a.mesaj ?? "okunamadı"}`);
    return bolum("genel-kota", "Haftalık kota")
      .child(kutu("genel-kota-ac", () => ekranaGit("kullanim")).w_full().p(12).text_size(13)
        .accessibility_label("Kullanım ekranını aç")
        .child(v_flex().w_full().gap(8)
          .when(Boolean(icerik), (el) => el.child(icerik))
          .children(hatalar.map((h) => kotaNotu(h, true)))));
  }

  render() {
    const t = renk();
    const kok = v_flex().id("genel").size_full().min_w_0().overflow_y_scrollbar().p(OLCU.bosluk)
      .text_size(14).text_color(t.foreground)
      .on_size_change(({ width }, cx) => {
        const yeni = Math.round(width / settings().zoom);
        if (yeni === this.genislik) return;
        this.genislik = yeni;
        cx.notify();
      });
    if (listeDurumu() === "ready" && !projeler().length && !seciliProje()) {
      return kok.child(mesaj("Henüz proje yok", "Başlamak için bir proje ekle.", {
        eylem: dugme("genel-yeni-proje", "Yeni proje ekle", () => yeniProjeAc(), { birincil: true }),
      }));
    }
    const simdi = Date.now();
    // Ekrana dönünce pano yeniden okunurken son görüntü kalsın.
    let veri = this.erisim.oku();
    const secim = this.gosterilen().map((p) => p.yol).join("\n");
    if (veri.durum !== "yukleniyor") this.sonVeri = { secim, veri };
    else if (this.sonVeri?.secim === secim) veri = this.sonVeri.veri;
    const secili = seciliProje();
    const tumu = yerelTumAjanlar();
    const ajanlar = secili ? tumu.filter((a) => secili.spaceler.includes(a.space)) : tumu;
    const genis = this.genislik >= GENIS;
    const sol = v_flex().min_w_0().gap(32)
      .child(this.bekleyenler(veri, ajanlar, simdi))
      .child(this.ajanlar(veri, ajanlar))
      .child(this.projeBolumu(veri, tumu, simdi));
    // Sol sütuna açık genişlik: esnek bırakılırsa satırlar en dar haline göre ölçülüp kartlar uzuyor.
    return kok.child((genis ? h_flex().items_start() : v_flex()).flex_none().w_full().gap(32)
      .child(genis ? sol.flex_none().w(this.genislik - 2 * OLCU.bosluk - 32 - 288) : sol.w_full())
      .child(v_flex().flex_none().when(genis, (el) => el.w(288)).child(this.kota())));
  }
}
