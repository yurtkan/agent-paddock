const asamalar = ["plan", "yapiliyor", "denetim", "bekliyor", "bitti"];
const araclar = ["claude", "codex", "agy"];
const duzenlenebilir = ["ad", "yazan", "denetleyen", "bagimli", "olcut"];

const nesne = (deger) => deger !== null && typeof deger === "object" && !Array.isArray(deger);
const doluMetin = (deger) => typeof deger === "string" && deger.trim().length > 0;
const dogal = (deger) => Number.isSafeInteger(deger) && deger >= 0;
const gorevNo = (deger) => dogal(deger) && deger > 0;
const arac = (deger) => deger === null ||
  (nesne(deger) && araclar.includes(deger.arac) && doluMetin(deger.model));

function dogrula(kosul, ileti) {
  if (!kosul) throw new Error(ileti);
}

function soruDogrula(soru) {
  dogrula(nesne(soru) && doluMetin(soru.metin) && Array.isArray(soru.secenekler) &&
    Array.from(soru.secenekler).every(doluMetin) && dogal(soru.zaman) &&
    // Eski kayıtlarda "ajan" ve "aciklama" yoktur.
    (soru.aciklama === undefined || doluMetin(soru.aciklama)) &&
    (soru.onay === undefined || typeof soru.onay === "boolean") &&
    (soru.ajan === undefined || soru.ajan === null || doluMetin(soru.ajan)), "Soru geçersiz");
}

function alanlariDogrula(gorev) {
  dogrula(doluMetin(gorev.ad), "Görev adı boş olamaz");
  dogrula([...gorev.ad].length <= 120, "Görev adı en çok 120 karakter olabilir");
  dogrula(arac(gorev.yazan), "Yazan araç veya model geçersiz");
  dogrula(arac(gorev.denetleyen), "Denetleyen araç veya model geçersiz");
  dogrula(Array.isArray(gorev.bagimli) && Array.from(gorev.bagimli).every(gorevNo) &&
    new Set(gorev.bagimli).size === gorev.bagimli.length, "Görev bağımlılıkları geçersiz");
  dogrula(Array.isArray(gorev.olcut) && Array.from(gorev.olcut).every((olcut) =>
    nesne(olcut) && doluMetin(olcut.ad) && typeof olcut.tamam === "boolean"),
  "Görev ölçütleri geçersiz");
}

function bagimliliklariDogrula(gorevler) {
  const kalan = new Map(gorevler.map((gorev) => [gorev.no, gorev.bagimli.length]));
  const izleyenler = new Map(gorevler.map((gorev) => [gorev.no, []]));
  const hazir = [];
  for (const gorev of gorevler) {
    if (gorev.bagimli.length === 0) hazir.push(gorev.no);
    for (const no of gorev.bagimli) {
      dogrula(no !== gorev.no, "Görev kendisine bağımlı olamaz");
      dogrula(kalan.has(no), `T-${no} bulunamadı`);
      izleyenler.get(no).push(gorev.no);
    }
  }
  for (let i = 0; i < hazir.length; i++) {
    for (const no of izleyenler.get(hazir[i])) {
      const adet = kalan.get(no) - 1;
      kalan.set(no, adet);
      if (adet === 0) hazir.push(no);
    }
  }
  dogrula(hazir.length === gorevler.length, "Görev bağımlılıkları döngü oluşturamaz");
}

export function bosPano() {
  return { surum: 1, sonNo: 0, gorevler: [] };
}

