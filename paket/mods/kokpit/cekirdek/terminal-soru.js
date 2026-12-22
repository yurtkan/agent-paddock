/** Etkin sekmenin bölmesini ve yalnızca o terminale bağlı pano sorusunu seçer. */
export function terminalSorusu({ bolmeler, sekme, odak, sonBolme, gorevler }) {
  const liste = bolmeler.filter((p) => p.tab === sekme);
  const bolme = liste.find((p) => p.pane === odak?.pane)
    ?? liste.find((p) => p.focused)
    ?? liste.find((p) => p.zoomed)
    ?? (liste.length === 1 ? liste[0] : liste.find((p) => p.pane === sonBolme));
  const adres = bolme && odak?.pane === bolme.pane ? odak.shown ?? bolme.terminal : bolme?.terminal;
  const kayit = adres ? gorevler.find(({ gorev }) => gorev.soru &&
    (gorev.soru.ajan ?? gorev.yazanAjan) === adres) ?? null : null;
  return { bolme: bolme?.pane, kayit };
}
