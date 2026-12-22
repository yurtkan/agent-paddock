// Açılır listenin vurgusu değerle izlenir: liste arada değişse de başka satır seçilmez. Saf.

export const listede = (secenekler, deger) => secenekler.some(([d]) => d === deger);

/** Ok, Home ve End sonrası vurgulanacak değer; liste boşsa ya da tuş gezinme tuşu değilse undefined. */
export function vurguTasi(secenekler, vurgu, tus) {
  const n = secenekler.length;
  const i = secenekler.findIndex(([d]) => d === vurgu);
  const yeni = {
    down: (i + 1) % n, up: i < 0 ? n - 1 : (i + n - 1) % n, home: 0, end: n - 1,
  }[tus];
  return secenekler[yeni]?.[0];
}