export function coz(metin) {
  let pano;
  try {
    pano = JSON.parse(typeof metin === "string" ? metin.replace(/^\uFEFF/, "") : metin);
  } catch {
    throw new Error("Pano dosyasında geçersiz JSON var");
  }

  dogrula(nesne(pano), "Pano nesnesi geçersiz");
  dogrula(pano.surum === 1, "Pano sürümü desteklenmiyor");
  dogrula(dogal(pano.sonNo) && Array.isArray(pano.gorevler), "Pano alanları geçersiz");
  const numaralar = new Set();
  for (const gorev of pano.gorevler) {
    dogrula(nesne(gorev) && gorevNo(gorev.no) && gorev.no <= pano.sonNo &&
      !numaralar.has(gorev.no), "Görev numarası geçersiz veya yineleniyor");
    numaralar.add(gorev.no);
    alanlariDogrula(gorev);
    dogrula(asamalar.includes(gorev.asama), "Görev aşaması geçersiz");
    dogrula([gorev.yazanAjan, gorev.denetleyenAjan].every((adres) =>
      adres === null || doluMetin(adres)), "Ajan adresi geçersiz");
    dogrula(dogal(gorev.olusma) && dogal(gorev.degisme) &&
      (gorev.bitis === undefined || dogal(gorev.bitis)), "Görev zamanı geçersiz");
    if (gorev.soru === null) {
      dogrula(gorev.oncekiAsama === null ||
        (gorev.asama === "bekliyor" && asamalar.includes(gorev.oncekiAsama)),
      "Sorusu olmayan görevin önceki aşaması geçersiz");
    } else {
      soruDogrula(gorev.soru);
      dogrula(gorev.asama !== "bitti" && asamalar.includes(gorev.oncekiAsama),
        "Sorulu görevin aşaması geçersiz");
    }
  }
  bagimliliklariDogrula(pano.gorevler);
  return pano;
}

export function yaz(pano) {
  return JSON.stringify(pano, null, 2) + "\n";
}

function bul(pano, no) {
  const gorev = pano.gorevler.find((gorev) => gorev.no === no);
  dogrula(gorev, `T-${no} bulunamadı`);
  return gorev;
}

function guncelle(pano, gorev, simdi) {
  dogrula(dogal(simdi), "Görev zamanı geçersiz");
  return {
    ...pano,
    gorevler: pano.gorevler.map((eski) => {
      if (eski.no !== gorev.no) return eski;
      const yeni = { ...gorev, degisme: simdi };
      if (yeni.asama === "bitti") {
        yeni.bitis = eski.asama === "bitti" ? eski.bitis ?? eski.degisme : simdi;
      } else {
        delete yeni.bitis;
      }
      return yeni;
    }),
  };
}

function asamayaIzinVer(pano, gorev, asama) {
  dogrula(asamalar.includes(asama), "Görev aşaması geçersiz");
  if (gorev.asama === "bitti" && asama !== "bitti") {
    const bagli = pano.gorevler.find((diger) =>
      diger.asama !== "plan" && diger.bagimli.includes(gorev.no));
    if (bagli) throw new Error(`Önce T-${bagli.no} Plan'a alınmalı`);
  }
  if (asama === "plan") return;
  for (const no of gorev.bagimli) {
    dogrula(bul(pano, no).asama === "bitti", `Önce T-${no} bitmeli`);
  }
}

export function ekle(pano, { ad, yazan = null, denetleyen = null, bagimli = [], olcut = [] }, simdi) {
  const no = pano.sonNo + 1;
  dogrula(gorevNo(no), "Yeni görev numarası oluşturulamadı");
  dogrula(dogal(simdi), "Görev zamanı geçersiz");
  const gorev = {
    no, ad, asama: "plan", yazan, denetleyen, yazanAjan: null, denetleyenAjan: null,
    bagimli, olcut, soru: null, oncekiAsama: null, olusma: simdi, degisme: simdi,
  };
  alanlariDogrula(gorev);
  const gorevler = [...pano.gorevler, gorev];
  bagimliliklariDogrula(gorevler);
  return { ...pano, sonNo: no, gorevler };
}

export function tasi(pano, no, asama, simdi) {
  const gorev = bul(pano, no);
  asamayaIzinVer(pano, gorev, asama);
  const sonraki = { ...gorev, asama };
  if (asama !== "bekliyor") {
    sonraki.soru = null;
    sonraki.oncekiAsama = null;
  } else if (gorev.asama !== "bekliyor") {
    sonraki.oncekiAsama = gorev.asama;
  }
  return guncelle(pano, sonraki, simdi);
}

