// Görevler: beş sütunlu pano, sağda görev ayrıntısı, yeni görev penceresi.
// Pencere panonun yerine çizilir: alttaki kartlar tık almasın.
import { div } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { appHome, knownAgents, layout, run, checking, window } from "herdr";
import { Gecmis, sirada } from "../cekirdek/gecmis.js";
import { kabukYolu } from "../cekirdek/kabuk.js";
import { programAraci } from "../cekirdek/ozet.js";
import { PanoErisim, panoOku } from "../ortak/pano.js";
import {
  anahtarYol, duzendekiEkran, etkinEkran, listeDurumu, platform, projeAdi, projeler, seciliProje, yeniProjeAc, yerelSpaceler,
} from "../ortak/proje.js";
import { ajanBul, projeAjani, projeAjanTerminalleri, soruYanitla } from "../ortak/yanit.js";
import { aracKaresi, baslik, dugme, iskelet, mesaj, suruklemesiz } from "../ortak/parcalar.js";
import { ARAC_AD, OLCU, renk } from "../ortak/tema.js";

const SUTUNLAR = [["plan", "Plan"], ["yapiliyor", "Yapılıyor"], ["denetim", "Denetim"], ["bekliyor", "Seni bekliyor"], ["bitti", "Bitti"]];
const ARACLAR = ["claude", "codex", "agy"];
const VARSAYILAN = "varsayılan";
const MODEL_BAYRAGI = { claude: "--model", agy: "--model", codex: "-m" };
const BASLAMA_SINIRI = 60_000;
const TERMINAL = "gorev-terminal";

const anahtarGorev = (yol, no) => `${yol}#${no}`;
// Sütun değişince kart yeni tutamaç alır.
const anahtarOdak = (yol, no, asama) => `${anahtarGorev(yol, no)}@${asama}`;
const aracAdi = (a) => (a ? `${ARAC_AD[a.arac]}${a.model === VARSAYILAN ? "" : ` ${a.model}`}` : "Seçilmedi");
const kilit = (pano, gorev) => (gorev.asama === "bitti" ? undefined
  : gorev.bagimli.find((no) => pano.gorevler.find((g) => g.no === no)?.asama !== "bitti"));
const ajanAdi = (a) => `${a.program?.name ?? "Ajan"} · ${a.pane_name || a.tab_name || a.address} (${a.address})`;
const dugum = (n, id) => (n?.id === id ? n : (n?.children ?? []).map((c) => dugum(c, id)).find(Boolean));
const terminalAcik = () => {
  const d = dugum(layout(), TERMINAL);
  return Boolean(d && !d.hidden);
};

const gorunur = () => window()?.visible === true && etkinEkran() === "gorevler";

function gorevMetni(yol, gorev) {
  const tirnak = (y) => kabukYolu(y, platform());
  const komut = `node ${tirnak(`${appHome()}/mods/kokpit/araclar/pano.mjs`)} --proje ${tirnak(yol)}`;
  return [
    `Görev T-${gorev.no}: ${gorev.ad}`,
    gorev.olcut.length ? `Kabul ölçütleri:\n${gorev.olcut.map((o) => `- ${o.ad}`).join("\n")}` : "",
    `Proje klasörü: ${yol}`,
    `Pano komutu: ${komut} <komut>`,
    "Kurallar:",
    `- Başlayınca: ${komut} bagla ${gorev.no} yazan`,
    `  ardından: ${komut} tasi ${gorev.no} yapiliyor`,
    `- Soru sorman gerekirse: ${komut} sor ${gorev.no} "soru" --secenek "Evet" --secenek "Hayır" (sonra yanıtı bekle)`,
    `- İş bitince: ${komut} tasi ${gorev.no} denetim`,
    "- pano.json dosyasını elle düzenleme.",
  ].filter(Boolean).join("\n");
}

// Küçük seçim düğmesi: seçili olanı vurgular.
function secenek(id, metin, secili, tikla, { kapali = false, arac = null } = {}) {
  const t = renk();
  return Button.new(id).flex().flex_none().items_center().gap(8).min_h(28).px(8).rounded(4)
    .border_1().border_color(secili ? t.accent : t.border).text_size(13).text_color(t.foreground)
    .when(secili, (el) => el.bg(t.selected))
    .when(!kapali, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.foreground))
      .on_click((_e, cx) => tikla(cx)))
    .when(kapali, (el) => el.disabled(true).opacity(0.45))
    .when(Boolean(arac), (el) => el.child(aracKaresi(arac)))
    .child(div().max_w(280).truncate().child(metin));
}

const etiket = (metin) => div().text_size(13).text_color(renk().muted).child(metin);
const sira = () => h_flex().flex_wrap().gap(4);

