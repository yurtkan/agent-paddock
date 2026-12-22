// Görevler: yeni görev satırı, bağlı olmayan ajanlar, beş sütunlu pano ve yanında görev ayrıntısı.
// Geri al, Pano/Bölünmüş ve "Yeni görev" üst çubuktadır (ekranlar/ust.js).
import { randomUUID } from "crypto";
import { div } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { appHome, knownAgents, layout, panes, run, checking, settings, terminals, window, shared, setShared, focused } from "herdr";
import { ARACLAR, VARSAYILAN, ajanArgv, gorevVarsayilanlari, modelGecerli } from "../cekirdek/ayarlar.js";
import { devamRolleri, oturumKaydi, oturumSecenArgv, panoDurumu, surdurmeArgv } from "../cekirdek/devam.js";
import { ayarDosyasi, ayarOku, onayGerekli, talimatOnayla } from "../ortak/ayarlar.js";
import { Gecmis, sirada } from "../cekirdek/gecmis.js";
import { kabukYolu } from "../cekirdek/kabuk.js";
import { programAraci } from "../cekirdek/ozet.js";
import { ajanTerminali } from "../cekirdek/alt.js";
import { bagHatasi, bosaltilir, formProjesi, istekIsi, Taslaklar } from "../cekirdek/etkilesim.js";
import { soruKimligi } from "../cekirdek/hiz.js";
import { bolunmusAjani, onayBekliyor, terminalKarari } from "../cekirdek/gorev-durum.js";
import { PanoErisim, panoOku } from "../ortak/pano.js";
import { bekleyenler } from "../ortak/bildirimler.js";
import {
  anahtarYol, duzendekiEkran, ekranaGit, etkinEkran, listeDurumu, platform, projeAdi, projeler, seciliProje, yeniProjeAc, yerelSpaceler, yiginda } from "../ortak/proje.js";
import { ajanBul, bagliAjanDurumu, IZINDE, projeAjani, projeAjanTerminalleri, soruYanitla, yerelTumAjanlar } from "../ortak/yanit.js";
import { ajanAdi, ajanCipi, aracAdi, aracKaresi, baglanti, baslik, dugme, ikon, iskelet, mesaj, talimatKutusu, Secici, camAcik, camAlan, camKart, camSatir, kose } from "../ortak/parcalar.js";
import { ARAC_AD, OLCU, renk } from "../ortak/tema.js";

const SUTUNLAR = [["plan", "Plan"], ["yapiliyor", "Yapılıyor"], ["denetim", "Denetim"], ["bekliyor", "Seni bekliyor"], ["bitti", "Bitti"]];
const BASLAMA_SINIRI = 60_000;
const TERMINAL = "gorev-terminal";
const TERMINAL_GOVDE = `${TERMINAL}-govde`;
const PANO = "gorev-pano";
/** Bölünmüş terminalde gösterilen doğrulanmış ajan adresi; başlık bunu okur. */
export const BOLUNMUS = "kokpit.bolunmus";
// "İş devri" adımlarında sıranın bulunduğu yer.
const ADIM = { plan: 0, yapiliyor: 1, denetim: 2, bitti: 4 };
const SONRAKI = { plan: ["yapiliyor", "Yazana ver"], yapiliyor: ["denetim", "Denetime devret"], denetim: ["bekliyor", "Bana gönder"] };

const anahtarGorev = (yol, no) => `${yol}#${no}`;
// Sütun değişince kart yeni tutamaç alır.
const anahtarOdak = (yol, no, asama) => `${anahtarGorev(yol, no)}@${asama}`;
const kilit = (pano, gorev) => (gorev.asama === "bitti" ? undefined
  : gorev.bagimli.find((no) => pano.gorevler.find((g) => g.no === no)?.asama !== "bitti"));
const terminalYazisi = (a) => (a && a.ac !== a.address ? "Başlatan terminali aç" : "Terminali aç");
const gorulenBag = ({ yazanAjan, denetleyenAjan, asama }) => ({ yazanAjan, denetleyenAjan, asama });
const secimAdi = (a) => `${ARAC_AD[programAraci(a.program)] ?? "Ajan"} · ${ajanAdi(a)} (${a.address})`;

// Bölmesiz alt ajan yerine onu başlatan terminal açılır.
export function terminaleGit(ajan) {
  ekranaGit("terminal");
  run("agent.focus", { terminal: ajan.ac });
  if (panes().some((p) => p.terminal === ajan.ac)) run("pane.focus", { terminal: ajan.ac });
}
const dugum = (n, id) => (n?.id === id ? n : (n?.children ?? []).map((c) => dugum(c, id)).find(Boolean));
export const terminalAcik = () => {
  const d = dugum(layout(), TERMINAL);
  return Boolean(d && !d.hidden);
};

const gorunur = () => window()?.visible === true && etkinEkran() === "gorevler";

function gorevMetni(yol, gorev, rol, devam, pano, surdurulen, kaydedilecek, talimat) {
  const tirnak = (y) => kabukYolu(y, platform());
  const komut = `node ${tirnak(`${appHome()}/mods/kokpit/araclar/pano.mjs`)} --proje ${tirnak(yol)}`;
  return [
    `Görev T-${gorev.no}: ${gorev.ad}`,
    gorev.olcut.length ? `Kabul ölçütleri:\n${gorev.olcut.map((o) => `- ${o.ad}`).join("\n")}` : "",
    `Proje klasörü: ${yol}`,
    `Pano komutu: ${komut} <komut>`,
    "Kurallar:",
    `- Başlayınca: ${komut} bagla ${gorev.no} ${rol}`,
    `- Oturum kimliğin kesin olarak biliniyorsa bağlandıktan sonra kaydet: ${komut} oturum ${gorev.no} ${rol} ${kaydedilecek ?? "<oturum-kimliği>"}`,
    !devam && rol === "yazan" ? `- Ardından: ${komut} tasi ${gorev.no} yapiliyor` : "",
    devam && gorev.soru ? "- Bekleyen soru sana aitse gerekirse kendi terminalinden yeniden kaydet." : "",
    `- Soru sorman gerekirse: ${komut} sor ${gorev.no} "soru" --aciklama "kısa gerekçe" --secenek "Evet" --secenek "Hayır" (sonra yanıtı bekle)`,
    rol === "yazan" ? `- İş bitince: ${komut} tasi ${gorev.no} denetim` : "",
    rol === "denetleyen" ? `- Denetim geçtiyse onay iste: ${komut} sor ${gorev.no} "Onaylıyor musun?" --onay --secenek "Onayla" --secenek "Geri gönder"` : "",
    "- pano.json dosyasını elle düzenleme.",
    devam && !surdurulen ? panoDurumu(gorev, pano) : "",
    talimat ? `Proje talimatı:\n${talimat}` : "",
  ].filter(Boolean).join("\n");
}

