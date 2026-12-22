const sureler = { "5saat": 300, hafta: 10080 };

function pencereYap(id, yuzde, yenilenme, simdi) {
  if (!Number.isFinite(yuzde)) return null;
  yenilenme = Number.isFinite(yenilenme) ? yenilenme : null;
  const gecti = yenilenme !== null && yenilenme <= simdi;
  return {
    id,
    yuzde: gecti ? 0 : Math.max(0, Math.min(100, yuzde)),
    pencereDk: sureler[id],
    yenilenme: gecti ? null : yenilenme,
  };
}

function saniyedenMs(saniye) {
  return Number.isFinite(saniye) ? saniye * 1000 : null;
}

export function kotaSonucu(id, durum, mesaj = null, veriZamani = null, pencereler = []) {
  const ad = { codex: "Codex", agy: "Antigravity", claude: "Claude" }[id];
  return { id, ad, durum, mesaj, veriZamani, pencereler };
}

function sonucCoz(id, veriZamani, pencereler) {
  const bulunan = Object.keys(sureler).map((anahtar) => pencereler[anahtar]).filter(Boolean);
  return bulunan.length
    ? kotaSonucu(id, "tamam", null, Number.isFinite(veriZamani) ? veriZamani : null, bulunan)
    : kotaSonucu(id, "veri-yok");
}

export function codexCoz(rateLimits, veriZamani, simdi) {
  if (Object.hasOwn(rateLimits ?? {}, "limit_id") && rateLimits.limit_id !== "codex") {
    return kotaSonucu("codex", "veri-yok");
  }
  const pencereler = {};
  for (const veri of [rateLimits?.primary, rateLimits?.secondary]) {
    const id = Object.keys(sureler).find((anahtar) => sureler[anahtar] === veri?.window_minutes);
    if (!id) continue;
    const pencere = pencereYap(id, veri.used_percent, saniyedenMs(veri.resets_at), simdi);
    if (pencere) pencereler[id] = pencere;
  }
  return sonucCoz("codex", veriZamani, pencereler);
}

export function agyCoz(json, simdi) {
  const pencereler = {};
  const gruplar = json?.command?.data?.groups;
  for (const grup of Array.isArray(gruplar) ? gruplar : []) {
    const kovalar = grup?.buckets;
    for (const kova of Array.isArray(kovalar) ? kovalar : []) {
      const id = kova?.window === "weekly" ? "hafta" : kova?.window === "five_hour" ? "5saat" : null;
      if (!id || !Number.isFinite(kova.remaining_fraction)) continue;
      const yuzde = (1 - Math.max(0, Math.min(1, kova.remaining_fraction))) * 100;
      const yenilenme = typeof kova.reset_time === "string" ? Date.parse(kova.reset_time) : null;
      const pencere = pencereYap(id, yuzde, yenilenme, simdi);
      if (!pencereler[id] || pencere.yuzde > pencereler[id].yuzde) pencereler[id] = pencere;
    }
  }
  return sonucCoz("agy", simdi, pencereler);
}

export function claudeCoz(json, simdi) {
  const pencereler = {};
  for (const [id, alan] of [["5saat", "five_hour"], ["hafta", "seven_day"]]) {
    const veri = json?.rate_limits?.[alan];
    pencereler[id] = pencereYap(id, veri?.used_percentage, saniyedenMs(veri?.resets_at), simdi);
  }
  return sonucCoz("claude", json?.veriZamani, pencereler);
}

export function gecenKotaYuzdesi(pencere, zaman) {
  const yenilenme = pencere?.yenilenme;
  const sure = pencere?.pencereDk * 60_000;
  if (!Number.isFinite(yenilenme) || !Number.isFinite(zaman) || !(sure > 0)) return null;
  return Math.min(100, Math.max(0, (zaman - (yenilenme - sure)) / sure * 100));
}

export function tahmin(pencere, simdi) {
  const sonuc = { gecenYuzde: null, tahminYuzde: null, bitisZamani: null, asiyor: false };
  if (pencere?.yenilenme <= simdi) return sonuc;
  sonuc.gecenYuzde = gecenKotaYuzdesi(pencere, simdi);
  if (sonuc.gecenYuzde < 5 || !Number.isFinite(pencere.yuzde)) return sonuc;

  sonuc.tahminYuzde = pencere.yuzde / sonuc.gecenYuzde * 100;
  sonuc.asiyor = sonuc.tahminYuzde > 100;
  if (sonuc.asiyor) {
    const baslangic = pencere.yenilenme - pencere.pencereDk * 60_000;
    sonuc.bitisZamani = Math.round(baslangic + (simdi - baslangic) * (100 / pencere.yuzde));
  }
  return sonuc;
}

export function kotaGecmisiEkle(gecmis, sonuc) {
  if (gecmis.length && sonuc.okundu - gecmis.at(-1).okundu < 30 * 60_000) return gecmis;
  const yeni = [];
  for (const arac of sonuc.araclar) {
    if (arac.durum !== "tamam") continue;
    const hafta = arac.pencereler.find((p) => p.id === "hafta");
    if (!hafta || !Number.isFinite(hafta.yenilenme)) continue;
    const veriZamani = arac.veriZamani ?? null;
    if ([...gecmis, ...yeni].some((p) => p.id === arac.id && p.yenilenme === hafta.yenilenme &&
        (Object.hasOwn(p, "veriZamani") ? p.veriZamani : p.zaman) === veriZamani)) continue;
    yeni.push({
      id: arac.id, okundu: sonuc.okundu, veriZamani, zaman: veriZamani ?? sonuc.okundu,
      yenilenme: hafta.yenilenme, yuzde: hafta.yuzde,
    });
  }
  if (!yeni.length) return gecmis;
  const sayilar = new Map();
  return [...gecmis, ...yeni].reverse().filter((p) => {
    const sayi = (sayilar.get(p.id) ?? 0) + 1;
    sayilar.set(p.id, sayi);
    return sayi <= 400;
  }).reverse();
}

export function haftalikNoktalar(gecmis, aracId, hafta, guncelZaman) {
  const baslangic = hafta.yenilenme - hafta.pencereDk * 60_000;
  const noktalar = new Map();
  for (const nokta of gecmis) {
    if (nokta.id === aracId && Math.abs(nokta.yenilenme - hafta.yenilenme) <= 5 * 60_000 &&
        nokta.zaman >= baslangic && nokta.zaman < guncelZaman) {
      noktalar.set(nokta.zaman, nokta.yuzde);
    }
  }
  if (guncelZaman >= baslangic && guncelZaman < hafta.yenilenme) noktalar.set(guncelZaman, hafta.yuzde);
  return [...noktalar].sort(([a], [b]) => a - b);
}