export default class Gorevler {
  init(cx) {
    this.secim = null;
    this.form = null;
    this.gecmis = new Gecmis();
    this.sonVeri = null;
    this.hata = null;
    this.bilgi = null;
    this.kartHata = new Map();
    this.mesgul = new Set();
    this.odak = new Map();
    // Klavyeyle taşınan kartın eski tutamacı: odak aktarılana kadar bırakılmaz.
    this.tutulan = new Set();
    this.tasima = null;
    this.baslayan = new Map();
    this.yanit = InputState.new({ placeholder: "Başka bir yanıt yaz" });
    this.yanit.on("submit", (_e, cx) => this.serbestYanit(cx));
    this.ad = InputState.new({ placeholder: "Görev adı" });
    this.ad.on("submit", (_e, cx) => this.formKaydet(cx));
    this.yazanModel = InputState.new({ placeholder: "Model (isteğe bağlı)" });
    this.denetleyenModel = InputState.new({ placeholder: "Model (isteğe bağlı)" });
    this.olcutler = TextareaState.new({ placeholder: "Her satıra bir kabul ölçütü", rows: 4 });
    this.erisim = new PanoErisim(() => {
      const secili = seciliProje();
      if (secili) return [secili.yol];
      return listeDurumu() === "loading" ? null : projeler().map((p) => p.yol);
    }, gorunur);
    if (checking()) return;
    cx.timer.after(0, (cx) => this.yokla(cx));
    cx.timer.every(250, (cx) => this.yokla(cx));
  }

  // Pano izleme yalnızca ekran görünürken; dönünce hemen okunur.
  yokla(cx) {
    if (this.tasima && duzendekiEkran() !== "gorevler") {
      this.tasima = null;
      cx.notify();
    }
    if (!gorunur()) return this.erisim.kapat();
    this.erisim.esitle(cx);
    this.bakim(cx);
  }

  // render dışındaki işler: odak tutamaçları ve başlatma kilidi.
  bakim(cx) {
    const veri = this.erisim.oku();
    if (veri.durum === "yukleniyor") return;
    let degisti = false;
    // Kilit, bağlanan yeni ajan canlı görünene ya da süre dolana kadar kalır.
    for (const [a, { yol, no, eski, zaman }] of this.baslayan) {
      const adres = this.bul({ yol, no })?.gorev.yazanAjan;
      if ((adres !== eski && projeAjani(yol, adres)) || Date.now() - zaman >= BASLAMA_SINIRI) {
        this.baslayan.delete(a);
        degisti = true;
      }
    }
    const anahtarlar = new Set(veri.gorevler.map((k) => anahtarOdak(k.yol, k.gorev.no, k.gorev.asama)));
    for (const [a, odak] of this.odak) {
      if (anahtarlar.has(a)) continue;
      if (!this.tutulan.has(odak)) odak.release();
      this.odak.delete(a);
    }
    for (const a of anahtarlar) {
      if (this.odak.has(a)) continue;
      this.odak.set(a, cx.focus_handle());
      degisti = true;
    }
    if (degisti) cx.notify();
  }

  close() {
    this.erisim.kapat();
    for (const odak of new Set([...this.odak.values(), ...this.tutulan])) odak.release();
    this.odak.clear();
    this.tutulan.clear();
  }

  bul(secim) {
    const pano = secim && this.erisim.pano(secim.yol);
    const gorev = pano?.gorevler.find((g) => g.no === secim.no);
    return gorev ? { yol: secim.yol, pano, gorev } : null;
  }

  // Arka plan işi: hata üst şeritte (ve varsa kartta) görünür, aynı iş iki kez başlamaz.
  is(cx, anahtar, calis) {
    if (this.mesgul.has(anahtar)) return;
    this.mesgul.add(anahtar);
    this.hata = null;
    this.bilgi = null;
    this.kartHata.delete(anahtar);
    cx.spawn(async (cx) => {
      try {
        await calis(cx);
      } catch (e) {
        const metin = String(e?.message ?? e);
        this.hata = metin;
        this.kartHata.set(anahtar, metin);
      }
      this.mesgul.delete(anahtar);
      cx.notify();
    });
    cx.notify();
  }

  yaz(cx, yol, ad, ...args) {
    return sirada(yol, async () => this.gecmis.ekle(await this.erisim.degistir(cx, yol, { ad, args })));
  }

  // Seçili karta pano işlemi; görev numarası ilk argümandır.
  degistir(cx, k, ad, ...args) {
    this.is(cx, anahtarGorev(k.yol, k.gorev.no), (cx) => this.yaz(cx, k.yol, ad, k.gorev.no, ...args));
  }

