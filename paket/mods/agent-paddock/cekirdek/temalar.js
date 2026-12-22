// Temalar ve düzene uygulanmaları. Saf: gpui ya da herdr kullanmaz.
// Sonuç her zaman buradaki taban paletten üretilir; düzendeki eski renkler okunmaz.

// Uyarı zemini her temada sıcak kalır; koyu renkli zeminlerde Agent Paddock'unki zeytine çaldığı için daha kızıldır.
// Alanlar: zemin, sayfa, terminal, ofis, yan, kart, kabuk, yuksek, secili, yazi, soluk, vurgu, vurguYazi, cip.
const tema = (id, ad, r) => ({ id, ad, ...Object.fromEntries(
  ["zemin", "sayfa", "terminal", "ofis", "yan", "kart", "kabuk", "yuksek", "secili", "yazi", "soluk", "vurgu", "vurguYazi", "cip"]
    .map((alan, i) => [alan, r.split(" ")[i]])), blok: "#46291f" });

export const TEMALAR = [
  { ...tema("paddock", "Paddock", "#091214 #0e191b #0a1416 #0a1113 #101b1d #142123 #0d1a1c #1b2b2d #273a3c #eaf3f1 #a9bebb #8fdccb #06211d #33494b"),
    vurguUstu: "#a9e8da", blok: "#3a2a24" },
  tema("gece", "Gece mavisi", "#0a0f1a #0f1625 #0b111d #0a0f19 #111a29 #151f31 #0e1524 #1c2940 #2a3956 #e9eefa #a6b4d0 #8db8ff #071a38 #364766"),
  tema("alacakaranlik", "Alacakaranlık", "#110d19 #181325 #130f1d #100d18 #1a1528 #201a30 #161122 #2a2240 #3a3054 #f0ecf8 #b8aecd #c4a7f5 #1e0f3a #483d65"),
  tema("orman", "Orman", "#0b120d #111b14 #0d150f #0b110d #131e16 #18251b #101a13 #1f3023 #2c4231 #ecf4ec #a9bdab #a5d98a #102406 #38523e"),
  tema("komur", "Kömür", "#101010 #171717 #121212 #0f0f0f #1a1a1a #202020 #151515 #292929 #383838 #efefef #b3b3b3 #c9ced6 #15181c #464646"),
];

export const VURGULAR = [
  ["#5fd4d4", "Turkuaz"], ["#7db4ef", "Mavi"], ["#c4a7f5", "Mor"], ["#f0a6c8", "Pembe"],
  ["#f28b82", "Kırmızı"], ["#eed08a", "Sarı"], ["#a5d98a", "Yeşil"],
];

export const ZEMINLER = [["manzara", "Manzara"], ["cam", "Masaüstü"], ["gorsel", "Görsel"], ["duz", "Düz"]];
export const VARSAYILAN_SECIM = { tema: "paddock", vurgu: null, zemin: "manzara", cam: true, saydamlik: 70, arkaSaydamlik: 60, gorsel: null };
export const SAYDAMLIK_EN_COK = 90;

// Kullanıcının görseli uygulama klasörüne kopyalanır; kayıtta yalnız oraya göre yol durur.
const GORSEL_YOLU = /^backgrounds\/agent-paddock-[0-9a-f]+\.(png|jpg|jpeg|webp)$/;
/** Seçilen dosyanın küçük harfli uzantısı; çizilemeyen türse null. */
export const gorselUzantisi = (yol) => /\.(png|jpg|jpeg|webp)$/i.exec(yol)?.[1].toLowerCase() ?? null;
const yuzde = (deger, enCok, yoksa) => (Number.isFinite(deger) ? Math.min(enCok, Math.max(0, Math.round(deger))) : yoksa);

export const renkGecerli = (renk) => typeof renk === "string" && /^#[0-9a-f]{6}$/i.test(renk);

