import { m } from "../cekirdek/dil.js";
import { onayBekliyor } from "../cekirdek/gorev-durum.js";
// Genel bakış: seni bekleyenler, ajanlar, projeler; sağda kullanım ve yazan dağılımı.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input } from "gpui-base";
import { checking, exec, notify, panes, readTextFile, run, settings, window } from "herdr";
import {
  ARACLAR, bekleme, commitYok, depoVar, DURUMLAR, GIT_DURUM, GIT_LOG,
  gitCoz, gitHatasi, gitKomutu, gitTemizle, programAraci, semaSatirlari,
} from "../cekirdek/ozet.js";
import { sureOnce } from "../cekirdek/sure.js";
import { PanoErisim } from "../ortak/pano.js";
import { soruYanitla, yerelTumAjanlar, projeAjani } from "../ortak/yanit.js";
import { kotaIzle } from "../ortak/kota-veri.js";
import { kotaBasligi, kotaIcerigi, kotaNotu } from "../ortak/kota-gorunum.js";
import { ekranaGit, etkinEkran, listeDurumu, platform, projeAdi, projeler, projeSec, seciliProje, yeniProjeAc } from "../ortak/proje.js";
import { bekleyenler } from "../ortak/bildirimler.js";
import { bosaltilir, Taslaklar } from "../cekirdek/etkilesim.js";
import { soruKimligi } from "../cekirdek/hiz.js";
import { ajanAdi, ajanCipi, anahtar, aracAdi, aracKaresi, baglanti, baslik, camAcik, camAlan, camBolum, camEtiket, camKart, camNot, dugme, durumNoktasi, iskelet, kose, mesaj, sayfaDolgusu } from "../ortak/parcalar.js";
import { ARAC_AD, DURUM_AD, OLCU, renk } from "../ortak/tema.js";

const GORUNUM = "agent-paddock.genel.gorunum";
const GIT_ARALIGI = 30_000;
const GENIS = 712;
const SAG = 288;
// Ajan şemasında satır yüksekliği; çizgiler düğümlerin ortasına bağlanır.
const SATIR = 72;

function terminaleGit(ajan) {
  try {
    ekranaGit("terminal");
    // Bölmesiz alt ajan yerine onu başlatan terminal açılır.
    run("agent.focus", { terminal: ajan.ac });
    if (panes().some((p) => p.terminal === ajan.ac)) run("pane.focus", { terminal: ajan.ac });
  } catch (hata) {
    notify({ title: m("Terminal açılamadı"), body: String(hata?.message ?? hata), level: "error" });
  }
}

// kartsiz: başlık bir kartın içinde değil, doğrudan arka planın üstünde.
const bolum = (id, ad, sag = null, boy = null, { kartsiz = false } = {}) => v_flex().id(id).flex_none().min_w_0()
  .child(h_flex().items_center().justify_between().gap(12).when(Boolean(boy), (el) => el.h(boy)).mb(12)
    .child(kartsiz ? camEtiket(baslik(ad)) : baslik(ad))
    .when(Boolean(sag), (el) => el.child(sag)));

const gorunur = () => window()?.visible === true && etkinEkran() === "genel";

// Şema düğümü: ajan açıksa terminaline gider, değilse kesik çizgili boş kutu.
function dugum(id, ajan, arac, ust, alt, bekliyor = false) {
  const t = renk();
  const satir = () => div().w_full().min_w_0().truncate();
  const icerik = v_flex().w_full().min_w_0().items_start().line_height("20px")
    .child(h_flex().w_full().items_center().gap(8).min_w_0()
      .when(Boolean(ajan), (el) => el.child(aracKaresi(arac)))
      .child(div().min_w_0().truncate().when(Boolean(ajan), (el) => el.font_medium()).child(ust)))
    .child(satir().text_color(t.muted).child(alt));
  if (!ajan) return v_flex().w_full().px(12).py(8).rounded(kose("icKart")).border_1().border_dashed()
    .border_color(t.border).text_size(13).text_color(t.muted).child(icerik);
  const kutu = camKart(Button.new(id).flex().flex_col().w_full().px(12).py(8).rounded(kose("icKart")).cursor_pointer()
    .bg(t.raised).border_1().border_color(bekliyor ? t.blocked : t.border).text_size(13).text_color(t.foreground)
    .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.odak))
    .accessibility_label(`${ust}, ${alt}, ${bekliyor ? m(DURUM_AD.blocked) : m(DURUM_AD[ajan.status] ?? m("Açık"))}`)
    .on_click(() => terminaleGit(ajan))
    .child(icerik), { secili: true, tur: "icKart" });
  return bekliyor ? kutu.border_color(t.blocked) : kutu;
}

