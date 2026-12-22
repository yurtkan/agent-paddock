import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as bekle } from "node:timers/promises";

const pencereler = [["five_hour", "5 h"], ["seven_day", "Week"]];

function yuzdeYaz(deger) {
  return Number.isFinite(deger) ? Math.round(Math.max(0, Math.min(100, deger))) + "%" : "—";
}

async function kilitAl(yol) {
  for (let deneme = 0; deneme < 25; deneme++) {
    try {
      return await open(yol, "wx", 0o600);
    } catch (hata) {
      if (hata.code !== "EEXIST") throw hata;
    }
    try {
      const kilit = await stat(yol);
      if (Date.now() - kilit.mtimeMs > 30_000) await rm(yol, { force: true });
    } catch (hata) {
      if (hata.code !== "ENOENT") throw hata;
    }
    await bekle(20);
  }
  return null;
}

async function eskiKotaOku(dosya) {
  try {
    return JSON.parse(await readFile(dosya, "utf8"))?.rate_limits;
  } catch (hata) {
    if (hata instanceof SyntaxError || hata.code === "ENOENT") return null;
    throw hata;
  }
}

async function kotaYaz(rateLimits) {
  const klasor = join(homedir(), ".agent-paddock");
  const dosya = join(klasor, "claude-kota.json");
  const gecici = join(klasor, ".claude-kota-" + randomUUID() + ".tmp");
  const kilitYolu = dosya + ".lock";
  await mkdir(klasor, { recursive: true, mode: 0o700 });
  const kilit = await kilitAl(kilitYolu);
  if (!kilit) return;
  try {
    const eski = await eskiKotaOku(dosya) ?? await eskiKotaOku(join(homedir(), ".kokpit", "claude-kota.json"));
    const birlesik = {};
    let yeniVeriVar = false;
    for (const [alan] of pencereler) {
      const onceki = eski?.[alan];
      const yeni = rateLimits[alan];
      if (Number.isFinite(onceki?.used_percentage) && Number.isFinite(onceki?.resets_at)) {
        birlesik[alan] = { used_percentage: onceki.used_percentage, resets_at: onceki.resets_at };
      }
      if (!yeni || (birlesik[alan] && (
        yeni.resets_at < onceki.resets_at ||
        (yeni.resets_at === onceki.resets_at && yeni.used_percentage < onceki.used_percentage)
      ))) continue;
      birlesik[alan] = yeni;
      yeniVeriVar = true;
    }
    if (!yeniVeriVar) return;
    await writeFile(gecici, JSON.stringify({ veriZamani: Date.now(), rate_limits: birlesik }) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    await rename(gecici, dosya);
  } finally {
    await kilit.close();
    try {
      await rm(kilitYolu, { force: true });
    } finally {
      await rm(gecici, { force: true });
    }
  }
}

let satir = "Claude · Context —";
try {
  const parcalar = [];
  for await (const parca of process.stdin) parcalar.push(parca);
  const veri = JSON.parse(Buffer.concat(parcalar).toString("utf8"));
  const ad = veri?.model?.display_name;
  const model = typeof ad === "string" ? ad.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").trim().slice(0, 60) : "";
  satir = (model || "Claude") + " · Context " + yuzdeYaz(veri?.context_window?.used_percentage);

  const rateLimits = {};
  for (const [alan, etiket] of pencereler) {
    const kota = veri?.rate_limits?.[alan];
    if (!Number.isFinite(kota?.used_percentage)) continue;
    satir += " · " + etiket + " " + yuzdeYaz(kota.used_percentage);
    if (Number.isFinite(kota.resets_at)) {
      rateLimits[alan] = { used_percentage: kota.used_percentage, resets_at: kota.resets_at };
    }
  }
  if (Object.keys(rateLimits).length) await kotaYaz(rateLimits);
} catch {
  // Okuma ya da önbellek hatası durum satırını engellemez.
}
process.stdout.write(satir + "\n");