export function secimCoz(deger) {
  return {
    tema: TEMALAR.some((t) => t.id === deger?.tema) ? deger.tema : VARSAYILAN_SECIM.tema,
    vurgu: renkGecerli(deger?.vurgu) ? deger.vurgu.toLowerCase() : null,
    zemin: ZEMINLER.some(([z]) => z === deger?.zemin) ? deger.zemin : VARSAYILAN_SECIM.zemin,
    // Eski kayıtta bu iki alan yoktur.
    cam: deger?.cam !== false,
    saydamlik: yuzde(deger?.saydamlik, SAYDAMLIK_EN_COK, VARSAYILAN_SECIM.saydamlik),
    arkaSaydamlik: yuzde(deger?.arkaSaydamlik, 100, VARSAYILAN_SECIM.arkaSaydamlik),
    gorsel: typeof deger?.gorsel === "string" && GORSEL_YOLU.test(deger.gorsel) ? deger.gorsel : null,
  };
}

const kanallar = (renk) => [1, 3, 5].map((i) => parseInt(renk.slice(i, i + 2), 16));
function parlaklik(renk) {
  const [r, g, b] = kanallar(renk).map((k) => (k / 255 <= 0.04045 ? k / 255 / 12.92 : ((k / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG karşıtlık oranı (#rrggbb). */
export function karsitlik(a, b) {
  const [acik, koyu] = [parlaklik(a), parlaklik(b)].sort((x, y) => y - x);
  return (acik + 0.05) / (koyu + 0.05);
}
const karis = (renk, hedef, oran) => "#" + kanallar(renk)
  .map((k) => Math.round(k + (hedef - k) * oran).toString(16).padStart(2, "0")).join("");

// Vurgu üstündeki yazı: temanın zemini, yetmezse beyaz, o da yetmezse siyah (4.5:1).
const yaziSec = (vurgu, zemin) => (karsitlik(vurgu, zemin) >= 4.5 ? zemin
  : karsitlik(vurgu, "#ffffff") >= karsitlik(vurgu, "#000000") ? "#ffffff" : "#000000");

// Odak çizgisi her yüzeyde seçilsin: vurgu 3:1'e ulaşana kadar açılır.
function odakRengi(vurgu, t) {
  const yuzeyler = [t.zemin, t.sayfa, t.terminal, t.ofis, t.yan, t.kart, t.yuksek, t.secili];
  for (let oran = 0; ; oran += 0.1) {
    const renk = karis(vurgu, 255, Math.min(oran, 1));
    if (oran >= 1 || yuzeyler.every((y) => karsitlik(renk, y) >= 3)) return renk;
  }
}

/** Seçili temanın paleti; vurgu, üstündeki yazı, üzerine gelme ve odak tonu seçime göre. */
export function palet(secim) {
  const { tema: id, vurgu: secilen } = secimCoz(secim);
  const t = TEMALAR.find((x) => x.id === id);
  const vurgu = secilen ?? t.vurgu;
  const vurguYazi = secilen ? yaziSec(vurgu, t.zemin) : t.vurguYazi;
  // Üzerine gelme tonu yazıdan uzaklaşır: açık yazıda koyulaşır, koyu yazıda açılır.
  const vurguUstu = (!secilen && t.vurguUstu)
    || (vurguYazi === "#ffffff" ? karis(vurgu, 0, 0.2) : karis(vurgu, 255, 0.25));
  return { ...t, vurgu, vurguYazi, vurguUstu, odak: odakRengi(vurgu, t) };
}

const alfaKodu = (alfa) => Math.round(alfa * 255).toString(16).padStart(2, "0");

/** Masaüstü zemininde kökün renk katmanı: 0 → dolu, 100 → katman yok. Sınır konmaz; okunmazsa uyarılır. */
export const kokAlfa = (secim) => 1 - secimCoz(secim).arkaSaydamlik / 100;

/** manzara.jpg'nin en açık yeri (ay). */
export const MANZARA_EN_ACIK = "#585141";

const harmanla = (ust, alt, alfa) => "#" + kanallar(ust)
  .map((k, i) => Math.round(k * alfa + kanallar(alt)[i] * (1 - alfa)).toString(16).padStart(2, "0")).join("");

// Arkasında ne olacağı bilinmeyen zeminler (masaüstü, kullanıcının görseli).
const bilinmeyenArka = (zemin) => zemin === "cam" || zemin === "gorsel";

const alfalar = new Map();
// istenen alfa, soluk yazı arka üstünde 4.5:1 kalacak kadar yükseltilir. Her çizimde sorulduğu için saklanır.
function okunurZemin(secim, renk, istenen, arka) {
  const { tema } = secimCoz(secim);
  const anahtar = `${tema}|${renk}|${istenen}|${arka}`;
  if (!alfalar.has(anahtar)) {
    const p = palet(secim);
    let alfa = istenen;
    while (arka && alfa < 1 && karsitlik(p.soluk, harmanla(renk, arka, Math.round(alfa * 255) / 255)) < 4.5) alfa += 0.01;
    alfalar.set(anahtar, `${renk}${alfaKodu(Math.min(1, alfa))}`);
  }
  return alfalar.get(anahtar);
}

/** Cam yüzen yüzeyin (menü paneli, kapsül) zemini. Masaüstü ve görselde kullanıcının saydamlığı
 *  kısıtlanmaz (arkaUyarisi söyler). */
export const camZemini = (secim, saydamlik = secimCoz(secim).saydamlik) =>
  okunurZemin(secim, palet(secim).yan, 1 - saydamlik / 100,
    bilinmeyenArka(secimCoz(secim).zemin) ? null : MANZARA_EN_ACIK);

/** Cam kartın zemini (alan: kart | secili | blok); alfa en az .82, arkası beyaz olsa da okunur. */
export const kartZemini = (secim, alan = "kart") =>
  okunurZemin(secim, palet(secim)[alan], 1 - (secimCoz(secim).saydamlik / SAYDAMLIK_EN_COK) * 0.18,
    bilinmeyenArka(secimCoz(secim).zemin) ? "#ffffff" : MANZARA_EN_ACIK);

/** Kart dışında duran yazının arkasındaki hapın zemini. Arkası bilinen zeminlerde ve cam kapalıyken null. */
export function etiketZemini(secim) {
  const { zemin, cam } = secimCoz(secim);
  return cam && bilinmeyenArka(zemin) ? kartZemini(secim) : null;
}

/** Arka plan bembeyazsa sol menü ya da kapsül yazısı 4.5:1 altına düşer mi? */
export function arkaUyarisi(secim) {
  const { zemin, cam, gorsel } = secimCoz(secim);
  if (!bilinmeyenArka(zemin) || (zemin === "gorsel" && !gorsel)) return false;
  const p = palet(secim);
  let arka = zemin === "cam" ? harmanla(p.sayfa, "#ffffff", kokAlfa(secim)) : "#ffffff";
  if (cam) {
    const panel = camZemini(secim);
    arka = harmanla(panel.slice(0, 7), arka, parseInt(panel.slice(7), 16) / 255);
  }
  return karsitlik(p.soluk, arka) < 4.5;
}

// Uyarı ve durum renkleri her temada aynıdır.
export function temaRenkleri(secim) {
  const p = palet(secim);
  return {
    background: `${p.zemin}00`, surface: p.kart, canvas: "#00000000", chrome: `${p.kabuk}d9`,
    popover: p.yuksek, raised: p.yuksek, hover: "#ffffff14", selected: p.secili,
    border: `${p.yazi}1f`, input: `${p.yazi}1f`, foreground: p.yazi, muted: p.soluk, dim: p.soluk,
    accent: p.vurgu, accent_foreground: p.vurguYazi, solid: p.vurgu, solid_foreground: p.vurguYazi,
    selection: p.secili, working: "#8fdccb", blocked: "#ffb08a", done: "#b3dd9c", idle: p.soluk,
  };
}

// Düzende sabit renk taşıyan düğümler: id → palet alanı.
const DUGUMLER = { ekranlar: "sayfa", "gorev-terminal-kutu": "zemin", main: "terminal", "terminal-soru": "terminal", ofis: "ofis" };

// Cam kapalıyken ekran yığınının dolu çerçevesi (cam açıkken kalkar) ve açıkken dolu kalanların köşesi.
const YIGIN = { radius: 12, border: { width: 1, color: "border" } };
const CAM_GOVDE_KOSE = 20;

function gez(dugum, is) {
  is(dugum);
  for (const c of dugum.children ?? []) gez(c, is);
}

export function temaDuzeni(duzen, secim) {
  const { zemin, cam, gorsel } = secimCoz(secim);
  const p = palet(secim);
  const yeni = JSON.parse(JSON.stringify(duzen));
  // Yalnız Agent Paddock'un yönettiği renkler değişir; eklenmiş ansi vb. renkler kalır.
  yeni.colors = { ...duzen.colors, ...temaRenkleri(secim) };
  delete yeni.window_blur;
  if (zemin === "manzara") yeni.background = { image: "mods/agent-paddock/manzara.jpg", fit: "cover" };
  else if (zemin === "duz") yeni.background = { gradient: [p.kabuk, p.zemin], angle: 165 };
  else if (zemin === "cam") {
    // window_blur olmadan pencere saydam olmaz, renk siyahın üstüne biner.
    yeni.window_blur = true;
    yeni.background = `${p.sayfa}${alfaKodu(kokAlfa(secim))}`;
  } else yeni.background = { image: gorsel ?? "mods/agent-paddock/manzara.jpg", fit: "cover" };
  gez(yeni, (d) => {
    const alan = DUGUMLER[d.id];
    if (alan) {
      d.background = p[alan];
      if (d.content?.pane) d.content.pane.background = p[alan];
    }
    // İçerik duvar kâğıdının üstünde yüzer; terminal ve ofis dolu zeminde kalır.
    if (d.id === "ekranlar") {
      if (cam) {
        delete d.background;
        delete d.border;
        delete d.radius;
      } else Object.assign(d, { radius: YIGIN.radius, border: { ...YIGIN.border } });
    } else if (d.id === "terminal") {
      if (cam) Object.assign(d, { background: p.sayfa, radius: CAM_GOVDE_KOSE });
      else {
        delete d.background;
        delete d.radius;
      }
    } else if (d.id === "ofis") {
      if (cam) d.radius = CAM_GOVDE_KOSE;
      else delete d.radius;
    }
  });
  return yeni;
}

const sirali = (v) => (Array.isArray(v) ? v.map(sirali) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sirali(v[k])])) : v);

const imza = (duzen, cerceve) => {
  const liste = [duzen.colors, duzen.window_blur === true];
  gez(duzen, (d) => {
    if (d === duzen || DUGUMLER[d.id]) liste.push(d.background, d.content?.pane?.background);
    if (cerceve && (d.id === "ekranlar" || d.id === "ofis")) liste.push(d.radius, d.border);
    if (cerceve && d.id === "terminal") liste.push(d.background, d.radius);
  });
  return JSON.stringify(sirali(liste));
};

/** Düzenin yalnızca temaya bağlı alanları; iki düzen aynı temada mı diye karşılaştırılır. */
export const temaImzasi = (duzen) => imza(duzen, true);

/** Cam öncesi sürümün kaydettiği imza. Çerçeve alanları o sürümün paketindeki gibi değilse
 *  (elle değiştirilmişse) null. */
export function eskiImza(duzen) {
  let eski = true;
  gez(duzen, (d) => {
    const kenar = JSON.stringify(sirali(d.border));
    if (d.id === "ekranlar") eski &&= d.radius === YIGIN.radius && kenar === JSON.stringify(sirali(YIGIN.border));
    if (d.id === "ofis") eski &&= d.radius === undefined && d.border === undefined;
    if (d.id === "terminal") eski &&= d.radius === undefined && d.background === undefined;
  });
  return eski ? imza(duzen, false) : null;
}

/** Kayıt bizim yazdığımız biçimde mi; değilse açılışta düzene dokunulmaz. */
export const secimGecerli = (deger) => TEMALAR.some((t) => t.id === deger?.tema) &&
  ZEMINLER.some(([z]) => z === deger.zemin) && (deger.vurgu == null || renkGecerli(deger.vurgu));

/** Ekranda görünen renkler (theme()) seçilen temadan farklı mı: Herdr'ın kendi teması öne geçmiş. */
export function temaEzilmis(gorunen, secim) {
  const beklenen = temaRenkleri(secim);
  return ["accent", "foreground", "muted", "popover", "surface", "selected"].some((ad) =>
    typeof gorunen?.[ad] === "string" && gorunen[ad].slice(0, 7).toLowerCase() !== beklenen[ad].slice(0, 7).toLowerCase());
}