export default class Genel {
  init(cx) {
    this.gorunum = localStorage.getItem(GORUNUM) === "tablo" ? "tablo" : "sema";
    this.genislik = 0;
    this.git = new Map();
    this.mesgul = new Set();
    this.yanitHata = new Map();
    // Soru kartlarının yanıt alanları ve çizildikleri andaki hedefleri.
    this.taslaklar = new Taslaklar();
    this.cizilen = new Map();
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
    this.girdiKur(cx);
  }

  // Taslaklar silinmez: proje süzgeci değişip dönülünce metin yerinde durur.
  girdiKur(cx) {
    let degisti = false;
    for (const { yol, gorev } of this.erisim.oku().gorevler) {
      degisti = this.taslaklar.kur(yol, gorev, (anahtar) => {
        const girdi = InputState.new({ placeholder: m("Başka bir yanıt yaz") });
        girdi.on("submit", (_e, cx) => this.serbestYanit(cx, anahtar));
        return girdi;
      }) || degisti;
    }
    this.taslaklar.birak(this.erisim.oku(), this.erisim.yollar());
    if (degisti) cx.notify();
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
    const id = soruKimligi(k.yol, k.gorev);
    if (this.mesgul.has(id)) return;
    this.mesgul.add(id);
    this.yanitHata.delete(id);
    cx.spawn(async (cx) => {
      try {
        await soruYanitla(cx, this.erisim, k.yol, k.gorev, metin.trim(), beklenen);
        const girdi = this.taslaklar.al(k.yol, k.gorev);
        if (bosaltilir(girdi?.value(), metin)) girdi.set_value("");
      } catch (e) {
        this.yanitHata.set(id, String(e?.message ?? e));
      }
      this.mesgul.delete(id);
      cx.notify();
    });
    cx.notify();
  }

  serbestYanit(cx, id) {
    const kart = this.cizilen.get(id);
    const metin = kart && this.taslaklar.al(kart.k.yol, kart.k.gorev)?.value();
    if (metin?.trim()) this.yanitGonder(cx, kart.k, metin, kart.adres);
  }

  panoHatalari(veri) {
    return mesaj(m("Bir pano açılamadı"), veri.hatalar.map((h) => h.mesaj).join(" "), { hata: true });
  }

  // Seni bekleyen kartının iskeleti. sakin: biten işin onayı, turuncu değil.
  bekleyenKart(sakin) {
    const t = renk();
    return camKart(v_flex().flex_none().w_full().p(16).rounded(kose("kart")).border_1()
      .bg(sakin ? t.raised : t.blockbg).border_color(sakin ? t.border : t.blockCizgi), { uyari: !sakin });
  }

  kartUstu(arac, ad, proje, sagda) {
    const t = renk();
    return h_flex().w_full().justify_between().gap(12).text_size(13).text_color(t.muted)
      .child(h_flex().items_center().gap(8).min_w_0()
        .child(aracKaresi(arac))
        .child(div().min_w_0().truncate().child(`${ad}, ${proje}`)))
      .when(Boolean(sagda), (el) => el.child(div().flex_none().child(sagda)));
  }