// Küçük seçim düğmesi: seçili olanı vurgular.
function secenek(id, metin, secili, tikla, { kapali = false, arac = null } = {}) {
  const t = renk();
  const oge = Button.new(id).flex().flex_none().items_center().gap(8).min_h(28).px(8).rounded(kose("cip"))
    .border_1().border_color(secili ? t.accent : t.border).text_size(13).text_color(t.foreground)
    .when(secili, (el) => el.bg(t.selected))
    .when(!kapali, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.foreground))
      .on_click((_e, cx) => tikla(cx)))
    .when(kapali, (el) => el.disabled(true).opacity(0.45))
    .when(Boolean(arac), (el) => el.child(aracKaresi(arac)))
    .child(div().max_w(280).truncate().child(metin));
  return camSatir(oge, secili);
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
    this.genislik = 0;
    this.secimKutusu = new Secici(cx);
    this.ayrintiAcik = false;
    this.taslaklar = new Taslaklar();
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
    if (!gorunur()) {
      this.terminalHedefi = undefined;
      return this.erisim.kapat();
    }
    this.erisim.esitle(cx);
    this.istekAl(cx);
    this.formProjesiniDenetle(cx);
    this.taslakKur(cx);
    this.taslaklar.birak(this.erisim.oku(), this.erisim.yollar());
    this.yayinla();
    this.bakim(cx);
    this.terminalEsitle();
    this.boyEsitle();
  }

  // Açık formun projesi listeden düştüyse kayıt kapanır: başka projeye yazılmaz.
  formProjesiniDenetle(cx) {
    const form = this.form;
    if (!form || listeDurumu() !== "ready" || this.mesgul.has("form")) return;
    if (projeler().some((p) => p.yol === form.yol)) return;
    this.form = null;
    this.hata = "Projesi kapandığı için yeni görev formu kapatıldı.";
    cx.notify();
  }

  // Bölünmüş terminal: seçili kart, ilk bekleyen, çalışan görev ajanı; hiçbiri yoksa boş durum.
  // Blok genel ajan odağını çizdiği için yalnız odak hedefteyken gösterilir; başlık da hedefi okur.
  terminalEsitle() {
    if (!terminalAcik()) {
      this.terminalHedefi = undefined;
      return;
    }
    const secili = seciliProje()?.yol;
    if (this.secim && secili && this.secim.yol !== secili) this.secim = null;
    const { gorevler } = this.erisim.oku();
    const kart = this.bul(this.secim);
    const istenen = this.istenen;
    const ajan = (istenen && kart && istenen.yol === kart.yol && istenen.no === kart.gorev.no
      && projeAjani(kart.yol, istenen.adres)) || bolunmusAjani({
      kart,
      bekleyenler: bekleyenler(gorevler, projeler(), seciliProje()),
      gorevler: secili ? gorevler.filter((k) => k.yol === secili) : gorevler,
      ajan: projeAjani,
    });
    const hedef = ajan?.address ?? null;
    const odakta = focused()?.agent ?? null;
    const { odakla, goster } = terminalKarari(hedef, odakta, this.terminalHedefi, this.gorulenOdak);
    this.terminalHedefi = hedef;
    this.gorulenOdak = odakta;
    if (odakla) run("agent.focus", { terminal: hedef });
    if ((shared(BOLUNMUS) ?? null) !== goster) setShared(BOLUNMUS, goster);
    const cocuk = goster ? `${TERMINAL}-ajan` : `${TERMINAL}-bos`;
    if (yiginda(TERMINAL_GOVDE) !== cocuk) run("layout.select", { stack: TERMINAL_GOVDE, child: cocuk });
  }

  // Terminal kutusu panonun hemen altında başlasın diye pano düğümü içerik boyuna getirilir.
  // Karşılaştırma düzendeki boyla yapılır; içerik boyu düğümden etkilenmez, döngü olmaz.
  boyEsitle() {
    const d = dugum(layout(), PANO);
    if (!d) return;
    const simdiki = d.size?.px ?? null;
    let hedef = null;
    if (terminalAcik() && this.icerikBoyu) {
      const boy = globalThis.window.viewport_size().height / (settings().zoom ?? 1);
      // 56 üst çubuk, 8 alt boşluk, 12 aralık, 295 terminal.
      hedef = Math.round(Math.max(120, Math.min(this.icerikBoyu + OLCU.bosluk, boy - 371)));
    }
    if (hedef === null ? simdiki === null : simdiki !== null && Math.abs(hedef - simdiki) <= 1) return;
    try {
      if (hedef === null) run("layout.resize", { id: PANO, weight: 1 });
      else {
        run("layout.resize", { id: TERMINAL, weight: 1 });
        run("layout.resize", { id: PANO, px: hedef });
      }
    } catch {
      // Boy verilemezse terminal pencerenin altında kalır.
    }
  }

  formProjeSec(cx, form, yol) {
    form.yol = yol;
    form.bagimli = [];
    form.hata = null;
    this.formAyari(cx, form);
  }

  // Üst çubuktaki "Yeni görev" ve "Geri al" düğmeleri.
  istekAl(cx) {
    const istek = shared("kokpit.gorevIstek");
    // İşlenene kadar paylaşılan durumda kalır.
    if (!istek || listeDurumu() === "loading") return;
    setShared("kokpit.gorevIstek", null);
    const isi = istekIsi(istek, Boolean(this.form));
    if (isi === "yeni") this.formAc(cx, istek.yol);
    else if (isi === "odakla") {
      // Açık form ve metni korunur; kapanmış projeden gelen istek sessizce yutulmaz.
      if (istek.yol && !projeler().some((p) => p.yol === istek.yol)) {
        this.hata = "İstenen proje artık açık değil.";
        cx.notify();
      }
      this.ad.focus();
    }
    else this.geriAl(cx);
  }

  // Seçili kartın sorusu için yanıt alanı; soru değişince yenisi kurulur.
  taslakKur(cx) {
    const k = this.bul(this.secim);
    if (!k) return;
    const kuruldu = this.taslaklar.kur(k.yol, k.gorev, (anahtar) => {
      const girdi = InputState.new({ placeholder: "Başka bir yanıt yaz" });
      girdi.on("submit", (_e, cx) => this.serbestYanit(cx, anahtar));
      return girdi;
    });
    if (kuruldu) cx.notify();
  }

  // Üst çubuk geri alınacak adımı ve son iletiyi buradan okur. render'dan çağrılmaz.
  yayinla() {
    const geri = this.gecmis.adimlar.length > 0;
    if (Boolean(shared("kokpit.geriAlVar")) !== geri) setShared("kokpit.geriAlVar", geri);
    const metin = this.hata ?? this.bilgi;
    const soyle = metin ? { metin, hata: Boolean(this.hata) } : null;
    if (JSON.stringify(shared("kokpit.soyle") ?? null) !== JSON.stringify(soyle)) setShared("kokpit.soyle", soyle);
  }

  // render dışındaki işler: odak tutamaçları ve başlatma kilidi.
  bakim(cx) {
    const veri = this.erisim.oku();
    if (veri.durum === "yukleniyor") return;
    let degisti = false;
    const git = shared("kokpit.goreveGit");
    if (git && seciliProje()?.yol === git.yol) {
      setShared("kokpit.goreveGit", null);
      this.form = null;
      this.sec(this.bul(git), cx);
    }
    // Kilit, bağlanan yeni ajan canlı görünene ya da süre dolana kadar kalır.
    for (const [a, { yol, no, rol, eski, zaman }] of this.baslayan) {
      const adres = this.bul({ yol, no })?.gorev[`${rol}Ajan`];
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
    this.onay = null;
    this.secimKutusu?.kapat();
    this.taslakKur(cx);
    this.terminalEsitle();
    cx.notify();
  }

  yanitGonder(cx, k, metin, beklenen) {
    const { yol, gorev } = k;
    this.is(cx, anahtarGorev(yol, gorev.no), async (cx) => {
      // Gönderilen yanıt geri alınamaz; geçmişe girmez.
      const { adres } = await soruYanitla(cx, this.erisim, yol, gorev, metin.trim(), beklenen);
      const girdi = this.taslaklar.al(yol, gorev);
        if (bosaltilir(girdi?.value(), metin)) girdi.set_value("");
      this.bilgi = `Yanıt ${adres} ajanına gönderildi.`;
    });
  }

  serbestYanit(cx, anahtar) {
    const kart = this.cizilenYanitKarti;
    if (kart?.anahtar !== anahtar) return;
    const metin = this.taslaklar.al(kart.k.yol, kart.k.gorev)?.value();
    if (metin?.trim()) this.yanitGonder(cx, kart.k, metin, kart.adres);
  }

  ajanBaslat(cx, k, rol = "yazan", devam = false) {
    const { yol, gorev } = k;
    const a = anahtarGorev(yol, gorev.no);
    if (this.baslayan.has(a) || this.mesgul.has(a)) return;
    this.onay = null;
    this.is(cx, a, async (cx) => {
      const gunceliOku = async () => {
        const pano = await panoOku(yol);
        const guncel = pano?.gorevler.find((g) => g.no === gorev.no);
        if (!guncel || guncel.asama === "bitti") throw new Error(`T-${gorev.no} artık başlatılamıyor.`);
        if (kilit(pano, guncel)) throw new Error("Önce görev bağımlılıklarını bitir.");
        const adres = guncel[`${rol}Ajan`];
        const durum = bagliAjanDurumu(yol, adres);
        if (durum === "baska") throw new Error(`Ajan başka projede açık (${adres}).`);
        if (durum === "proje") throw new Error(`Karta zaten açık bir ajan bağlı (${adres}).`);
        if (!guncel[rol] || (devam && adres !== gorev[`${rol}Ajan`])) throw new Error("Görev ataması değişti. Yeniden dene.");
        return { pano, gorev: guncel };
      };
      await gunceliOku();
      const { ayarlar } = await ayarOku(yol);
      if (onayGerekli(yol, ayarlar.talimat)) {
        this.onay = { a, yol, talimat: ayarlar.talimat, rol, devam };
        return;
      }
      const programlar = await knownAgents();
      const bul = () => {
        const uyan = yerelSpaceler().filter((s) => s.folder && anahtarYol(s.folder) === anahtarYol(yol));
        return uyan.find((s) => s.active) ?? uyan[0];
      };
      await gunceliOku();
      if (!bul()) {
        run("space.new", { folder: yol, machine: "", focus: false });
        for (let i = 0; i < 50 && !bul(); i++) await cx.sleep(200);
      }
      if (!bul()) throw new Error("Projede space açılamadı. Klasörü kontrol edip yeniden dene.");
      const { pano, gorev: guncel } = await gunceliOku();
      const { arac, model } = guncel[rol];
      const program = programlar.find((p) => programAraci(p) === arac || p.run?.[0] === arac);
      if (!program?.installed) throw new Error(`${ARAC_AD[arac]} kurulu değil.`);
      if (oturumSecenArgv(program.run, arac)) throw new Error("Ajanın Herdr başlatma komutu bir oturum seçiyor. Program ayarından oturum seçimini kaldır.");
      const temel = ajanArgv(program.run, arac, model);
      const kimlik = devam ? oturumKaydi(guncel, rol) : null;
      const yeniOturum = arac === "claude" && !kimlik ? randomUUID() : null;
      const argv = surdurmeArgv(temel, arac, kimlik) ?? (yeniOturum ? [...temel, "--session-id", yeniOturum] : temel);
      const task = gorevMetni(yol, guncel, rol, devam, pano, kimlik, kimlik ?? yeniOturum, ayarlar.talimat);
      run("tab.new", { space: bul().id, argv, task, focus: false });
      this.baslayan.set(a, { yol, no: gorev.no, rol, eski: guncel[`${rol}Ajan`], zaman: Date.now() });
      this.bilgi = kimlik ? `${ARAC_AD[arac]} oturumu açılıyor.` : `${ARAC_AD[arac]} başlatıldı. Görevi alınca karta bağlanır.`;
    });
  }

  devamDugmeleri(k) {
    const { yol, gorev, pano } = k;
    const a = anahtarGorev(yol, gorev.no);
    const roller = devamRolleri(gorev, (adres) => this.dizin.canli.has(adres));
    const baska = gorev.asama !== "bitti" && [gorev.yazanAjan, gorev.denetleyenAjan]
      .some((adres) => this.dizin.canli.has(adres) && !this.kartAjani(yol, adres));
    return [
      ...(baska ? [etiket("Ajan başka projede açık")] : []),
      ...roller.map((rol) => dugme(`devam-${a}-${rol}`,
        this.baslayan.has(a) ? "Başlıyor…" : rol === "yazan" ? "Devam et" : "Denetlemeye devam et",
        (cx) => { this.sec(k, cx); this.ajanBaslat(cx, k, rol, true); },
        { kapali: this.mesgul.has(a) || this.baslayan.has(a) || Boolean(kilit(pano, gorev)) })),
    ];
  }

  // Eski ajana hiçbir şey gönderilmez, kapatılmaz.
  devretArac(cx, k, arac) {
    this.devret = false;
    const { yol, gorev } = k;
    this.is(cx, anahtarGorev(yol, gorev.no), (cx) => sirada(yol, async () => this.gecmis.ekle(await this.erisim.degistir(cx, yol,
      { ad: "devret", args: [gorev.no, { arac, model: VARSAYILAN }, null], gorulen: gorulenBag(gorev) }))));
  }

  ajanBagla(cx, k, ajan) {
    this.devret = false;
    const arac = programAraci(ajan.program);
    const yazan = arac && arac !== k.gorev.yazan?.arac ? { arac, model: VARSAYILAN } : null;
    this.bagla(cx, k, yazan, ajan.address, false);
  }

  // Proje ve kartın bağı yazım sırasının içinde, yazımdan hemen önce yeniden doğrulanır.
  // gorulen: kullanıcının gördüğü bağ; yazıma kadar değişmez.
  bagla(cx, k, yazan, adres, surukle, gorulen = gorulenBag(k.gorev)) {
    const { yol, gorev } = k;
    this.is(cx, anahtarGorev(yol, gorev.no), (cx) => sirada(yol, async () => {
      const pano = await panoOku(yol);
      const guncel = pano?.gorevler.find((g) => g.no === gorev.no);
      const hata = bagHatasi(pano, gorev.no, { cizilenYazan: gorulen.yazanAjan, surukle,
        ajanProjede: Boolean(projeAjani(yol, adres)), yazanCanli: Boolean(projeAjani(yol, guncel?.yazanAjan)) });
      if (hata) throw new Error(hata);
      this.gecmis.ekle(await this.erisim.degistir(cx, yol,
        { ad: "devret", args: [gorev.no, yazan, adres], gorulen }));
    }));
  }

  terminalAc(cx, ajan) {
    try {
      terminaleGit(ajan);
    } catch (e) {
      this.hata = `Terminal açılamadı. ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // Panonun altında açar (bölünmüş görünüm).
  terminalYanda(cx, ajan) {
    try {
      run("layout.show", { id: TERMINAL });
      const k = this.bul(this.secim);
      this.istenen = k && { yol: k.yol, no: k.gorev.no, adres: ajan.address };
      this.terminalHedefi = undefined;
      this.terminalEsitle();
    } catch (e) {
      this.hata = `Terminal açılamadı. ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // Şeritten karta sürüklenen ajan.
  ajanSurukle(cx, k, adres, gorulen) {
    const ajan = projeAjani(k.yol, adres);
    if (!ajan) {
      this.hata = "Ajan bu görevin projesinde değil.";
      return;
    }
    const arac = programAraci(ajan.program);
    this.bagla(cx, k, arac && arac !== k.gorev.yazan?.arac ? { arac, model: VARSAYILAN } : null, adres, true, gorulen);
  }

  formAc(cx, yol = null) {
    const secili = seciliProje();
    const liste = projeler();
    if (!yol && !secili && !liste.length) return yeniProjeAc();
    const hedef = formProjesi(yol, liste.map((p) => p.yol), secili?.yol);
    if (!hedef) {
      this.hata = "Proje artık açık değil. Yeni görev formu açılmadı.";
      return cx.notify();
    }
    this.form = { yol: hedef, bagimli: [], hata: null };
    this.ayrintiAcik = false;
    this.secimKutusu?.kapat();
    this.ad.set_value("");
    this.yazanModel.set_value("");
    this.denetleyenModel.set_value("");
    this.olcutler.set_value("");
    this.formAyari(cx, this.form);
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.ad.focus();
    });
    cx.notify();
  }

  formAyari(cx, form) {
    const yol = form.yol;
    const istek = {};
    form.ayarIstek = istek;
    form.yukleniyor = true;
    form.ayarHata = null;
    cx.spawn(async (cx) => {
      try {
        const { ayarlar } = await ayarOku(yol);
        if (this.form !== form || form.ayarIstek !== istek) return;
        const roller = gorevVarsayilanlari(ayarlar);
        form.yazan = roller.yazan.arac;
        form.denetleyen = roller.denetleyen.arac;
        this.yazanModel.set_value(roller.yazan.model === VARSAYILAN ? "" : roller.yazan.model);
        this.denetleyenModel.set_value(roller.denetleyen.model === VARSAYILAN ? "" : roller.denetleyen.model);
      } catch (e) {
        if (form.ayarIstek === istek) form.ayarHata = e.message;
      } finally {
        if (form.ayarIstek === istek) form.yukleniyor = false;
        cx.notify();
      }
    });
  }

  formKaydet(cx) {
    const form = this.form;
    if (!form || form.yukleniyor || form.ayarHata || this.mesgul.has("form")) return;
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
    if (![alanlar.yazan.model, alanlar.denetleyen.model].every(modelGecerli)) {
      form.hata = "Geçerli bir model adı gir.";
      return cx.notify();
    }
    form.hata = null;
    this.is(cx, "form", async (cx) => {
      try {
        if (!projeler().some((p) => p.yol === form.yol)) throw new Error("Proje artık açık değil.");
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
      // Ajan sürüklemede birakilan bir karttır, kart sürüklemede bir sütun.
      const k = s.aktif && s.birakilan ? this.bul(s.ajan ? s.birakilan : s) : null;
      if (k && duzendekiEkran() === "gorevler") {
        if (s.ajan) this.ajanSurukle(cx, k, s.ajan, s.birakilan.gorulen);
        else this.tasi(cx, k, s.birakilan);
      }
      cx.notify();
    });
  }

  // Ajanlar ve adları pano çizimi başına bir kez dizinlenir.
  dizinle() {
    const terminaller = new Map(terminals().map((t) => [t.address, t]));
    const canli = new Set([...terminaller.values()].filter(ajanTerminali).map((t) => t.address));
    const hepsi = yerelTumAjanlar();
    this.dizin = { terminaller, canli, hepsi,
      adresle: new Map(hepsi.filter((a) => canli.has(a.address)).map((a) => [a.address, a])),
      spaceler: new Map(projeler().map((p) => [p.yol, new Set(p.spaceler)])) };
  }

  kartAjani(yol, adres) {
    const ajan = this.dizin.adresle.get(adres);
    return ajan && this.dizin.spaceler.get(yol)?.has(ajan.space) ? ajan : null;
  }

  // Panoda sorusu bekleyen ajan, bildirdiği durum ne olursa olsun "seni bekliyor" görünür.
  cip(id, ajan) {
    return ajanCipi(id, { arac: programAraci(ajan.program), ad: ajanAdi(ajan, this.dizin.terminaller),
      durum: this.soranlar.has(ajan.address) ? "blocked" : ajan.status, ipucu: terminalYazisi(ajan) })
      .on_click((_e, cx) => this.terminalAc(cx, ajan));
  }

  // Kartta tam genişlik düğme.
  kartDugmesi(el) {
    return el.w_full().h_auto().min_h(36).py(4).text_size(13);
  }

  kart(k, hepsi) {
    const t = renk();
    const { yol, gorev, pano } = k;
    const a = anahtarGorev(yol, gorev.no);
    const secili = this.secim && anahtarGorev(this.secim.yol, this.secim.no) === a;
    const bekleyen = kilit(pano, gorev);
    const soruAdresi = gorev.soru?.ajan ?? gorev.yazanAjan;
    const yazan = this.kartAjani(yol, gorev.yazanAjan);
    const denetleyen = gorev.asama === "denetim" ? this.kartAjani(yol, gorev.denetleyenAjan) : null;
    const ajanlar = gorev.asama === "bitti" ? [] : [yazan, denetleyen].filter(Boolean);
    const devam = this.devamDugmeleri(k);
    const hedef = this.tasima?.ajan && this.tasima.aktif && this.tasima.kart === a;
    let ac = Button.new(`kart-ac-${a}`).accessibility_label(`T-${gorev.no}, ${gorev.ad}`)
      .flex().flex_col().items_start().w_full().rounded(kose("cip")).cursor_pointer()
      .border_1().border_color("#00000000").focus((s) => s.border_color(t.odak))
      .on_key_down((e, cx) => this.kartTusu(e, cx, k))
      .on_click((_e, cx) => {
        if (this.suruklendi) this.suruklendi = false;
        else this.sec(k, cx);
      });
    const odak = this.odak.get(anahtarOdak(yol, gorev.no, gorev.asama));
    if (odak) ac = ac.track_focus(odak);
    const zemin = v_flex().id(`kart-${a}`).flex_none().p(12).rounded(kose("alan")).bg(t.raised).border_1().border_color(t.border);
    // Kart, sütunun camından bir ton açık durur; seçim kenarlığı onun üstüne yazılır.
    return camKart(zemin, { secili: true })
      .when(Boolean(secili || hedef), (el) => el.border_color(t.accent))
      .hover((s) => s.border_color(secili || hedef ? t.accent : t.muted))
      .when(hedef, (el) => el.border_dashed())
      .when(this.tasima?.aktif && !this.tasima.ajan && anahtarGorev(this.tasima.yol, this.tasima.no) === a, (el) => el.opacity(0.35))
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        this.suruklendi = false;
        this.tasima = { yol, no: gorev.no, x: e.position.x, y: e.position.y, aktif: false, hedef: null };
      })
      .on_window_mouse_move((e, cx) => {
        const d = this.tasima;
        if (!d?.ajan) return;
        const p = e.local_position;
        const icinde = p.x >= 0 && p.y >= 0 && p.x <= e.bounds.width && p.y <= e.bounds.height;
        if (icinde === (d.kart === a)) return;
        d.kart = icinde ? a : null;
        cx.notify();
      })
      .on_mouse_up("left", () => { if (this.tasima?.ajan) this.tasima.birakilan = { yol, no: gorev.no, gorulen: gorulenBag(gorev) }; })
      .child(ac.child(v_flex().w_full().items_start().line_height("20px")
        .child(h_flex().w_full().justify_between().gap(8).text_size(12).line_height("18px").text_color(t.muted)
          .child(div().flex_none().font_family("JetBrains Mono").child(`T-${gorev.no}`))
          .when(hepsi, (el) => el.child(div().min_w_0().truncate().child(projeAdi(yol)))))
        .child(div().w_full().font_medium().text_color(t.foreground).child(gorev.ad))))
      .children(ajanlar.map((ajan) => this.cip(`kart-cip-${a}-${ajan.address}`, ajan).w_full().mt(4)))
      .when(!ajanlar.length, (el) => el.child(div().pt(8).text_size(13).text_color(t.muted)
        .child(gorev.yazan ? `${gorev.asama === "bitti" ? "Yazan" : "Yazacak"}: ${aracAdi(gorev.yazan)}` : "Yazan seçilmedi")))
      .when(Boolean(bekleyen), (el) => el.child(div().pt(8).text_size(13).text_color(t.blocked).child(`Önce T-${bekleyen} bitmeli`)))
      .when(devam.length > 0, (el) => el.child(v_flex().pt(8).gap(4).children(devam)))
      .when(this.baslayan.has(a), (el) => el.child(div().pt(8).text_size(13).text_color(t.accent).child("Başlıyor…")))
      .when(Boolean(gorev.soru), (el) => el
        .child(div().py(8).text_size(13).text_color(t.foreground).child(gorev.soru.metin))
        .child(v_flex().pt(4).gap(4).children(gorev.soru.secenekler.length
          ? gorev.soru.secenekler.map((s, i) => this.kartDugmesi(dugme(`kart-yanit-${a}-${i}`, div().min_w_0().child(s),
            (cx) => this.yanitGonder(cx, k, s, soruAdresi), { birincil: i === 0, kapali: this.mesgul.has(a) })).accessibility_label(s))
          : [this.kartDugmesi(dugme(`kart-yaz-${a}`, "Yanıt yaz", (cx) => this.sec(k, cx)))])))
      .when(gorev.asama === "bekliyor" && !gorev.soru, (el) => el.child(div().pt(8).child(this.kartDugmesi(
        dugme(`kart-bitti-${a}`, "Bitti say", (cx) => this.tasi(cx, k, "bitti"), { birincil: true, kapali: this.mesgul.has(a) })))))
      .when(this.kartHata.has(a) && this.kartHata.get(a) !== `Önce T-${bekleyen} bitmeli`, (el) => el
        .child(div().pt(8).text_size(13).text_color(t.blocked).child(this.kartHata.get(a))))
      .when(this.kartHata.get(a) === IZINDE && Boolean(this.kartAjani(yol, soruAdresi)), (el) => el.child(div().pt(4)
        .child(baglanti(`kart-izin-${a}`, terminalYazisi(this.kartAjani(yol, soruAdresi)), (cx) => this.terminalAc(cx, this.kartAjani(yol, soruAdresi))))));
  }

  sutun([asama, ad], kartlar, hepsi) {
    const t = renk();
    const s = this.tasima;
    const hedef = s?.aktif && !s.ajan && s.hedef === asama;
    const sira = asama === "bekliyor";
    const zemin = v_flex().id(`sutun-${asama}`).flex_1().flex_basis(0).min_w(160).py(12).px(8).rounded(12).bg(t.surface)
      .border_1().border_color("#00000000");
    return camKart(zemin)
      .when(Boolean(hedef || sira), (el) => el.border_color(hedef ? t.accent : t.sutunSira))
      .when(hedef, (el) => el.border_dashed())
      .on_window_mouse_move((e, cx) => {
        const d = this.tasima;
        if (!d || d.ajan) return;
        const p = e.local_position;
        const icinde = p.x >= 0 && p.y >= 0 && p.x <= e.bounds.width && p.y <= e.bounds.height;
        if (icinde === (d.hedef === asama)) return;
        d.hedef = icinde ? asama : null;
        cx.notify();
      })
      .on_mouse_up("left", () => { if (this.tasima && !this.tasima.ajan) this.tasima.birakilan = asama; })
      .child(h_flex().flex_none().justify_between().gap(8).px(4).pb(12)
        .child(baslik(ad).min_w_0().truncate().when(sira, (el) => el.text_color(t.blocked)))
        .child(div().flex_none().text_color(t.muted).child(String(kartlar.length))))
      .child(v_flex().gap(8)
        .children(kartlar.map((k) => this.kart(k, hepsi)))
        .when(!kartlar.length, (el) => el.child(div().px(4).py(8).text_size(13).text_color(t.muted).child("Kart yok"))));
  }

  secici(id, ad, secenekler, secili, sec, secenek) {
    return this.secimKutusu.ciz(id, ad, secenekler, secili, sec, secenek);
  }

  adimlarListesi(gorev) {
    const t = renk();
    const soruyor = gorev.asama === "bekliyor";
    const onceki = gorev.oncekiAsama ?? "denetim";
    // Onay isteğinde sıra "Onaylayan"da; ara soruda sorulduğu aşamada kalır.
    const n = !soruyor ? ADIM[gorev.asama] : onayBekliyor(gorev) ? 3 : ADIM[onceki];
    const adimlar = [["Planlayan", "Yönetici"], ["Yazan", aracAdi(gorev.yazan)], ["Denetleyen", aracAdi(gorev.denetleyen)], ["Onaylayan", "Sen"]];
    return v_flex().pt(8).pb(32).children(adimlar.map(([rol, kim], i) => {
      const bitti = i < n;
      const simdi = i === n;
      const c = bitti ? t.done : simdi ? (soruyor ? t.blocked : t.accent) : t.muted;
      const son = i === adimlar.length - 1;
      return h_flex().items_stretch().gap(8)
        .child(v_flex().w(20).flex_none().items_center().pt(4)
          .child(div().size(12).flex_none().rounded(8).border_2().border_color(c).when(bitti || simdi, (el) => el.bg(c)))
          .when(!son, (el) => el.child(div().flex_1().w(2).mt(4).bg(t.track))))
        .child(v_flex().flex_1().min_w_0().when(!son, (el) => el.pb(16))
          .child(div().child(rol))
          .child(div().truncate().text_color(t.muted).child(kim)))
        .child(div().flex_none().text_color(t.muted).child(bitti ? "Bitti" : !simdi ? "" : soruyor ? "Seni bekliyor" : "Sırası onda"));
    })).text_size(13);
  }

  ayrinti(k) {
    const t = renk();
    const { yol, gorev, pano } = k;
    const a = anahtarGorev(yol, gorev.no);
    const mesgul = this.mesgul.has(a);
    const ajanlar = projeAjanTerminalleri(yol);
    const yazan = projeAjani(yol, gorev.yazanAjan);
    const yazanAd = yazan ? secimAdi(yazan) : gorev.yazanAjan;
    const yazanAcik = yazan || ajanBul(gorev.yazanAjan);
    const soruAdresi = gorev.soru?.ajan ?? gorev.yazanAjan;
    const yanitKarti = gorev.soru ? { k, adres: soruAdresi, anahtar: soruKimligi(yol, gorev) } : null;
    const taslak = this.taslaklar.al(yol, gorev);
    const soran = gorev.soru ? projeAjani(yol, soruAdresi) : null;
    this.cizilenYanitKarti = yanitKarti;
    const bagli = yazan ?? projeAjani(yol, gorev.denetleyenAjan);
    const devralabilir = ajanlar.filter((x) => programAraci(x.program) && x.address !== gorev.yazanAjan);
    const bekleyen = kilit(pano, gorev);
    const sonraki = !bekleyen && !this.soranlar.has(yazan?.address) && yazan?.status !== "blocked" ? SONRAKI[gorev.asama] : null;
    const satir = (ad, icerik) => h_flex().items_start().gap(8)
      .child(div().w(80).flex_none().py(8).text_color(t.muted).child(ad))
      .child(div().flex_1().min_w_0().child(icerik));
    const altBaslik = (metin) => div().font_medium().child(metin);
    return camKart(v_flex().id("gorev-ayrinti").flex_none().p(16).rounded(12).bg(t.raised).border_1().border_color(t.border))
      .child(baslik(gorev.ad))
      .child(v_flex().gap(8).py(16).text_size(13)
        .child(satir("Aşama", this.secici("asama", "Aşama", SUTUNLAR, gorev.asama, (asama, cx) => this.tasi(cx, k, asama), { kapali: mesgul })))
        .when(gorev.bagimli.length > 0, (el) => el.child(satir("Bağımlı", v_flex().py(8).children(gorev.bagimli.map((no) => {
          const g = pano.gorevler.find((x) => x.no === no);
          return div().child(`T-${no} ${g?.ad ?? ""}${g?.asama === "bitti" ? " (bitti)" : ""}`);
        })))))
        .when(!yazan && gorev.asama !== "bitti" && ajanlar.length > 0, (el) => el.child(satir("Ajan",
          this.secici("ajan-bagla", "Ajan", ajanlar.map((x) => [x.address, secimAdi(x)]), null,
            (adres, cx) => this.ajanBagla(cx, k, ajanlar.find((x) => x.address === adres)), { kapali: mesgul, bos: "Ajan bağla" })))))
      .when(Boolean(gorev.soru), (el) => el.child(v_flex().gap(8).p(12).mb(16).rounded(kose("alan")).bg(t.blockbg)
        .child(etiket(soruAdresi ? `${ajanAdi(soruAdresi)} soruyor` : "Ajan bağlı değil"))
        .child(div().font_medium().child(gorev.soru.metin))
        .child(sira().children(gorev.soru.secenekler.map((s, i) => dugme(`yanit-${i}`, div().min_w_0().child(s),
          (cx) => this.yanitGonder(cx, k, s, soruAdresi), { birincil: i === 0, kapali: mesgul }).h_auto().min_h(36).py(4).max_w_full().accessibility_label(s))))
        .when(Boolean(taslak), (el) => el.child(this.alan(Input.new(taslak)).w_full()))
        .child(sira()
          .child(dugme("yanit-gonder", "Gönder", (cx) => this.serbestYanit(cx, yanitKarti.anahtar), { kapali: mesgul }))
          .when(this.kartHata.get(a) === IZINDE && Boolean(soran), (el) => el
            .child(dugme("yanit-terminal", terminalYazisi(soran), (cx) => this.terminalAc(cx, soran)))))))
      .when(this.kartHata.has(a), (el) => el.child(mesaj("İşlem yapılamadı", this.kartHata.get(a), { hata: true }).mb(16)))
      .child(altBaslik("İş devri"))
      .child(this.adimlarListesi(gorev))
      .when(Boolean(sonraki), (el) => el.child(sira().pb(16).child(dugme("sonraki", sonraki[1],
        (cx) => this.tasi(cx, k, sonraki[0]), { birincil: true, kapali: mesgul }))))
      .child(altBaslik("Kabul ölçütü"))
      .child(v_flex().pt(8).pb(16).text_size(13)
        .children(gorev.olcut.map((o, i) => Button.new(`olcut-${i}`)
          .flex().flex_none().items_start().gap(8).py(4).rounded(kose("cip")).cursor_pointer()
          .border_1().border_color("#00000000").text_color(t.foreground)
          .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak))
          .accessibility_label(`${o.ad}, ${o.tamam ? "tamam" : "tamam değil"}`)
          .on_click((_e, cx) => this.degistir(cx, k, "olcutIsaretle", i, o.ad, !o.tamam))
          .child(ikon(o.tamam ? "ok" : "box", 18).text_color(o.tamam ? t.done : t.foreground))
          .child(div().flex_1().min_w_0().child(o.ad))))
        .when(!gorev.olcut.length, (el) => el.child(etiket("Ölçüt yok"))))
      .child(sira().gap(8)
        .when(Boolean(bagli), (el) => el.child(dugme("terminal-ac", terminalYazisi(bagli), (cx) => this.terminalAc(cx, bagli))))
        .child(dugme("ayrinti-kapat", "Kapat", (cx) => this.sec(null, cx))))
      .child(v_flex().gap(8).mt(16).pt(16).border_t_1().border_color(t.border)
        .child(etiket(yazanAd ? `Yazan ajan ${yazanAd}${yazanAcik ? "" : " açık değil"}` : "Yazan ajan bağlı değil"))
        .child(sira()
          .when(!yazan && !gorev.yazanAjan && Boolean(gorev.yazan) && gorev.asama !== "bitti", (el) => el.child(
            dugme("ajan-baslat", this.baslayan.has(a) ? "Başlıyor…" : mesgul ? "Bekle…" : "Ajan başlat", (cx) => this.ajanBaslat(cx, k),
              { birincil: true, kapali: mesgul || this.baslayan.has(a) || Boolean(bekleyen) })))
          .children(this.devamDugmeleri(k))
          .child(dugme("devret", this.devret ? "Vazgeç" : "Devret", (cx) => { this.devret = !this.devret; cx.notify(); }))
          .when(Boolean(bagli), (el) => el.child(dugme("terminal-yanda", "Panonun altında aç", (cx) => this.terminalYanda(cx, bagli)))))
        .when(this.onay?.a === a, (el) => el.child(talimatKutusu(this.onay.talimat, ayarDosyasi(yol), (cx) => {
          const { yol, talimat, rol, devam } = this.onay;
          talimatOnayla(yol, talimat);
          this.ajanBaslat(cx, k, rol, devam);
        }, (cx) => { this.onay = null; cx.notify(); })))
        .when(Boolean(bekleyen), (el) => el.child(etiket(`Başlatmak için önce T-${bekleyen} bitmeli.`)))
        .when(this.devret, (el) => el
          .child(etiket("Yeni yazan araç (eski ajan açık kalır)"))
          .child(sira().children(ARACLAR.map((x) => secenek(`devret-${x}`, ARAC_AD[x], false, (cx) => this.devretArac(cx, k, x), { arac: x }))))
          .child(etiket(devralabilir.length ? "Ya da açık bir ajana devret" : "Devralacak başka açık ajan yok"))
          .child(sira().children(devralabilir.map((x) => secenek(`devret-ajan-${x.address}`, secimAdi(x), false, (cx) => this.ajanBagla(cx, k, x))))))
        .child(this.silOnay
          ? v_flex().gap(8)
            .child(div().text_color(t.blocked).child(`T-${gorev.no} silinsin mi?`))
            .child(sira()
              .child(dugme("sil-evet", "Sil", (cx) => {
                this.silOnay = false;
                this.degistir(cx, k, "sil");
              }, { birincil: true }))
              .child(dugme("sil-hayir", "Vazgeç", (cx) => { this.silOnay = false; cx.notify(); })))
          : sira().child(baglanti("sil", "Görevi sil", (cx) => { this.silOnay = true; cx.notify(); }))));
  }

  alan(girdi) {
    const t = renk();
    return camAlan(h_flex().min_h(36).px(12).py(4).items_center().rounded(kose("alan")).border_1().border_color(t.border).bg(t.raised))
      .child(girdi.flex_1().text_color(t.foreground));
  }

  // Tek satır: ad, proje, Plana ekle, Vazgeç. Model, denetleyen, önkoşul ve ölçütler "Ayrıntı" ile.
  formSatiri() {
    const t = renk();
    const form = this.form;
    const gorevler = this.erisim.pano(form.yol)?.gorevler ?? [];
    const secim = (alanAdi, sec) => sira().children(ARACLAR.map((x) =>
      secenek(`form-${alanAdi}-${x}`, ARAC_AD[x], form[alanAdi] === x, (cx) => { sec(x); cx.notify(); }, { arac: x })));
    const kapali = this.mesgul.has("form") || form.yukleniyor || Boolean(form.ayarHata);
    const govde = v_flex().id("gorev-form").flex_none().gap(8).pb(16)
      .child(h_flex().items_start().flex_wrap().gap(8)
        // Dar alanda ad kendi satırına yayılır.
        .child(this.alan(Input.new(this.ad)).flex_1().min_w(240))
        // Hedef, seçili projeyse gizlenir; süzgeç form açıkken değişirse görünür.
        .when(seciliProje()?.yol !== form.yol, (el) => el.child(div().w(150).flex_none()
          .child(this.secici("form-proje", "Proje", projeler().map((p) => [p.yol, p.ad]), form.yol, (yol, cx) => this.formProjeSec(cx, form, yol)))))
        .child(dugme("form-ekle", this.mesgul.has("form") ? "Bekle…" : "Plana ekle", (cx) => this.formKaydet(cx), { birincil: true, kapali }))
        .child(dugme("form-vazgec", "Vazgeç", (cx) => { this.form = null; cx.notify(); }))
        .child(dugme("form-ayrinti", "Ayrıntı", (cx) => { this.ayrintiAcik = !this.ayrintiAcik; cx.notify(); })
          .aria_selected(this.ayrintiAcik)))
      .when(form.yukleniyor, (el) => el.child(etiket("Proje ayarları okunuyor…")))
      .when(Boolean(form.ayarHata), (el) => el.child(mesaj("Proje ayarları okunamadı", form.ayarHata, { hata: true })))
      .when(Boolean(form.hata), (el) => el.child(mesaj("Görev eklenemedi", form.hata, { hata: true })))
      .when(this.ayrintiAcik && !form.yukleniyor && !form.ayarHata, (el) => el.child(camKart(v_flex().gap(8).p(16).rounded(12)
        .bg(t.surface).border_1().border_color(t.border))
        .child(etiket("Yazan"))
        .child(secim("yazan", (x) => {
          form.yazan = x;
          if (form.denetleyen === x) form.denetleyen = ARACLAR.find((y) => y !== x);
        }))
        .child(this.alan(Input.new(this.yazanModel)))
        .child(etiket("Denetleyen"))
        .child(secim("denetleyen", (x) => { form.denetleyen = x; }))
        .child(this.alan(Input.new(this.denetleyenModel)))
        .when(gorevler.length > 0, (el) => el.child(etiket("Önkoşul")).child(sira().children(gorevler.map((g) =>
          secenek(`form-bagimli-${g.no}`, `T-${g.no} ${g.ad}`, form.bagimli.includes(g.no), (cx) => {
            form.bagimli = form.bagimli.includes(g.no) ? form.bagimli.filter((n) => n !== g.no) : [...form.bagimli, g.no];
            cx.notify();
          })))))
        .child(etiket("Ölçütler"))
        .child(this.alan(Textarea.new(this.olcutler).h(96)))));
    // Cam açıkken form duvar kâğıdının üstünde durmasın.
    return camAcik() ? camKart(govde.p(12).mb(12)) : govde;
  }

  // Bir göreve bağlı olmayan, başka ajan da yönetmeyen ajanlar.
  serbestSerit(veri) {
    const t = renk();
    const secili = seciliProje();
    const spaceler = new Set((secili ? [secili] : projeler()).flatMap((p) => p.spaceler));
    const tumu = this.dizin.hepsi;
    const bagli = new Set(veri.gorevler.filter((k) => k.gorev.asama !== "bitti")
      .flatMap((k) => [k.gorev.yazanAjan, k.gorev.denetleyenAjan]));
    const yoneten = new Set(tumu.map((a) => a.parent));
    const liste = tumu.filter((a) => spaceler.has(a.space) && programAraci(a.program) && !bagli.has(a.address) && !yoneten.has(a.address));
    if (!liste.length) return null;
    const serit = h_flex().id("serbest").flex_none().flex_wrap().items_center().gap(12).px(12).py(8).mb(12).rounded(kose("alan"))
      .border_1().border_color(t.muted).text_size(13);
    return camKart(serit).border_dashed().border_color(t.muted)
      .child("Göreve bağlı değil")
      .children(liste.map((ajan) => ajanCipi(`serbest-${ajan.address}`, {
        arac: programAraci(ajan.program), ad: ajanAdi(ajan, this.dizin.terminaller), durum: this.soranlar.has(ajan.address) ? "blocked" : ajan.status,
        bas: (e) => { this.tasima = { ajan: ajan.address, x: e.position.x, y: e.position.y, aktif: false, kart: null }; },
      }).flex_none().on_click((_e, cx) => {
        if (this.suruklendi) this.suruklendi = false;
        else this.terminalAc(cx, ajan);
      })))
      .child(div().text_color(t.muted).child("Bir kartın üstüne sürükle"));
  }

  govde(veri) {
    if (veri.durum === "yukleniyor") return iskelet();
    if (veri.durum === "hata") return mesaj("Pano açılamadı", veri.hatalar[0].mesaj, { hata: true });
    const secili = seciliProje();
    if (veri.durum === "bos") return secili || projeler().length
      ? mesaj(secili ? "Bu projede görev yok" : "Henüz görev yok", "“Yeni görev” ile ilk kartı ekle.")
      : mesaj("Henüz proje yok", "Görev eklemek için önce bir proje ekle.", {
        eylem: dugme("gorev-proje", "Yeni proje ekle", () => yeniProjeAc(), { birincil: true }),
      });
    const boy = globalThis.window.viewport_size().height / settings().zoom;
    return h_flex().id("pano").w_full().min_w_0().gap(12).pb(8)
      // Pano'da sütunlar eşit boydadır; Bölünmüş'te her biri kendi içeriği kadar.
      .when(terminalAcik(), (el) => el.items_start()).when(!terminalAcik(), (el) => el.items_stretch()).min_h(Math.round(terminalAcik() ? 248 : Math.min(560, boy * 0.64)) + 8)
      .overflow_x_scroll()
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
    this.soranlar = new Set(veri.gorevler.filter((k) => k.gorev.soru).map((k) => k.gorev.soru.ajan ?? k.gorev.yazanAjan));
    const detay = this.bul(this.secim);
    this.cizilenYanitKarti = null;
    this.dizinle();
    // Dar pencerede ayrıntı panonun üstüne geçer.
    const dar = this.genislik > 0 && this.genislik < 900;
    const panel = detay ? div().flex_none().when(!dar, (el) => el.w(280)).when(dar, (el) => el.w_full()).child(this.ayrinti(detay)) : null;
    const pano = div().min_w_0().when(!dar, (el) => el.flex_1()).when(dar, (el) => el.w_full()).child(this.govde(veri));
    const icerik = dar ? v_flex().flex_none().gap(16) : h_flex().flex_none().w_full().items_start().gap(16);
    if (dar && panel) icerik.child(panel);
    icerik.child(pano);
    if (!dar && panel) icerik.child(panel);
    return v_flex().id("gorevler").size_full().min_w_0().text_size(14).line_height("20px").text_color(t.foreground)
      .on_size_change(({ width }, cx) => {
        const yeni = Math.round(width / settings().zoom);
        if (yeni === this.genislik) return;
        this.genislik = yeni;
        cx.notify();
      })
      .on_window_mouse_move((e, cx) => this.surukle(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.birak(cx))
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (this.secimKutusu.acik) this.secimKutusu.kapat();
        else if (this.form) this.form = null;
        else if (this.secim) this.secim = null;
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(v_flex().id("gorev-kaydir").size_full().overflow_y_scrollbar().p(OLCU.bosluk)
        .child(v_flex().flex_none().w_full()
          .on_size_change(({ height }) => { this.icerikBoyu = Math.round(height / (settings().zoom ?? 1)); })
        .when(veri.durum === "dolu" && veri.hatalar.length > 0, (el) => el.child(mesaj("Bir pano açılamadı",
          veri.hatalar.map((h) => h.mesaj).join(" "), { hata: true }).flex_none().mb(16)))
        .when(Boolean(this.form), (el) => el.child(this.formSatiri()))
        .when(veri.durum === "dolu", (el) => {
          const serit = this.serbestSerit(veri);
          return serit ? el.child(serit) : el;
        })
        .child(icerik)));
  }
}