  geriAl(cx) {
    const yol = this.gecmis.sonYol();
    if (!yol) return;
    this.is(cx, "geri-al", async (cx) => {
      const alindi = await sirada(yol, () => this.gecmis.geriAl(yol, (adim) => this.erisim.geriAl(cx, adim)));
      if (alindi) this.bilgi = "Son işlem geri alındı.";
    });
  }

  tasi(cx, k, asama) {
    if (k.gorev.asama === asama) return;
    this.degistir(cx, k, "tasi", asama);
  }

  sec(k, cx) {
    this.secim = k ? { yol: k.yol, no: k.gorev.no } : null;
    this.silOnay = false;
    this.devret = false;
    this.hata = null;
    this.bilgi = null;
    this.yanit.set_value("");
    cx.notify();
  }

  yanitGonder(cx, k, metin) {
    const { yol, gorev } = k;
    this.is(cx, anahtarGorev(yol, gorev.no), async (cx) => {
      // Gönderilen yanıt geri alınamaz; geçmişe girmez.
      const { adres } = await soruYanitla(cx, this.erisim, yol, gorev, metin);
      this.yanit.set_value("");
      this.bilgi = `Yanıt ${adres} ajanına gönderildi.`;
    });
  }

  serbestYanit(cx) {
    const k = this.bul(this.secim);
    const metin = this.yanit.value().trim();
    if (k?.gorev.soru && metin) this.yanitGonder(cx, k, metin);
  }

  ajanBaslat(cx, k) {
    const { yol, gorev } = k;
    const a = anahtarGorev(yol, gorev.no);
    if (this.baslayan.has(a)) return;
    this.baslayan.set(a, { yol, no: gorev.no, eski: gorev.yazanAjan, zaman: Date.now() });
    this.is(cx, a, async (cx) => {
      try {
        const { arac, model } = gorev.yazan;
        const task = gorevMetni(yol, gorev);
        const bagliMi = async () => {
          const guncel = (await panoOku(yol))?.gorevler.find((g) => g.no === gorev.no);
          if (!guncel) throw new Error(`T-${gorev.no} artık panoda yok.`);
          if (projeAjani(yol, guncel.yazanAjan)) throw new Error(`Karta zaten açık bir ajan bağlı (${guncel.yazanAjan}).`);
        };
        const program = (await knownAgents()).find((p) => programAraci(p) === arac || p.run?.[0] === arac);
        if (!program?.installed) throw new Error(`${ARAC_AD[arac]} kurulu değil. "Devret" ile başka araç seç.`);
        const argv = model === VARSAYILAN ? program.run : [...program.run, MODEL_BAYRAGI[arac], model];
        const bul = () => {
          const uyan = yerelSpaceler().filter((s) => s.folder && anahtarYol(s.folder) === anahtarYol(yol));
          return uyan.find((s) => s.active) ?? uyan[0];
        };
        if (!bul()) {
          run("space.new", { folder: yol, machine: "", focus: false });
          for (let i = 0; i < 50 && !bul(); i++) await cx.sleep(200);
        }
        if (!bul()) throw new Error("Projede space açılamadı. Klasörü kontrol edip yeniden dene.");
        await bagliMi();
        run("tab.new", { space: bul().id, argv, task, focus: false });
        this.bilgi = `${ARAC_AD[arac]} başlatıldı. Görevi alınca karta bağlanır.`;
      } catch (e) {
        this.baslayan.delete(a);
        throw e;
      }
    });
  }

  // Eski ajana hiçbir şey gönderilmez, kapatılmaz.
  devretArac(cx, k, arac) {
    this.devret = false;
    this.degistir(cx, k, "devret", { arac, model: VARSAYILAN }, null);
  }

  ajanBagla(cx, k, ajan) {
    this.devret = false;
    const arac = programAraci(ajan.program);
    const yazan = arac && arac !== k.gorev.yazan?.arac ? { arac, model: VARSAYILAN } : null;
    this.degistir(cx, k, "devret", yazan, ajan.address);
  }

  terminalAc(cx, adres) {
    try {
      run("layout.show", { id: TERMINAL });
      run("agent.focus", { terminal: adres });
      // Dar kalan panoda ayrıntı paneli yer kaplamasın.
      this.secim = null;
    } catch (e) {
      this.hata = `Terminal açılamadı. ${e?.message ?? e}`;
    }
    cx.notify();
  }

  terminalKapat(cx) {
    run("layout.hide", { id: TERMINAL });
    cx.notify();
  }

