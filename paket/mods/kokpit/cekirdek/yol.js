// Yol karşılaştırma ve mutlak yol denetimi. Saf: içe aktarma yok, platform parametredir.

/** Aynı klasörü gösteren iki yol aynı anahtarı verir. Yalnızca karşılaştırma içindir;
 *  komutlara özgün yol gönderilir. */
export function yolAnahtari(yol, platform) {
  if (platform !== "windows") return yol.replace(/\/+/g, "/").replace(/(?<=.)\/$/, "");
  const duz = yol.replace(/\//g, "\\");
  const unc = duz.startsWith("\\\\");
  let y = duz.replace(/\\+/g, "\\");
  if (unc) y = `\\${y}`;
  // "C:\" kökündeki ayraç kalır.
  if (!/^([A-Za-z]:)?\\$/.test(y)) y = y.replace(/\\$/, "");
  return y.toLowerCase();
}

/** macOS/Linux: "/" ile başlar. Windows: sürücü (C:\) veya UNC (\\sunucu\paylaşım). */
export function mutlakMi(yol, platform) {
  if (platform !== "windows") return yol.startsWith("/");
  return /^[A-Za-z]:[\\/]/.test(yol) || /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/.test(yol);
}