  soruKarti(k, simdi) {
    const t = renk();
    const { yol, gorev } = k;
    const id = soruKimligi(yol, gorev);
    const kapali = this.mesgul.has(id);
    const adres = gorev.soru.ajan ?? gorev.yazanAjan;
    // Yalnızca sorunun projesindeki ajan: adres başka projede yeniden kullanılmış olabilir.
    const ajan = projeAjani(yol, adres);
    const girdi = this.taslaklar.al(yol, gorev);
    this.cizilen.set(id, { k, adres });
    const aciklama = gorev.soru.aciklama;
    return this.bekleyenKart(onayBekliyor(gorev))
      .child(this.kartUstu(programAraci(ajan?.program) ?? gorev.yazan?.arac,
        ajan ? ajanAdi(ajan) : adres ?? m("Ajan bağlı değil"), projeAdi(yol), bekleme(simdi - gorev.soru.zaman)))
      .child(div().w_full().py(4).text_size(16).line_height("24px").font_medium().child(gorev.soru.metin))
      .when(Boolean(aciklama || ajan), (el) => el.child(h_flex().w_full().items_start().justify_between().gap(12)
        .child(kotaNotu(aciklama ?? "").flex_1().min_w_0())
        .when(Boolean(ajan), (el) => el.child(baglanti(`genel-terminal-${id}`, m("Terminali aç"), () => terminaleGit(ajan)).h(20)))))
      .child(h_flex().flex_wrap().gap(8).pt(12)
        // Uzun seçenek kartı taşırmasın, satıra bölünsün.
        .children(gorev.soru.secenekler.map((s, i) => dugme(`genel-yanit-${id}-${i}`, div().min_w_0().child(s),
          (cx) => this.yanitGonder(cx, k, s, adres), { birincil: i === 0, kapali })
          .h_auto().min_h(OLCU.dugme).py(4).max_w_full().accessibility_label(s)))
        .when(Boolean(girdi), (el) => el.child(h_flex().flex_1().flex_basis(180).min_w(180).gap(8)
          .child(camAlan(h_flex().flex_1().min_w_0().h(OLCU.dugme).px(12).items_center().rounded(kose("alan"))
            .border_1().border_color(t.border).bg(t.raised)
            .child(Input.new(girdi).flex_1().text_color(t.foreground))))
          .child(dugme(`genel-gonder-${id}`, m("Gönder"), (cx) => this.serbestYanit(cx, id), { kapali })))))
      .when(this.yanitHata.has(id), (el) => el.child(kotaNotu(this.yanitHata.get(id), true).pt(8)));
  }

  ajanKarti(ajan, simdi) {
    const proje = this.gosterilen().find((p) => p.spaceler.includes(ajan.space));
    return this.bekleyenKart(false)
      .child(this.kartUstu(programAraci(ajan.program), ajanAdi(ajan), proje?.ad ?? ajan.space_name,
        Number.isFinite(ajan.since) ? bekleme(simdi - ajan.since) : null))
      .child(div().py(4).text_size(16).line_height("24px").font_medium().child(m("Ajan seni bekliyor.")))
      .child(h_flex().pt(12).child(dugme(`genel-bekleyen-${ajan.address}`,
        ajan.ac === ajan.address ? m("Terminali aç") : m("Başlatan terminali aç"), () => terminaleGit(ajan), { birincil: true })));
  }

  bekleyenBolumu(veri, liste, simdi) {
    const el = bolum("genel-bekleyen", m("Seni bekleyenler"), null, 36, { kartsiz: true });
    const durum = listeDurumu();
    if (durum === "loading" || veri.durum === "yukleniyor") return el.child(iskelet());
    if (durum === "unavailable") el.child(mesaj(m("Ajanlara ulaşılamadı"), m("Herdr çalışıyor mu, kontrol et."), { hata: true }));
    if (veri.hatalar.length) el.child(this.panoHatalari(veri));
    if (!liste.length) {
      return durum === "unavailable" || veri.hatalar.length ? el
        : el.child(mesaj(m("Seni bekleyen yok"), m("Bir ajan soru sorunca veya işi bitirince burada görünür.")));
    }
    // Biten işin onayı, işi durduran soruların altına iner.
    const onay = (b) => Number(b.tur === "soru" && onayBekliyor(b.gorev));
    return el.child(v_flex().gap(12).children([...liste].sort((a, b) => onay(a) - onay(b)).map((b) => (b.tur === "soru" ? this.soruKarti(b, simdi) : this.ajanKarti(b.ajan, simdi)))));
  }

