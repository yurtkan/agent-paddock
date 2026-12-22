import { randomUUID } from "crypto";
import { closeOverlay, focused, openOverlay, setShared, shared, settings, window } from "herdr";
import { bildirimGizli, bildirimYerlesimi, soruKimligi } from "../cekirdek/hiz.js";
import { BILDIRIM_GONDERIM, BILDIRIM_KAPALI, BILDIRIM_OLCU } from "../ekranlar/bildirim.js";
import { PanoErisim } from "./pano.js";
import { etkinEkran, listeDurumu, projeler, seciliProje } from "./proje.js";
import { yerelTumAjanlar } from "./yanit.js";
import { araAcik } from "./git.js";

const GORULEN = "kokpit.gorulenBildirimler";
const ajanAdi = (a, adres) => a?.pane_name || a?.program?.name || a?.name || adres || "Ajan";

export class Bildirimler {
  constructor() {
    this.erisim = new PanoErisim(() => listeDurumu() === "loading" ? null : projeler().map((p) => p.yol), () => window()?.visible !== false);
    this.gorulen = new Set(shared(GORULEN) ?? []);
    this.engeller = new Set();
  }

  tik(cx) {
    if (window()?.visible === false) {
      this.erisim.kapat();
      return;
    }
    this.erisim.esitle(cx);
    if (araAcik()) return;
    const { durum, gorevler } = this.erisim.oku();
    if (durum === "yukleniyor") return;
    const kapali = shared(BILDIRIM_KAPALI);
    if (this.acik?.ornek === kapali) this.acik = null;
    const ajanlar = yerelTumAjanlar();
    const projelerListe = projeler();
    const sorular = gorevler.filter(({ gorev }) => gorev.soru).map(({ yol, gorev }) => {
      const adres = gorev.soru.ajan ?? gorev.yazanAjan;
      const a = ajanlar.find((a) => a.address === adres);
      return { kimlik: soruKimligi(yol, gorev), yol, gorev, adres, ajan: ajanAdi(a, adres),
        proje: projelerListe.find((p) => p.yol === yol)?.ad ?? yol };
    });
    const engeller = ajanlar.filter((a) => a.status === "blocked").map((a) => {
      const p = projelerListe.find((p) => p.spaceler.includes(a.space));
      return { kimlik: JSON.stringify([a.address, a.since ?? null]),
        yol: p?.yol ?? null, proje: p?.ad ?? a.space_name ?? "Terminal",
        ajan: ajanAdi(a, a.address), adres: a.address };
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
    const ayniBoyut = onceki?.width === sinir.width && onceki?.azamiBoy === sinir.azamiBoy && onceki?.zoom === zoom;
    const guncelOlcu = olcu?.ornek === onceki?.ornek ? olcu : null;
    const icerikBoyu = ayniBoyut ? (guncelOlcu?.boy ?? onceki.icerikBoyu) : null;
    const { at, width, azamiBoy } = bildirimYerlesimi(gorunum, zoom, icerikBoyu);
    if (ayniBoyut && onceki.icerikBoyu === icerikBoyu && onceki.at.x === at.x && onceki.at.y === at.y) return true;

    // Önce doğal yüksekliği ölç, sonra ölçülen kartı sağ alt köşeye yerleştir.
    // Ölçüm kopyası görünmez ve odak almaz. Her açılış yeni bir örnek kimliği alır.
    const ornek = randomUUID();
    const hata = (guncelOlcu ? guncelOlcu.hata : onceki?.hata) ?? null;
    const konum = icerikBoyu == null ? { x: at.x, y: 24 * zoom } : at;
    const id = openOverlay({ mod: "kokpit", kind: "window", frame: "none", at: konum, width,
      props: { parca: "bildirim", ornek, width, azamiBoy, zoom, icerikBoyu, hata, ...hedef } });
    this.acik = { id, ornek, kimlik: hedef.kimlik, at, width, azamiBoy, zoom, icerikBoyu, hata };
    if (onceki) closeOverlay(onceki.id);
    return true;
  }

  kapat() {
    this.erisim.kapat();
    if (this.acik) closeOverlay(this.acik.id);
  }
}
