import { mDil } from "./dil.js";
const OTURUM = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function oturumSecenArgv(argv, arac) {
  const secenekler = {
    claude: /^(?:--session-id|--resume|--continue|-r|-c)(?:=|$)/,
    codex: /^(?:resume|--last)(?:=|$)/,
    agy: /^(?:--resume|--continue|--conversation|-r|-c)(?:=|$)/,
  };
  return argv.slice(1).some((arg) => secenekler[arac]?.test(arg));
}

export function surdurmeArgv(argv, arac, kimlik) {
  if (typeof kimlik !== "string" || !OTURUM.test(kimlik)) return null;
  if (arac === "claude") return [...argv, "--resume", kimlik];
  if (arac === "codex") return [argv[0], "resume", ...argv.slice(1), kimlik];
  if (arac === "agy") return [...argv, "--conversation", kimlik];
  return null;
}

export function devamRolleri(gorev, canli) {
  if (gorev.asama === "bitti") return [];
  return ["yazan", "denetleyen"].filter((rol) =>
    gorev[rol] && gorev[`${rol}Ajan`] && !canli(gorev[`${rol}Ajan`]));
}

// dil: proje ayarındaki ajan dili; arayüz dili bu metni etkilemez.
export function panoDurumu(gorev, pano, dil) {
  const satirlar = [
    mDil(dil, "Aşama: {asama}", { asama: gorev.asama }),
    gorev.oncekiAsama && mDil(dil, "Sorudan önceki aşama: {asama}", { asama: gorev.oncekiAsama }),
    ...gorev.olcut.map((o) => `- [${o.tamam ? "x" : " "}] ${o.ad}`),
    ...gorev.bagimli.map((no) => {
      const g = pano.gorevler.find((x) => x.no === no);
      return mDil(dil, "Bağımlılık T-{no}: {ad} ({asama})", { no, ad: g.ad, asama: g.asama });
    }),
    gorev.soru && mDil(dil, "Bekleyen soru: {soru}", { soru: gorev.soru.metin }),
    gorev.soru?.secenekler.length && mDil(dil, "Seçenekler: {secenekler}", { secenekler: gorev.soru.secenekler.join(", ") }),
  ];
  return `${mDil(dil, "Panodaki son durum:")}\n${satirlar.filter(Boolean).join("\n")}`;
}

export function oturumKaydi(gorev, rol) {
  const kayit = gorev[`${rol}Oturum`];
  return kayit?.adres === gorev[`${rol}Ajan`] && kayit?.arac === gorev[rol]?.arac &&
    typeof kayit?.kimlik === "string" && OTURUM.test(kayit.kimlik) ? kayit.kimlik : null;
}

export const oturumGecerli = (kimlik) => typeof kimlik === "string" && OTURUM.test(kimlik);