  // Panoda sorusu bekleyen ajan, bildirdiği durum ne olursa olsun "seni bekliyor" sayılır.
  durumu(ajan) { return this.soranlar.has(ajan.address) ? "blocked" : ajan.status; }

  sema(veri, en) {
    const t = renk();
    // Yalnızca ajanı çalışan görevler çizilir.
    const satirlar = semaSatirlari(veri.gorevler, this.tumu, this.projeSpaceleri())
      .filter((s) => s.yazan || (s.gorev.asama === "denetim" && s.denetleyen));
    if (!satirlar.length) return mesaj(m("Çalışan ajan yok"), m("Bir görev başlayınca yönetici ve ajanlar burada görünür."), { tur: "icKart" });
    // Yönetici: satırlardaki ajanların çoğunu başlatan ajan (başka projede olabilir).
    const usta = (s) => (s.yazan ?? s.denetleyen)?.parent;
    const sayilar = new Map();
    for (const s of satirlar) if (usta(s)) sayilar.set(usta(s), (sayilar.get(usta(s)) ?? 0) + 1);
    const [yoneticiAdresi, yonetilen] = [...sayilar].sort((a, b) => b[1] - a[1])[0] ?? [];
    const yonetici = this.tumu.find((a) => a.address === yoneticiAdresi) ?? null;

    const bosluk = Math.round(en * 0.11);
    const sutun = Math.floor((en - (yonetici ? 2 : 1) * bosluk) / (yonetici ? 3 : 2));
    const yazanX = yonetici ? sutun + bosluk : 0;
    const denetleyenX = yazanX + sutun + bosluk;
    const yuzde = (deger, tam) => `${(deger / tam) * 100}%`;
    const boy = satirlar.length * SATIR;
    const cizgiler = div().absolute().top(0).left(0).size_full();
    const ciz = (x1, y1, x2, y2, c, kesik) => {
      const orta = yuzde((x1 + x2) / 2, en);
      let yol = PathBuilder.stroke(2).move_to(yuzde(x1, en), yuzde(y1, boy))
        .cubic_bezier_to(yuzde(x2, en), yuzde(y2, boy), orta, yuzde(y1, boy), orta, yuzde(y2, boy));
      if (kesik) yol = yol.dash_array([6, 6]);
      cizgiler.child(globalThis.window.paint_path(yol.build(), c).absolute().top(0).left(0).size_full());
    };
    satirlar.forEach((s, i) => {
      const y = i * SATIR + SATIR / 2;
      const bekliyor = s.yazan && this.durumu(s.yazan) === "blocked";
      if (yonetici && usta(s) === yoneticiAdresi) {
        ciz(sutun, boy / 2, yazanX, y, !s.yazan ? t.track : bekliyor ? t.blocked : t[programAraci(s.yazan.program)] ?? t.muted,
          Boolean(s.yazan) && !bekliyor);
      }
      const denetim = s.gorev.asama === "denetim" && s.denetleyen;
      ciz(yazanX + sutun, y, denetleyenX, y, denetim ? t[programAraci(s.denetleyen.program)] ?? t.muted : t.track, Boolean(denetim));
    });

    const yerlestir = (x, y, h, icerik) => div().absolute().top(y).left(x).w(sutun).h(h).flex().items_center().child(icerik);
    const alan = div().relative().w(en).h(boy).child(cizgiler);
    if (yonetici) {
      alan.child(yerlestir(0, 0, boy, dugum("yonetici", yonetici, programAraci(yonetici.program),
        ARAC_AD[programAraci(yonetici.program)] ?? ajanAdi(yonetici), m("{n} görevi yönetiyor", { n: yonetilen }), this.durumu(yonetici) === "blocked")));
    }
    satirlar.forEach(({ yol, gorev, yazan, denetleyen }, i) => {
      const id = `${yol}#${gorev.no}`;
      const denetim = gorev.asama === "denetim";
      alan.child(yerlestir(yazanX, i * SATIR, SATIR, dugum(`yazan-${id}`, yazan, programAraci(yazan?.program), aracAdi(gorev.yazan),
        yazan ? gorev.ad : m("Yazma bitti: {ad}", { ad: gorev.ad }), yazan ? this.durumu(yazan) === "blocked" : false)));
      const dal = denetim ? denetleyen : null;
      alan.child(yerlestir(denetleyenX, i * SATIR, SATIR, dugum(`denetleyen-${id}`, dal, programAraci(dal?.program),
        dal ? aracAdi(gorev.denetleyen) : ARAC_AD[gorev.denetleyen?.arac] ?? m("Seçilmedi"),
        dal ? gorev.ad : denetim ? m("Ajan bağlı değil")
          : onayBekliyor(gorev) ? m("Denetim geçti") : m("Sırada"), dal ? this.durumu(dal) === "blocked" : false)));
    });

    return v_flex()
      .child(h_flex().gap(bosluk).pb(4).text_size(13).text_color(t.muted)
        .children((yonetici ? ["Yönetici", "Yazan", "Denetleyen"] : ["Yazan", "Denetleyen"]).map((ad) => div().w(sutun).child(m(ad)))))
      .child(alan);
  }

