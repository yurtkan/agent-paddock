import { m } from "../cekirdek/dil.js";
import { checking, closeOverlay, exec, openOverlay, panes, run, setShared } from "herdr";
import { ekranaGit, projeBul, projeSec } from "./proje.js";
import { yerelTumAjanlar } from "./yanit.js";

import { gitKomutu } from "../cekirdek/ozet.js";
import { mutlakMi } from "../cekirdek/yol.js";

export async function gitKoku(cwd, platform) {
  if (checking()) return null;
  const args = ["-C", cwd, "rev-parse", "--show-toplevel"];
  const secenek = { timeout: 3000 };
  try {
    let sonuc = await exec(...gitKomutu(platform, args), secenek);
    // Finder'dan açıldığında PATH, sistem Git'ini içermeyebilir.
    if (platform === "macos" && sonuc.code === 127) sonuc = await exec("/usr/bin/git", args, secenek);
    const kok = sonuc.stdout.replace(/\r?\n$/, "");
    return sonuc.code === 0 && mutlakMi(kok, platform) ? kok : null;
  } catch {
    return null;
  }
}

const ARA_PENCERESI = "agent-paddock.araPenceresi";

// Herdr, tek bir overlay kimliğini sorgulayan bir çağrı sunmuyor. Açılan Ara görünümü
// kaydı tazeler; eski biçimdeki veya artık tazelenmeyen kayıt pencere sayılmaz.
const ARA_CANLI_MS = 1500;

function araKaydi() {
  const metin = sessionStorage.getItem(ARA_PENCERESI);
  if (metin === null) return null;
  try {
    return JSON.parse(metin);
  } catch {
    return null;
  }
}

export function araAcik(simdi = Date.now()) {
  const kayit = araKaydi();
  if (typeof kayit?.id === "string" && kayit.id && kayit.son > simdi) return kayit.id;
  if (sessionStorage.getItem(ARA_PENCERESI) !== null) sessionStorage.removeItem(ARA_PENCERESI);
  return null;
}

export function araCanli(id, simdi = Date.now()) {
  if (id && araKaydi()?.id === id) araKaydet(id, simdi);
}

function araKaydet(id, simdi = Date.now()) {
  sessionStorage.setItem(ARA_PENCERESI, JSON.stringify({ id, son: simdi + ARA_CANLI_MS }));
}

export function araKapandi(id) {
  if (araKaydi()?.id === id) sessionStorage.removeItem(ARA_PENCERESI);
}

export function araKapat(id) {
  try {
    closeOverlay(id);
  } finally {
    araKapandi(id);
  }
}

export function araAc() {
  const acik = araAcik();
  if (acik) return araKapat(acik);
  const id = openOverlay({ mod: "agent-paddock", kind: "dialog", width: 600, height: 0.76, frame: "none", props: { parca: "ara" } });
  araKaydet(id);
}

export function goreveGit(yol, no) {
  if (!projeBul(yol)) throw new Error(m("Proje artık açık değil."));
  projeSec(yol);
  ekranaGit("gorevler");
  setShared("agent-paddock.goreveGit", { yol, no });
}

export function ajanaGit(yol, adres) {
  const p = projeBul(yol);
  const ajan = yerelTumAjanlar().find((a) => a.address === adres && (!yol || p?.spaceler.includes(a.space)));
  if (!ajan) throw new Error(m("Ajan artık açık değil."));
  projeSec(yol);
  ekranaGit("terminal");
  run("agent.focus", { terminal: ajan.ac });
  if (panes().some((p) => p.terminal === ajan.ac)) run("pane.focus", { terminal: ajan.ac });
}
