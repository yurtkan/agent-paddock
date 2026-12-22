// Ajan görev metnindeki komut yolları için kabuk kaçışı. Saf.
import { m } from "./dil.js";

/** macOS/Linux: tek tırnak. Windows (cmd ve PowerShell ortak): çift tırnak; bozulacak yol reddedilir. */
export function kabukYolu(yol, platform) {
  if (platform !== "windows") return `'${yol.replace(/'/g, "'\\''")}'`;
  if (/["%$`]/.test(yol)) {
    throw new Error(m("Bu yol komutta güvenle yazılamıyor: {yol}. Klasör adından \" % $ ` karakterlerini kaldır.", { yol }));
  }
  // Sondaki "\\" kapanış tırnağını kaçırmasın (C:\\): ikilenir.
  return `"${yol.replace(/\\+$/, "$&$&")}"`;
}
