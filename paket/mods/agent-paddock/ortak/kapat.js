// Sekme ve bölme kapatmanın tek kuralı.
import { m } from "../cekirdek/dil.js";
import { spaces, panes, terminals, run, openOverlay, shared } from "herdr";
import { secimCoz } from "../cekirdek/temalar.js";
import { govdeSec, yardimcilar } from "./proje.js";

/** Onaysız kapatır. Sekmenin son bölmesi sekmeyle birlikte kapanır (Herdr sormasın). */
export function hemenKapat({ sekme, pane }) {
  const bolmeler = panes().filter((p) => p.tab === sekme);
  // Onay beklerken bölme kapanmış ya da taşınmış olabilir.
  if (pane && !bolmeler.some((p) => p.pane === pane)) return;
  if (pane && bolmeler.length > 1) return run("pane.close", { pane });
  // Etkin space'in son sekmesi kapanınca Herdr başka space'e geçer: önce boş hal.
  const space = spaces().find((s) => s.tabs.some((t) => t.id === sekme));
  if (space?.active && space.tabs.length === 1) govdeSec("terminal-bos");
  run("tab.close", { id: sekme, confirmed: true });
}

const mesgul = (t) => t.status === "working" || t.status === "blocked";

/** Kapanacak ajan ya da alt ajan çalışıyor veya bekliyorsa önce sorar. hedef: { sekme } | { sekme, pane } */
export function kapatIste(hedef) {
  const kapanan = panes()
    .filter((p) => p.terminal && (hedef.pane ? p.pane === hedef.pane : p.tab === hedef.sekme))
    .map((p) => p.terminal);
  const ajan = terminals().find((t) => kapanan.includes(t.address) && mesgul(t));
  const alt = yardimcilar(kapanan);
  if (!ajan && !alt.some(mesgul)) return hemenKapat(hedef);
  const ek = { n: alt.length };
  const metin = ajan
    ? [m("{ajan} çalışıyor. Kapatırsan işi yarıda kalır.", { ajan: ajan.program?.key ?? m("Ajan") }),
      alt.length ? m("{n} yardımcı ajan da kapanır.", ek) : ""].filter(Boolean).join(" ")
    : m("{n} yardımcı ajan da kapanır. Kapatırsan işleri yarıda kalır.", ek);
  openOverlay({ mod: "agent-paddock", kind: "dialog", modal: true, width: 400, height: 180,
    ...(secimCoz(shared("agent-paddock.tema")).cam && { frame: "none" }), props: { parca: "onay", ...hedef, metin } });
}
