import { closeOverlay, openOverlay, panes, run, setShared } from "herdr";
import { ekranaGit, projeBul, projeSec } from "./proje.js";
import { yerelTumAjanlar } from "./yanit.js";

const ARA_PENCERESI = "kokpit.araPenceresi";

export const araAcik = () => sessionStorage.getItem(ARA_PENCERESI);

export function araKapandi(id) {
  if (araAcik() === id) sessionStorage.removeItem(ARA_PENCERESI);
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
  const id = openOverlay({ mod: "kokpit", kind: "dialog", width: 560, height: 428, props: { parca: "ara" } });
  sessionStorage.setItem(ARA_PENCERESI, id);
}

export function goreveGit(yol, no) {
  if (!projeBul(yol)) throw new Error("Proje artık açık değil.");
  projeSec(yol);
  ekranaGit("gorevler");
  setShared("kokpit.goreveGit", { yol, no });
}

export function ajanaGit(yol, adres) {
  const p = projeBul(yol);
  const ajan = yerelTumAjanlar().find((a) => a.address === adres && (!yol || p?.spaceler.includes(a.space)));
  if (!ajan) throw new Error("Ajan artık açık değil.");
  projeSec(yol);
  ekranaGit("terminal");
  run("agent.focus", { terminal: ajan.ac });
  if (panes().some((p) => p.terminal === ajan.ac)) run("pane.focus", { terminal: ajan.ac });
}
