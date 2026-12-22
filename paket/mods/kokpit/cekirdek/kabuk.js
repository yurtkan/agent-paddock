// Ajan görev metnindeki komut yolları için kabuk kaçışı. Saf.

/** macOS/Linux: tek tırnak. Windows (cmd ve PowerShell ortak): çift tırnak; bozulacak yol reddedilir. */
export function kabukYolu(yol, platform) {
  if (platform !== "windows") return `'${yol.replace(/'/g, "'\\''")}'`;
  if (/["%$`]/.test(yol)) {
    throw new Error(`Bu yol komutta güvenle yazılamıyor: ${yol}. Klasör adından " % $ \` karakterlerini kaldır.`);
  }
  // Sondaki "\\" kapanış tırnağını kaçırmasın (C:\\): ikilenir.
  return `"${yol.replace(/\\+$/, "$&$&")}"`;
}