  formAc(cx) {
    const secili = seciliProje();
    const liste = projeler();
    if (!secili && !liste.length) return yeniProjeAc();
    this.form = { yol: secili?.yol ?? liste[0].yol, yazan: "claude", denetleyen: "codex", bagimli: [], hata: null };
    this.ad.set_value("");
    this.yazanModel.set_value("");
    this.denetleyenModel.set_value("");
    this.olcutler.set_value("");
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.ad.focus();
    });
    cx.notify();
  }

  formKaydet(cx) {
    const form = this.form;
    if (!form || this.mesgul.has("form")) return;
    const ad = this.ad.value().trim();
    if (!ad) {
      form.hata = "Görev adını yaz.";
      return cx.notify();
    }
    const alanlar = {
      ad,
      yazan: { arac: form.yazan, model: this.yazanModel.value().trim() || VARSAYILAN },
      denetleyen: { arac: form.denetleyen, model: this.denetleyenModel.value().trim() || VARSAYILAN },
      bagimli: [...form.bagimli],
      olcut: this.olcutler.value().split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((s) => ({ ad: s, tamam: false })),
    };
    form.hata = null;
    this.is(cx, "form", async (cx) => {
      try {
        await this.yaz(cx, form.yol, "ekle", alanlar);
      } catch (e) {
        form.hata = String(e?.message ?? e);
        throw e;
      }
      if (this.form === form) this.form = null;
    });
  }

  kartTusu(e, cx, k) {
    // Sürükleme bayrağı klavyeyle açmayı yutmasın.
    this.suruklendi = false;
    if (e.key !== "left" && e.key !== "right") return;
    cx.stop_propagation();
    const i = SUTUNLAR.findIndex(([a]) => a === k.gorev.asama) + (e.key === "left" ? -1 : 1);
    if (!SUTUNLAR[i]) return;
    const { yol, gorev } = k;
    const hedef = SUTUNLAR[i][0];
    const a = anahtarGorev(yol, gorev.no);
    if (this.mesgul.has(a)) return;
    const eski = this.odak.get(anahtarOdak(yol, gorev.no, gorev.asama));
    if (!eski) return this.tasi(cx, k, hedef);
    this.tutulan.add(eski);
    this.is(cx, a, async (cx) => {
      let tasindi = false;
      try {
        await this.yaz(cx, yol, "tasi", gorev.no, hedef);
        tasindi = true;
      } finally {
        cx.spawn((cx) => this.odakAktar(cx, eski, anahtarOdak(yol, gorev.no, hedef), tasindi));
      }
    });
  }

  // Odak yalnızca taşıma başarılıysa, ekran görünürse ve hâlâ o karttaysa yeni tutamaca geçer.
  async odakAktar(cx, eski, yeni, tasindi) {
    if (tasindi) {
      // Yeni sütundaki tutamaç bakim'da oluşur, sonra çizilir.
      for (let n = 0; n < 30 && !this.odak.has(yeni); n++) await cx.sleep(100);
      await cx.sleep(100);
      if (this.tutulan.has(eski) && gorunur() && eski.is_focused()) this.odak.get(yeni)?.focus();
    }
    // close() bıraktıysa kümede yoktur.
    if (this.tutulan.delete(eski) && ![...this.odak.values()].includes(eski)) eski.release();
  }

  surukle(e, cx) {
    const s = this.tasima;
    if (!s) return;
    if (e.pressed_button !== "left") {
      this.tasima = null;
      return cx.notify();
    }
    if (!s.aktif && Math.hypot(e.position.x - s.x, e.position.y - s.y) > 6) {
      s.aktif = true;
      cx.notify();
    }
  }

  // Hedef, bırakmayı alan sütundur: güncel sınırlar, kaydırma ve pano kırpması isabet testinde.
  // Sütunun ve penceresinin olayı hangi sırayla gelirse gelsin, sonuç bir tur sonra okunur.
  birak(cx) {
    const s = this.tasima;
    if (!s) return;
    // Sürükleme bitince gelen tık ayrıntıyı açmasın.
    this.suruklendi = s.aktif;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      if (this.tasima !== s) return;
      this.tasima = null;
      const k = this.bul(s);
      if (s.aktif && s.birakilan && k && duzendekiEkran() === "gorevler") this.tasi(cx, k, s.birakilan);
      cx.notify();
    });
  }

  kart(k, hepsi) {
    const t = renk();
    const { yol, gorev, pano } = k;
    const a = anahtarGorev(yol, gorev.no);
    const secili = this.secim && anahtarGorev(this.secim.yol, this.secim.no) === a;
    const bekleyen = kilit(pano, gorev);
    const tamam = gorev.olcut.filter((o) => o.tamam).length;
    const arac = (rol, secim) => h_flex().items_center().gap(4).min_w_0()
      .child(aracKaresi(secim?.arac))
      .child(div().truncate().child(`${rol}: ${aracAdi(secim)}`));
    let ac = Button.new(`kart-ac-${a}`).accessibility_label(`T-${gorev.no}, ${gorev.ad}`)
      .flex().flex_col().items_start().w_full().gap(4).rounded(4).cursor_pointer()
      .border_1().border_color("#00000000").focus((s) => s.border_color(t.accent))
      .on_key_down((e, cx) => this.kartTusu(e, cx, k))
      .on_click((_e, cx) => {
        if (this.suruklendi) this.suruklendi = false;
        else this.sec(k, cx);
      });
    const odak = this.odak.get(anahtarOdak(yol, gorev.no, gorev.asama));
    if (odak) ac = ac.track_focus(odak);
    return v_flex().id(`kart-${a}`).flex_none().gap(8).p(12).rounded(OLCU.kose).bg(t.raised)
      .border_1().border_color(secili ? t.accent : t.border)
      .hover((s) => s.border_color(secili ? t.accent : t.muted))
      .when(this.tasima?.aktif && anahtarGorev(this.tasima.yol, this.tasima.no) === a, (el) => el.opacity(0.35))
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        this.suruklendi = false;
        this.tasima = { yol, no: gorev.no, x: e.position.x, y: e.position.y, aktif: false, hedef: null };
      })
      .child(ac
        .child(h_flex().w_full().justify_between().gap(8).text_size(12).text_color(t.muted)
          .child(div().flex_none().child(`T-${gorev.no}`))
          .when(hepsi, (el) => el.child(div().min_w_0().truncate().child(projeAdi(yol)))))
        .child(div().w_full().font_medium().text_color(t.foreground).child(gorev.ad)))
      .child(v_flex().gap(4).text_size(13).text_color(t.muted)
        .child(arac("Yazan", gorev.yazan))
        .child(arac("Denetleyen", gorev.denetleyen))
        .when(gorev.olcut.length > 0, (el) => el.child(div().child(`Ölçüt ${tamam}/${gorev.olcut.length}`))))
      .when(Boolean(bekleyen), (el) => el.child(div().text_size(13).text_color(t.blocked).child(`Önce T-${bekleyen} bitmeli`)))
      .when(this.baslayan.has(a), (el) => el.child(div().text_size(13).text_color(t.accent).child("Başlıyor…")))
      .when(Boolean(gorev.soru), (el) => el
        .child(div().text_size(13).text_color(t.foreground).child(gorev.soru.metin))
        .child(sira()
          .children(gorev.soru.secenekler.map((s, i) => secenek(`kart-yanit-${a}-${i}`, s, false, (cx) => this.yanitGonder(cx, k, s), { kapali: this.mesgul.has(a) })))
          .child(secenek(`kart-yaz-${a}`, "Yanıt yaz", false, (cx) => this.sec(k, cx)))))
      .when(this.kartHata.has(a) && this.kartHata.get(a) !== `Önce T-${bekleyen} bitmeli`, (el) => el
        .child(div().text_size(13).text_color(t.blocked).child(this.kartHata.get(a))));
  }

  sutun([asama, ad], kartlar, hepsi) {
    const t = renk();
    const s = this.tasima;
    const hedef = s?.aktif && s.hedef === asama;
    const bekleyen = asama === "bekliyor" && kartlar.length > 0;
    return v_flex().id(`sutun-${asama}`).h_full().min_h(0).py(12).px(8).gap(8).rounded(12).bg(t.surface)
      .border_1().border_color(hedef ? t.accent : "#00000000")
      .when(kartlar.length > 0, (el) => el.flex_1().min_w(184))
      .when(!kartlar.length, (el) => el.flex_none().w(128))
      .when(hedef, (el) => el.bg(t.selected))
      .on_window_mouse_move((e, cx) => {
        const d = this.tasima;
        if (!d) return;
        const p = e.local_position;
        const icinde = p.x >= 0 && p.y >= 0 && p.x <= e.bounds.width && p.y <= e.bounds.height;
        if (icinde === (d.hedef === asama)) return;
        d.hedef = icinde ? asama : null;
        cx.notify();
      })
      .on_mouse_up("left", () => { if (this.tasima) this.tasima.birakilan = asama; })
      .child(h_flex().flex_none().justify_between().gap(8).px(4)
        .child(div().truncate().font_semibold().text_color(bekleyen ? t.blocked : t.foreground).child(ad))
        .child(div().flex_none().text_color(t.muted).child(String(kartlar.length))))
      .child(v_flex().id(`sutun-liste-${asama}`).flex_1().min_h(0).gap(8).overflow_y_scrollbar()
        .children(kartlar.map((k) => this.kart(k, hepsi)))
        .when(!kartlar.length, (el) => el.child(div().px(4).text_size(13).text_color(t.muted).child("Kart yok"))));
  }

  adimlarListesi(gorev) {
    const t = renk();
    const sirada = { plan: 0, yapiliyor: 1, denetim: 2, bitti: 3 };
    const n = sirada[gorev.asama === "bekliyor" ? gorev.oncekiAsama ?? "denetim" : gorev.asama];
    return v_flex().gap(8).children([
      ["Planlayan", "Yönetici"], ["Yazan", aracAdi(gorev.yazan)], ["Denetleyen", aracAdi(gorev.denetleyen)],
    ].map(([rol, kim], i) => {
      const bitti = i < n;
      const simdi = i === n;
      const soru = simdi && gorev.asama === "bekliyor";
      const c = bitti ? t.done : soru ? t.blocked : simdi ? t.accent : t.muted;
      return h_flex().items_center().gap(8)
        .child(div().size(12).flex_none().rounded(8).border_2().border_color(c).when(bitti || simdi, (el) => el.bg(c)))
        .child(div().flex_1().min_w_0().truncate().child(`${rol}: ${kim}`))
        .child(div().flex_none().text_size(13).text_color(t.muted).child(bitti ? "Bitti" : soru ? "Seni bekliyor" : simdi ? "Sırası onda" : ""));
    }));
  }

  ayrinti(k) {
    const t = renk();
    const { yol, gorev, pano } = k;
    const a = anahtarGorev(yol, gorev.no);
    const mesgul = this.mesgul.has(a);
    const ajanlar = projeAjanTerminalleri(yol);
    const yazan = projeAjani(yol, gorev.yazanAjan);
    const bagli = yazan ?? projeAjani(yol, gorev.denetleyenAjan);
    const devralabilir = ajanlar.filter((x) => programAraci(x.program) && x.address !== gorev.yazanAjan);
    const bekleyen = kilit(pano, gorev);
    return v_flex().id("gorev-ayrinti").gap(16)
      .child(h_flex().items_start().gap(8)
        .child(v_flex().flex_1().min_w_0().gap(4)
          .child(etiket(`T-${gorev.no} · ${projeAdi(yol)}`))
          .child(baslik(gorev.ad)))
        .child(dugme("ayrinti-kapat", "Kapat", (cx) => this.sec(null, cx))))
      .when(Boolean(gorev.soru), (el) => el.child(v_flex().gap(8).p(12).rounded(OLCU.kose).bg(t.blockbg)
        .child(div().font_medium().child(gorev.soru.metin))
        .child(sira().children(gorev.soru.secenekler.map((s, i) => secenek(`yanit-${i}`, s, false, (cx) => this.yanitGonder(cx, k, s), { kapali: mesgul }))))
        .child(h_flex().gap(8)
          .child(this.alan(Input.new(this.yanit)).flex_1().min_w_0())
          .child(dugme("yanit-gonder", "Gönder", (cx) => this.serbestYanit(cx), { kapali: mesgul })))))
      .when(this.kartHata.has(a), (el) => el.child(mesaj("İşlem yapılamadı", this.kartHata.get(a), { hata: true })))
      .child(this.adimlarListesi(gorev))
      .child(v_flex().gap(4)
        .child(etiket("Kabul ölçütleri"))
        .children(gorev.olcut.map((o, i) => Button.new(`olcut-${i}`)
          .flex().flex_none().items_start().gap(8).min_h(28).p(4).rounded(4).cursor_pointer()
          .border_1().border_color("#00000000").text_color(t.foreground)
          .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.accent))
          .accessibility_label(`${o.ad}, ${o.tamam ? "tamam" : "tamam değil"}`)
          .on_click((_e, cx) => this.degistir(cx, k, "olcutIsaretle", i, o.ad, !o.tamam))
          .child(div().size(16).flex_none().flex().items_center().justify_center().rounded(4).border_1()
            .border_color(o.tamam ? t.done : t.muted).text_size(12).text_color(t.done).child(o.tamam ? "✓" : ""))
          .child(div().flex_1().min_w_0().child(o.ad))))
        .when(!gorev.olcut.length, (el) => el.child(etiket("Ölçüt yok"))))
      .when(gorev.bagimli.length > 0, (el) => el.child(v_flex().gap(4)
        .child(etiket("Bağımlı olduğu görevler"))
        .children(gorev.bagimli.map((no) => {
          const g = pano.gorevler.find((x) => x.no === no);
          return div().text_color(g?.asama === "bitti" ? t.foreground : t.blocked)
            .child(`T-${no} ${g?.ad ?? ""}${g?.asama === "bitti" ? " (bitti)" : ""}`);
        }))))
      .child(v_flex().gap(4)
        .child(etiket("Aşama"))
        .child(sira().children(SUTUNLAR.map(([asama, ad]) =>
          secenek(`asama-${asama}`, ad, gorev.asama === asama, (cx) => this.tasi(cx, k, asama), { kapali: mesgul })))))
      .child(v_flex().gap(8)
        .child(etiket(yazan ? `Yazan ajan: ${ajanAdi(yazan)}` : gorev.yazanAjan && !ajanBul(gorev.yazanAjan) ? `Yazan ajan ${gorev.yazanAjan} açık değil` : "Yazan ajan bağlı değil"))
        .child(sira()
          .when(!yazan && Boolean(gorev.yazan) && gorev.asama !== "bitti", (el) => el.child(
            dugme("ajan-baslat", this.baslayan.has(a) ? "Başlıyor…" : mesgul ? "Bekle…" : "Ajan başlat", (cx) => this.ajanBaslat(cx, k),
              { birincil: true, kapali: mesgul || this.baslayan.has(a) || Boolean(bekleyen) })))
          .child(dugme("devret", this.devret ? "Vazgeç" : "Devret", (cx) => { this.devret = !this.devret; cx.notify(); }))
          .when(Boolean(bagli), (el) => el.child(dugme("terminal-yanda", "Terminali yanda aç", (cx) => this.terminalAc(cx, bagli.address)))))
        .when(Boolean(bekleyen), (el) => el.child(etiket(`Başlatmak için önce T-${bekleyen} bitmeli.`)))
        .when(this.devret, (el) => el
          .child(etiket("Yeni yazan araç (eski ajan açık kalır)"))
          .child(sira().children(ARACLAR.map((x) => secenek(`devret-${x}`, ARAC_AD[x], false, (cx) => this.devretArac(cx, k, x), { arac: x }))))
          .child(etiket(devralabilir.length ? "Ya da açık bir ajana devret" : "Devralacak başka açık ajan yok"))
          .child(sira().children(devralabilir.map((x) => secenek(`devret-ajan-${x.address}`, ajanAdi(x), false, (cx) => this.ajanBagla(cx, k, x))))))
        .when(!this.devret && !yazan, (el) => el
          .child(etiket(ajanlar.length ? "Ajan bağla" : "Bu projede açık ajan yok"))
          .child(sira().children(ajanlar.map((x) => secenek(`bagla-${x.address}`, ajanAdi(x), false, (cx) => this.ajanBagla(cx, k, x)))))))
      .child(this.silOnay
        ? v_flex().gap(8)
          .child(div().text_color(t.blocked).child(`T-${gorev.no} silinsin mi?`))
          .child(sira()
            .child(dugme("sil-evet", "Sil", (cx) => {
              this.silOnay = false;
              this.degistir(cx, k, "sil");
            }, { birincil: true }))
            .child(dugme("sil-hayir", "Vazgeç", (cx) => { this.silOnay = false; cx.notify(); })))
        : sira().child(dugme("sil", "Görevi sil", (cx) => { this.silOnay = true; cx.notify(); })));
  }

  alan(girdi) {
    const t = renk();
    return h_flex().min_h(36).px(12).py(4).items_center().rounded(OLCU.kose).border_1().border_color(t.border).bg(t.zemin)
      .child(girdi.flex_1().text_color(t.foreground));
  }

  pencere() {
    const t = renk();
    const form = this.form;
    const gorevler = this.erisim.pano(form.yol)?.gorevler ?? [];
    const secim = (alanAdi, sec) => sira().children(ARACLAR.map((x) =>
      secenek(`form-${alanAdi}-${x}`, ARAC_AD[x], form[alanAdi] === x, (cx) => { sec(x); cx.notify(); }, { arac: x })));
    return div().size_full().flex().items_center().justify_center().p(16)
      .child(v_flex().w(480).max_w_full().max_h_full().min_h(0).rounded(12).bg(t.popover).border_1().border_color(t.border)
        .child(v_flex().id("gorev-form").flex_1().min_h(0).overflow_y_scrollbar().p(20).gap(12)
          .child(baslik("Yeni görev"))
          .child(this.alan(Input.new(this.ad)))
          // Hedef proje her zaman görünür: seçim form açıkken değişebilir.
          .child(etiket(`Proje: ${projeAdi(form.yol)}`))
          .child(sira().children(projeler().map((p) =>
            secenek(`form-proje-${p.yol}`, p.ad, form.yol === p.yol, (cx) => {
              form.yol = p.yol;
              form.bagimli = [];
              cx.notify();
            }))))
          .child(etiket("Yazan"))
          .child(secim("yazan", (x) => {
            form.yazan = x;
            if (form.denetleyen === x) form.denetleyen = ARACLAR.find((y) => y !== x);
          }))
          .child(this.alan(Input.new(this.yazanModel)))
          .child(etiket("Denetleyen"))
          .child(secim("denetleyen", (x) => { form.denetleyen = x; }))
          .child(this.alan(Input.new(this.denetleyenModel)))
          .when(gorevler.length > 0, (el) => el.child(etiket("Bağımlılık")).child(sira().children(gorevler.map((g) =>
            secenek(`form-bagimli-${g.no}`, `T-${g.no} ${g.ad}`, form.bagimli.includes(g.no), (cx) => {
              form.bagimli = form.bagimli.includes(g.no) ? form.bagimli.filter((n) => n !== g.no) : [...form.bagimli, g.no];
              cx.notify();
            })))))
          .child(etiket("Ölçütler"))
          .child(this.alan(Textarea.new(this.olcutler).h(96)))
          .when(Boolean(form.hata), (el) => el.child(mesaj("Görev eklenemedi", form.hata, { hata: true }))))
        .child(h_flex().flex_none().gap(8).p(20).pt(0)
          .child(dugme("form-ekle", this.mesgul.has("form") ? "Bekle…" : "Plana ekle", (cx) => this.formKaydet(cx), { birincil: true, kapali: this.mesgul.has("form") }))
          .child(dugme("form-vazgec", "Vazgeç", (cx) => { this.form = null; cx.notify(); }))));
  }

  govde(veri) {
    if (veri.durum === "yukleniyor") return div().p(16).child(iskelet());
    if (veri.durum === "hata") return div().p(16).child(mesaj("Pano açılamadı", veri.hatalar[0].mesaj, { hata: true }));
    const secili = seciliProje();
    if (veri.durum === "bos") return div().p(16).child(secili || projeler().length
      ? mesaj(secili ? "Bu projede görev yok" : "Henüz görev yok", "“Yeni görev” ile ilk kartı ekle.")
      : mesaj("Henüz proje yok", "Görev eklemek için önce bir proje ekle.", {
        eylem: dugme("gorev-proje", "Yeni proje ekle", () => yeniProjeAc(), { birincil: true }),
      }));
    return h_flex().id("pano").size_full().min_w_0().items_stretch().gap(12).p(16).pt(0).overflow_x_scrollbar()
      .children(SUTUNLAR.map((s) => this.sutun(s, veri.gorevler.filter((k) => k.gorev.asama === s[0]), !secili)));
  }

  render(cx) {
    if (gorunur()) this.erisim.esitle(cx);
    const t = renk();
    // Ekrana dönünce pano yeniden okunurken son görüntü kalsın.
    let veri = this.erisim.oku();
    const secim = seciliProje()?.yol ?? "";
    if (veri.durum !== "yukleniyor") this.sonVeri = { secim, veri };
    else if (this.sonVeri?.secim === secim) veri = this.sonVeri.veri;
    const detay = this.bul(this.secim);
    if (this.form) return v_flex().id("gorevler").size_full().text_size(14).text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        cx.stop_propagation();
        this.form = null;
        cx.notify();
      })
      .child(this.pencere());
    return v_flex().id("gorevler").size_full().min_w_0().text_size(14).text_color(t.foreground)
      .on_window_mouse_move((e, cx) => this.surukle(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.birak(cx))
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (!this.secim) return;
        this.secim = null;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().flex_none().items_center().gap(8).p(16)
        .child(suruklemesiz(div()).flex_1().min_w_0().truncate().text_size(13)
          .text_color(this.hata ? t.blocked : t.muted).child(this.hata ?? this.bilgi ?? ""))
        .when(terminalAcik(), (el) => el.child(dugme("terminal-kapat", "Terminali kapat", (cx) => this.terminalKapat(cx))))
        .child(dugme("geri-al", "Geri al", (cx) => this.geriAl(cx), { kapali: !this.gecmis.adimlar.length }))
        .child(dugme("yeni-gorev", "Yeni görev", (cx) => this.formAc(cx), { birincil: true })))
      .when(veri.durum === "dolu" && veri.hatalar.length > 0, (el) => el.child(div().flex_none().px(16).pb(8)
        .child(mesaj("Bir pano açılamadı", veri.hatalar.map((h) => h.mesaj).join(" "), { hata: true }))))
      .child(h_flex().flex_1().min_h(0).min_w_0().items_stretch()
        .child(div().flex_1().min_w_0().h_full()
          .child(this.govde(veri)))
        .when(Boolean(detay), (el) => el.child(v_flex().id("gorev-panel").w(360).flex_none().h_full().min_h(0)
          .border_l_1().border_color(t.border)
          .child(v_flex().id("gorev-panel-kaydir").flex_1().min_h(0).p(16).overflow_y_scrollbar()
            .child(this.ayrinti(detay))))));
  }
}