  // Satırlar proje, sütunlar durum; bekleyeni olan proje üstte.
  tablo(ajanlar) {
    const t = renk();
    const hucre = () => div().flex_1().flex_basis(0).min_w_0().px(8);
    const satirlar = this.gosterilen().map((p) => ({ p, liste: ajanlar.filter((a) => p.spaceler.includes(a.space)) }))
      .sort((a, b) => b.liste.filter((x) => this.durumu(x) === "blocked").length - a.liste.filter((x) => this.durumu(x) === "blocked").length);
    return v_flex()
      .child(h_flex().py(4).child(hucre().text_size(13).text_color(t.muted).child(m("Proje")))
        .children(DURUMLAR.map((d) => hucre().child(durumNoktasi(d, { yazili: true })))))
      .children(satirlar.map(({ p, liste }) => h_flex().items_start().py(8).border_t_1().border_color(t.border)
        .child(hucre().font_medium().truncate().child(p.ad))
        .children(DURUMLAR.map((d) => hucre().child(v_flex().gap(4).children(liste.filter((a) => this.durumu(a) === d)
          .map((a) => ajanCipi(`tablo-${a.address}`, { arac: programAraci(a.program), ad: ajanAdi(a), durum: d })
            .w_full().on_click(() => terminaleGit(a)))))))));
  }

  ajanBolumu(veri, ajanlar, en) {
    const secici = anahtar("genel-gorunum", [["sema", m("Şema")], ["tablo", m("Tablo")]], this.gorunum, (deger, cx) => {
      this.gorunum = deger;
      localStorage.setItem(GORUNUM, deger);
      cx.notify();
    }).flex_none();
    const el = bolum("genel-ajanlar", m("Ajanlar"), secici);
    const durum = listeDurumu();
    if (durum === "loading" || veri.durum === "yukleniyor") return el.child(iskelet());
    if (durum === "unavailable") return el.child(mesaj(m("Ajanlar gösterilemedi"), m("Ajan listesi alınamadı. Herdr çalışıyor mu, kontrol et."), { hata: true, tur: "icKart" }));
    if (veri.hatalar.length) el.child(this.panoHatalari(veri));
    if (this.gorunum === "sema") return el.child(this.sema(veri, en));
    return el.child(ajanlar.length ? this.tablo(ajanlar)
      : mesaj(m("Çalışan ajan yok"), m("Bir görev başlayınca yönetici ve ajanlar burada görünür."), { tur: "icKart" }));
  }

