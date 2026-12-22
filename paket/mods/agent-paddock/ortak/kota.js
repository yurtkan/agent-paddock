import { m } from "../cekirdek/dil.js";
import { exec, appHome, checking, window } from "herdr";

let nodeAramasi;

async function nodeBul() {
  const hataMesaji = m("Node.js bulunamadı. Node.js'i kurun veya PATH'e ekleyin.");
  const platform = window()?.platform;
  try {
    const args = platform === "windows" ? ["--version"] : ["-p", "process.execPath"];
    const sonuc = await exec("node", args, { timeout: 5000 });
    if (sonuc.code === 0 && platform === "windows") return "node";
    if (sonuc.code === 0 && sonuc.stdout.startsWith("/")) return sonuc.stdout.trimEnd();
  } catch {
    // Uygulama, giriş kabuğunun PATH ayarlarını almamış olabilir.
  }

  if (platform !== "windows") {
    // Etkileşimli giriş kabuğu, nvm gibi kabuk başlangıcında kurulan yolları da yükler.
    // Kabuk eklentileri (ör. iTerm) aynı satıra görünmez karakter yazabilir; işaret satır başında aranmaz.
    const kod = 'node -p \'"__paddock_node__" + process.execPath\'';
    const kabukBul = platform === "macos"
      ? 'dscl . -read "/Users/$(id -un)" UserShell | cut -d " " -f 2-'
      : 'getent passwd "$(id -u)" | cut -d : -f 7';
    const kabuk = 'giris=$SHELL\n[ -n "$giris" ] || giris=$(' + kabukBul + ')\nexec "${giris:-/bin/sh}" -lic "$1"';
    try {
      const sonuc = await exec("/bin/sh", ["-c", kabuk, "agent-paddock", kod], {
        timeout: 15_000,
      });
      const yol = [...sonuc.stdout.matchAll(/__paddock_node__(\/[^\r\n]*)/g)].at(-1)?.[1];
      if (sonuc.code === 0 && yol) return yol;
    } catch {
      // Kabuk veya Node çalıştırılamadı.
    }
  }
  throw new Error(hataMesaji);
}

export async function nodeCalistir(betikAdi, argumanlar = [], { cwd } = {}) {
  if (checking()) return { code: 0, stdout: "", stderr: "" };
  nodeAramasi ??= nodeBul().catch((hata) => {
    nodeAramasi = undefined;
    throw hata;
  });
  const node = await nodeAramasi;
  const betik = appHome() + "/mods/agent-paddock/araclar/" + betikAdi;
  const timeout = betikAdi === "kota.mjs" ? 20_000 : 30_000;
  return exec(node, [betik, ...argumanlar], { cwd, timeout });
}

export async function kotaOku() {
  if (checking()) return { okundu: null, araclar: [] };
  const sonuc = await nodeCalistir("kota.mjs");
  if (sonuc.code !== 0) throw new Error(m("Kota komutu çalışmadı. Agent Paddock kurulumunu kontrol edin."));
  try {
    return JSON.parse(sonuc.stdout);
  } catch {
    throw new Error(m("Kota komutu geçersiz veri döndürdü. Agent Paddock kurulumunu kontrol edin."));
  }
}
