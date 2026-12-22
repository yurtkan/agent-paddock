import { dilAyarla, m } from "../cekirdek/dil.js";
import { randomUUID } from "crypto";
import { closeOverlay, focused, openOverlay, setShared, shared, settings, window } from "herdr";
import { bildirimGizli, bildirimYerlesimi, KART_KENAR, soruKimligi } from "../cekirdek/hiz.js";
import { bekleyenListesi, programAraci } from "../cekirdek/ozet.js";
import { BILDIRIM_GONDERIM, BILDIRIM_KAPALI, BILDIRIM_OLCU, BILDIRIM_TASLAK } from "../ekranlar/bildirim.js";
import { kapananlar } from "../cekirdek/etkilesim.js";
import { PanoErisim } from "./pano.js";
import { etkinEkran, listeDurumu, projeler, seciliProje } from "./proje.js";
import { yerelTumAjanlar } from "./yanit.js";
import { araAcik } from "./git.js";

const GORULEN = "agent-paddock.gorulenBildirimler";
const ajanAdi = (a, adres) => a?.pane_name || a?.program?.name || a?.name || adres || m("Ajan");
const GOZ_AT = "agent-paddock.bildirimGozAt";
/** Seni bekleyenler: pano soruları ve sorusu olmayan bekleyen ajanlar (alt ajanlar dahil).
 *  secili verilirse ajanlar o projeyle sınırlıdır. */
export function bekleyenler(gorevler, projeListesi, secili = null) {
  const liste = bekleyenListesi(gorevler, yerelTumAjanlar(), new Map(projeListesi.map((p) => [p.yol, p.spaceler])));
  return secili ? liste.filter((b) => (b.tur === "soru" ? b.yol === secili.yol : secili.spaceler.includes(b.ajan.space))) : liste;
}

export class Bildirimler {
  constructor() {
    this.erisim = new PanoErisim(() => listeDurumu() === "loading" ? null : projeler().map((p) => p.yol), () => window()?.visible !== false);
    this.gorulen = new Set(shared(GORULEN) ?? []);
    this.engeller = new Set();
  }