  dagilim(veri) {
    const t = renk();
    const el = bolum("genel-dagilim", m("Görevleri kim yazıyor"));
    if (veri.durum === "yukleniyor") return el.child(iskelet());
    const paylar = ARACLAR.map((arac) => ({ arac, sayi: veri.gorevler.filter((k) => k.gorev.yazan?.arac === arac).length }))
      .filter((p) => p.sayi);
    if (!paylar.length) {
      return el.child(kotaNotu(veri.hatalar.length ? m("Dağılım hesaplanamadı. Pano dosyasını düzelt.") : m("Bu projede görev yok."), veri.hatalar.length > 0));
    }
    return el
      .child(h_flex().gap(4).h(8).children(paylar.map((p) =>
        div().h(8).flex_grow(p.sayi).flex_basis(0).rounded(2).bg(t[p.arac]))))
      .child(h_flex().flex_wrap().gap_x(12).gap_y(4).pt(8).text_size(13).text_color(t.muted).children(paylar.map((p) =>
        h_flex().items_center().gap(8).child(aracKaresi(p.arac)).child(`${ARAC_AD[p.arac]} ${p.sayi}`))));
  }

  projeKutusu(p, veri, tumu, bekleyen, simdi) {
    const t = renk();
    const gorevler = veri.gorevler.filter((k) => k.yol === p.yol);
    const hata = veri.hatalar.find((h) => h.yol === p.yol);
    const paylar = [["plan", "Plan", t.track], ["yapiliyor", "Yapılıyor", t.accent], ["denetim", "Denetim", t.accent],
      ["bekliyor", "Seni bekliyor", t.blocked], ["bitti", "Bitti", t.done]]
      .map(([asama, ad, c]) => ({ asama, ad, c, sayi: gorevler.filter((k) => k.gorev.asama === asama).length }))
      .filter((s) => s.sayi);
    const calisan = tumu.filter((a) => p.spaceler.includes(a.space) && this.durumu(a) === "working").length;
    const sira = bekleyen.filter((b) => (b.tur === "soru" ? b.yol === p.yol : p.spaceler.includes(b.ajan.space))).length;
    const git = this.git.get(p.yol)?.veri;
    const satir = (metin) => div().w_full().truncate().text_size(13).text_color(t.muted).child(metin);
    const dal = git?.dal ?? p.dal;
    const ne = git?.commit ? (simdi - git.commit.zaman < 60_000 ? git.commit.ileti : `${git.commit.ileti}, ${sureOnce(git.commit.zaman, simdi)}`) : m("Henüz commit yok");
    const bitti = gorevler.filter((k) => k.gorev.asama === "bitti").length;
    return camKart(Button.new(`genel-proje-${p.yol}`).flex().flex_col().items_start().justify_start().flex_1().flex_basis(236).min_w(236)
      .p(16).rounded(kose("kart")).bg(t.raised).border_1().border_color(t.border).cursor_pointer().text_color(t.foreground)
      .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.odak))
      .accessibility_label(m("{ad} projesinin görevleri", { ad: p.ad }))
      .on_click(() => {
        projeSec(p.yol);
        ekranaGit("gorevler");
      })
      // Button satır yüksekliğini sıfırlıyor; içerik kendi sütununda.
      .child(v_flex().w_full().items_start().line_height("20px")
      .child(div().w_full().truncate().text_size(15).font_semibold().child(p.ad))
      .when(Boolean(dal), (el) => el.child(div().w_full().truncate().text_size(12).font_family("JetBrains Mono").text_color(t.muted).child(dal)))
      .when(git === undefined, (el) => el.child(satir(m("Git okunuyor…"))))
      .when(Boolean(git?.hata), (el) => el.child(satir(m("Git okunamadı")).text_color(t.blocked)))
      .when(Boolean(git && !git.hata), (el) => el
        .child(satir(ne))
        .child(satir(git.degisen ? m("{n} dosya commit bekliyor", { n: git.degisen }) : m("Commit bekleyen dosya yok"))))
      .child(h_flex().w_full().gap(4).h(8).my(12).children(paylar.map((s) =>
        div().h(8).flex_grow(s.sayi).flex_basis(0).rounded(2).bg(s.c).when(s.asama === "denetim", (el) => el.opacity(0.5)))))
      .child(hata ? satir(m("Pano okunamadı")).text_color(t.blocked)
        : satir(gorevler.length ? m("{n} görevden {bitti} bitti", { n: gorevler.length, bitti }) : m("Görev yok")))
      .child(h_flex().gap(16).pt(4)
        .when(calisan > 0, (el) => el.child(durumNoktasi("working", { metin: m("{n} çalışıyor", { n: calisan }) })))
        .when(sira > 0, (el) => el.child(durumNoktasi("blocked", { metin: m("{n} bekliyor", { n: sira }) }))))));
  }

  projeBolumu(veri, tumu, bekleyen, simdi) {
    const el = bolum("genel-projeler", m("Projeler"), null, null, { kartsiz: true });
    const durum = listeDurumu();
    if (durum === "loading" || veri.durum === "yukleniyor") return el.child(iskelet());
    if (durum === "unavailable") el.child(mesaj(m("Açık projeler okunamadı"), m("herdr-core'a ulaşılamıyor. Herdr'ı yeniden başlat."), { hata: true }));
    const liste = this.gosterilen();
    if (!liste.length) return el.child(camNot(kotaNotu(m("Gösterilecek proje yok."))));
    return el.child(h_flex().flex_wrap().items_stretch().gap(12).children(liste.map((p) => this.projeKutusu(p, veri, tumu, bekleyen, simdi))));
  }

  render() {
    const t = renk();
    const kok = v_flex().id("genel").size_full().min_w_0().overflow_y_scrollbar().p(sayfaDolgusu())
      .text_size(14).line_height("20px").text_color(t.foreground)
      .on_size_change(({ width }, cx) => {
        const yeni = Math.round(width / settings().zoom);
        if (yeni === this.genislik) return;
        this.genislik = yeni;
        cx.notify();
      });
    if (listeDurumu() === "ready" && !projeler().length && !seciliProje()) {
      return kok.child(mesaj(m("Henüz proje yok"), m("Başlamak için bir proje ekle."), {
        eylem: dugme("genel-yeni-proje", m("Yeni proje ekle"), () => yeniProjeAc(), { birincil: true }),
      }));
    }
    const simdi = Date.now();
    // Ekrana dönünce pano yeniden okunurken son görüntü kalsın.
    let veri = this.erisim.oku();
    const secim = this.gosterilen().map((p) => p.yol).join("\n");
    if (veri.durum !== "yukleniyor") this.sonVeri = { secim, veri };
    else if (this.sonVeri?.secim === secim) veri = this.sonVeri.veri;
    const secili = seciliProje();
    this.tumu = yerelTumAjanlar();
    const ajanlar = secili ? this.tumu.filter((a) => secili.spaceler.includes(a.space)) : this.tumu;
    this.soranlar = new Set(veri.gorevler.filter((k) => k.gorev.soru).map((k) => k.gorev.soru.ajan ?? k.gorev.yazanAjan));
    this.cizilen.clear();
    const bekleyen = bekleyenler(veri.gorevler, this.gosterilen(), secili);
    const icEn = (this.genislik || 800) - 2 * sayfaDolgusu();
    const genis = this.genislik > 0 && icEn >= GENIS;
    const solEn = Math.max(320, icEn - (genis ? OLCU.kenar + SAG : 0));
    const sol = v_flex().min_w_0().gap(24)
      .child(this.bekleyenBolumu(veri, bekleyen, simdi))
      // Kartın dolgusu ve kenarlığı şemaya kalan eni daraltır.
      .child(camBolum(this.ajanBolumu(veri, ajanlar, solEn - (camAcik() ? 34 : 0))))
      .child(this.projeBolumu(veri, this.tumu, bekleyen, simdi));
    const sag = v_flex().flex_none().gap(24)
      .child(camBolum(v_flex().gap(12).child(kotaBasligi("genel", m("Kullanım"))).child(kotaIcerigi(simdi, true))))
      .child(camBolum(this.dagilim(veri)));
    // Sol sütuna açık genişlik: esnek bırakılırsa satırlar en dar haline göre ölçülüp kartlar uzuyor.
    return kok.child((genis ? h_flex().items_start() : v_flex()).flex_none().w_full().gap(genis ? OLCU.kenar : 24)
      .child(genis ? sol.flex_none().w(solEn) : sol.w_full())
      .child(genis ? sag.w(SAG) : sag.w_full()));
  }
}