export function duzenle(pano, no, alanlar, simdi) {
  const gorev = { ...bul(pano, no) };
  dogrula(nesne(alanlar), "Düzenlenecek görev alanları geçersiz");
  for (const [alan, deger] of Object.entries(alanlar)) {
    dogrula(duzenlenebilir.includes(alan), "Bu görev alanı düzenlenemez");
    gorev[alan] = deger;
  }
  alanlariDogrula(gorev);
  const sonuc = guncelle(pano, gorev, simdi);
  if (Object.hasOwn(alanlar, "bagimli")) {
    bagimliliklariDogrula(sonuc.gorevler);
    asamayaIzinVer(sonuc, gorev, gorev.asama);
  }
  return sonuc;
}

export function sil(pano, no) {
  bul(pano, no);
  const bagli = pano.gorevler.find((gorev) => gorev.bagimli.includes(no));
  dogrula(!bagli, bagli && `T-${bagli.no} görevi T-${no} görevine bağımlı`);
  return { ...pano, gorevler: pano.gorevler.filter((gorev) => gorev.no !== no) };
}

export function bagla(pano, no, rol, adres, simdi) {
  dogrula(rol === "yazan" || rol === "denetleyen", "Ajan rolü geçersiz");
  dogrula(doluMetin(adres), "Ajan adresi geçersiz");
  const gorev = { ...bul(pano, no) };
  if (gorev[`${rol}Ajan`] !== adres) delete gorev[`${rol}Oturum`];
  gorev[`${rol}Ajan`] = adres;
  return guncelle(pano, gorev, simdi);
}

export function olcutIsaretle(pano, no, sira, ad, tamam, simdi) {
  const gorev = bul(pano, no);
  dogrula(gorev.olcut[sira]?.ad === ad, "Ölçütler değişti. Yeniden dene.");
  return duzenle(pano, no, { olcut: gorev.olcut.map((o, i) => (i === sira ? { ...o, tamam } : o)) }, simdi);
}

/** Yazanı değiştirir: yazan null ise araç aynı kalır, adres null ise ajan bağı kaldırılır. */
export function devret(pano, no, yazan, adres, simdi) {
  const sonraki = yazan ? duzenle(pano, no, { yazan }, simdi) : pano;
  return adres === null ? ayir(sonraki, no, "yazan", simdi) : bagla(sonraki, no, "yazan", adres, simdi);
}

/** Yanıtlanan soru hâlâ duruyorsa kaldırır; bu arada yeni soru geldiyse o silinmez. */
export function yanitlaSoru(pano, no, zaman, metin, simdi) {
  const { soru } = bul(pano, no);
  return soru?.zaman === zaman && soru.metin === metin ? yanitla(pano, no, simdi) : pano;
}

export function ayir(pano, no, rol, simdi) {
  dogrula(rol === "yazan" || rol === "denetleyen", "Ajan rolü geçersiz");
  const gorev = { ...bul(pano, no), [`${rol}Ajan`]: null };
  delete gorev[`${rol}Oturum`];
  return guncelle(pano, gorev, simdi);
}

export function sor(pano, no, metin, secenekler, simdi, ajan, aciklama, onay) {
  const gorev = bul(pano, no);
  const soru = { metin, secenekler, zaman: simdi, ...(ajan !== undefined && { ajan }), ...(aciklama !== undefined && { aciklama }),
    onay: Boolean(onay) };
  soruDogrula(soru);
  asamayaIzinVer(pano, gorev, "bekliyor");
  return guncelle(pano, {
    ...gorev, asama: "bekliyor", soru, oncekiAsama: gorev.oncekiAsama ?? gorev.asama,
  }, simdi);
}

export function yanitla(pano, no, simdi) {
  const gorev = bul(pano, no);
  dogrula(gorev.soru !== null, "Görevin bekleyen sorusu yok");
  asamayaIzinVer(pano, gorev, gorev.oncekiAsama);
  return guncelle(pano, { ...gorev, asama: gorev.oncekiAsama, soru: null, oncekiAsama: null }, simdi);
}

export function gecmis() {
  return [];
}

export function it(adimlar, pano) {
  return [...adimlar.slice(-9), pano];
}

export function geriAl(adimlar) {
  return { gecmis: adimlar.slice(0, -1), pano: adimlar.at(-1) ?? null };
}