  tik(cx) {
    dilAyarla(shared("agent-paddock.ayar")?.dil);
    if (window()?.visible === false) {
      this.erisim.kapat();
      return;
    }
    this.erisim.esitle(cx);
    // Paddock ayarlarında kartlar kapalıysa açık olan da kapanır; menü rozeti ayrıca sayar.
    if (shared("agent-paddock.ayar")?.bildirim === false) {
      if (this.acik) closeOverlay(this.acik.id);
      this.acik = null;
      return;
    }
    // Süresi dolan Ara kaydı burada da temizlenir; ilk bildirim için yeniden tıklama gerekmez.
    if (araAcik()) return;
    const { durum, gorevler } = this.erisim.oku();
    if (durum === "yukleniyor") return;
    const taslaklar = shared(BILDIRIM_TASLAK) ?? {};
    const biten = Object.keys(taslaklar).length
      ? kapananlar(Object.keys(taslaklar), this.erisim.oku(), this.erisim.yollar()) : [];
    if (biten.length) {
      setShared(BILDIRIM_TASLAK, Object.fromEntries(Object.entries(taslaklar).filter(([a]) => !biten.includes(a))));
    }
    const kapali = shared(BILDIRIM_KAPALI);
    if (this.acik?.ornek === kapali) this.acik = null;
    const ajanlar = yerelTumAjanlar();
    const projelerListe = projeler();
    const sorular = gorevler.filter(({ gorev }) => gorev.soru).map(({ yol, gorev }) => {
      const adres = gorev.soru.ajan ?? gorev.yazanAjan;
      const a = ajanlar.find((a) => a.address === adres);
      return { kimlik: soruKimligi(yol, gorev), yol, gorev, adres, ajan: ajanAdi(a, adres),
        proje: projelerListe.find((p) => p.yol === yol)?.ad ?? yol, arac: programAraci(a?.program) ?? gorev.yazan?.arac ?? null };
    });
    const engeller = ajanlar.filter((a) => a.status === "blocked").map((a) => {
      const p = projelerListe.find((p) => p.spaceler.includes(a.space));
      return { kimlik: JSON.stringify([a.address, a.since ?? null]),
        yol: p?.yol ?? null, proje: p?.ad ?? a.space_name ?? m("Terminal"),
        ajan: ajanAdi(a, a.address), adres: a.address, arac: programAraci(a.program) };
    });
    const hedefler = [...sorular, ...engeller.filter((e) => !sorular.some((s) => s.adres === e.adres && s.yol === e.yol))];
    const ekran = etkinEkran();
    const secili = seciliProje()?.yol;
    const terminal = focused()?.terminal;
    const gizli = (h) => bildirimGizli(ekran, secili, h, terminal);
    if (this.acik && shared(BILDIRIM_GONDERIM) !== this.acik.ornek) {
      const hedef = hedefler.find((h) => h.kimlik === this.acik.kimlik);
      if (!hedef || gizli(hedef)) {
        closeOverlay(this.acik.id);
        this.acik = null;
      } else {
        this.konumla(hedef);
      }
    }
    this.engeller = new Set(engeller.filter((e) => this.engeller.has(e.kimlik) ||
      sorular.some((s) => s.yol === e.yol && s.adres === e.adres)).map((e) => e.kimlik));
    let degisti = false;
    for (const h of hedefler) {
      const gorulen = h.gorev ? this.gorulen : this.engeller;
      if (gorulen.has(h.kimlik)) continue;
      if (!gizli(h)) {
        if (this.acik || !this.konumla(h)) continue;
      }
      gorulen.add(h.kimlik);
      degisti ||= Boolean(h.gorev);
    }
    if (degisti) setShared(GORULEN, [...this.gorulen]);
  }

  konumla(hedef) {
    const onceki = this.acik;
    const zoom = settings().zoom ?? 1;
    const gorunum = globalThis.window.viewport_size();
    const sinir = bildirimYerlesimi(gorunum, zoom);
    if (!sinir) return false;
    const olcu = shared(BILDIRIM_OLCU);
    const gozAt = shared(GOZ_AT) === hedef.kimlik;
    const ayniBoyut = onceki?.width === sinir.width && onceki?.azamiBoy === sinir.azamiBoy && onceki?.zoom === zoom;
    const guncelOlcu = olcu?.ornek === onceki?.ornek ? olcu : null;
    const icerikBoyu = ayniBoyut ? (guncelOlcu?.boy ?? onceki.icerikBoyu) : null;
    const { at, width, azamiBoy } = bildirimYerlesimi(gorunum, zoom, icerikBoyu);
    if (ayniBoyut && onceki.icerikBoyu === icerikBoyu && onceki.at.x === at.x && onceki.at.y === at.y) return true;

    // Önce doğal yüksekliği ölç, sonra ölçülen kartı sağ alt köşeye yerleştir.
    // Ölçüm kopyası görünmez ve odak almaz. Her açılış yeni bir örnek kimliği alır.
    const ornek = randomUUID();
    const hata = (guncelOlcu ? guncelOlcu.hata : onceki?.hata) ?? null;
    const konum = icerikBoyu == null ? { x: at.x, y: KART_KENAR * zoom } : at;
    const id = openOverlay({ mod: "agent-paddock", kind: "window", frame: "none", at: konum, width,
      props: { parca: "bildirim", ornek, width, azamiBoy, zoom, icerikBoyu, hata, gozAt, ...hedef } });
    this.acik = { id, ornek, kimlik: hedef.kimlik, at, width, azamiBoy, zoom, icerikBoyu, hata };
    if (onceki) closeOverlay(onceki.id);
    return true;
  }

  kapat() {
    this.erisim.kapat();
    if (this.acik) closeOverlay(this.acik.id);
  }
}
