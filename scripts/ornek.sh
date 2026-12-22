#!/bin/sh
# Prototipteki örnek veriyi deneme penceresine kurar: 3 proje, 12 görev, 7 sahte ajan.
# Önce `scripts/deneme.sh ac` çalışmış olmalı. Günlük Herdr'a dokunmaz.
# Kullanım: scripts/ornek.sh KLASOR        (KLASOR yok ya da boş olmalı)
#           scripts/ornek.sh kapat KLASOR  (yalnızca bu kurulumun açtıklarını kapatır)
set -eu
KOK="$(cd "$(dirname "$0")/.." && pwd)"
export KOK HERDR_APP_HOME="$KOK/.deneme" HC_SESSION=agent-paddock-deneme HERDR_TELEMETRY=0 HERDR_APP_NO_UPDATE=1
unset HC_TERMINAL_ID

# Klasörü bu kurulumdaki projelerden biri olan space kimlikleri.
spaceler() {
  herdr-app ls | node -e 'const k=process.argv[1];const v=JSON.parse(require("fs").readFileSync(0,"utf8"));
    for (const s of v.spaces) if ((s.folder??"").startsWith(k+"/")) console.log(s.id)' "$1"
}

if [ "${1:-}" = kapat ]; then
  K="$(cd "${2:?klasör gerekli}" && pwd -P)"
  [ -f "$K/.ornek" ] || { echo "$K bu betikle kurulmamış." >&2; exit 1; }
  # Yalnızca kayıtlı olanlar kapatılır. Adres ve kimlik yeniden kullanılabildiği için
  # klasörün hâlâ bu kurulumda olduğu da doğrulanır.
  bilinmeyen=0
  while read -r tur kimlik; do
    case "$tur" in
      ajan)
        cwd="$(hc get "$kimlik" --json 2>/dev/null | node -e 'try{console.log(JSON.parse(require("fs").readFileSync(0,"utf8")).cwd??"")}catch{}' || true)"
        case "$cwd" in "$K"/*) hc kill "$kimlik" >/dev/null 2>&1 || true ;; esac ;;
      space) ;;
      *) bilinmeyen=1 ;;
    esac
  done <"$K/.ornek"
  acik=" $(spaceler "$K" | tr '\n' ' ') "
  while read -r tur kimlik; do
    [ "$tur" = space ] || continue
    case "$acik" in
      *" $kimlik "*) herdr-app do space.close "{\"id\":\"$kimlik\",\"confirmed\":true}" >/dev/null </dev/null ;;
    esac
  done <"$K/.ornek"
  [ "$bilinmeyen" = 0 ] || echo "Eski biçimli kayıtlar kapatılmadı; bu kurulumu elle kapat." >&2
  echo "Kapatıldı. Dosyalar duruyor: $K"
  exit 0
fi

mkdir -p "${1:?Kullanım: scripts/ornek.sh KLASOR | kapat KLASOR}"
K="$(cd "$1" && pwd -P)"
[ -z "$(ls -A "$K")" ] || { echo "$K boş değil. Yeni bir klasör ver." >&2; exit 1; }
herdr-app status >/dev/null || { echo "Deneme penceresi kapalı: scripts/deneme.sh ac" >&2; exit 1; }
: >"$K/.ornek"
mkdir "$K/.araclar"

depo() { # ad dal ileti dakika kirli
  P="$K/$1"
  mkdir "$P"
  git -C "$P" init -q -b "$2"
  echo "sample" >"$P/README.md"
  git -C "$P" add README.md
  T="$(($(date +%s) - $4 * 60)) +0000"
  GIT_AUTHOR_DATE="$T" GIT_COMMITTER_DATE="$T" \
    git -C "$P" -c user.name=sample -c user.email=sample@example.invalid -c commit.gpgsign=false commit -q -m "$3"
  i=0
  while [ "$i" -lt "$5" ]; do i=$((i + 1)); echo "$i" >"$P/changed-$i.txt"; done
}
depo mobile-app offline-queue "Add queue record" 4 7
depo website menu-layout "Make the menu keyboard navigable" 18 4
depo api-service main "Add pagination tests" 11 0

# Sahte ajan: durumunu OSC 7501 ile bildirir, ekrana metin basar, gelen yanıtı yankılar.
cat >"$K/.araclar/ajan" <<'AJAN'
#!/bin/sh
printf '\033]7501;state=%s:app=%s\033\\' "$2" "$1"
printf '%b\n' "$3"
while IFS= read -r satir; do printf '› %s\n' "$satir"; done
AJAN
for arac in claude codex agy; do cp "$K/.araclar/ajan" "$K/.araclar/$arac"; chmod +x "$K/.araclar/$arac"; done

space_ac() {
  herdr-app do space.new "{\"folder\":\"$K/$1\",\"focus\":false}" >/dev/null
  i=0
  while [ "$i" -lt 30 ]; do
    id="$(herdr-app ls | node -e 'const k=process.argv[1];const v=JSON.parse(require("fs").readFileSync(0,"utf8"));
      console.log(v.spaces.find((s)=>s.folder===k)?.id??"")' "$K/$1")"
    [ -n "$id" ] && { echo "space $id" >>"$K/.ornek"; echo "$id"; return; }
    i=$((i + 1)); sleep 0.3
  done
  echo "$1 için space açılamadı." >&2; return 1
}
S_MOBIL="$(space_ac mobile-app)"
S_WEB="$(space_ac website)"
S_API="$(space_ac api-service)"

ajan() { # ad arac durum space proje ust metin
  ust=""
  [ -z "$6" ] || ust="--parent $6"
  # shellcheck disable=SC2086
  adres="$(hc run --bg --json --name "$1" --cwd "$K/$5" $ust --no-notify \
    --label "herdr.space=$4" --label "herdr.tab=tbornek$$$1" -- "$K/.araclar/$2" "$2" "$3" "$7" |
    node -e 'const v=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(v.address??v.terminal?.address??"")')"
  [ -n "$adres" ] || { echo "$1 başlatılamadı." >&2; return 1; }
  echo "ajan $adres" >>"$K/.ornek"
  echo "$adres"
}
A="$(ajan manager claude working "$S_MOBIL" mobile-app "" 'Plan approved, work packages assigned.\n\n● session-refresh       → writer-1 (Claude Sonnet)\n● offline-queue         → writer-2 (Codex Sol)\n● notification-settings → reviewer (Codex Sol)\n\nWaiting for agents…')"
KOD1="$(ajan writer-1 claude working "$S_MOBIL" mobile-app "$A" '● Editing src/auth/session.ts\n  + const left = expiresAt - Date.now()\n  + if (left < THRESHOLD) await refresh()\n\n● npm test -- auth\n  ✓ refreshes an expired session\n  ✓ refreshes once for concurrent requests\n  … 6 more tests running')"
KOD2="$(ajan writer-2 codex blocked "$S_MOBIL" mobile-app "$A" 'Wrote src/queue/store.ts.\n\nRun the migration that upgrades the local database?\n\n  npm run migrate:local')"
DEN="$(ajan reviewer codex working "$S_MOBIL" mobile-app "$A" '● git diff main...notification-settings\n  3 files reviewed\n\nReading the remaining files…')"
ajan tester claude working "$S_MOBIL" mobile-app "$A" '● Measuring startup time\n  2 of 3 runs finished' >/dev/null
WEB="$(ajan web-reviewer codex working "$S_WEB" website "$A" '● git diff main...menu-layout\n  4 files reviewed\n\nmedium | src/menu.tsx:48 | Esc does not close the menu\nlow    | src/menu.css:12 | unused rule')"
API="$(ajan api-writer claude done "$S_API" api-service "$A" '✓ 24 tests passed\n\nPagination finished. Report written:\n  report/pagination.md')"

# Ajanların sekmeleri açıldı; space'lerin ilk boş kabuk sekmesi kapatılır.
sleep 1
herdr-app ls | node -e 'const ids=process.argv.slice(1);const v=JSON.parse(require("fs").readFileSync(0,"utf8"));
  for (const s of v.spaces) if (ids.includes(s.id)) console.log(s.tabs[0].id)' "$S_MOBIL" "$S_WEB" "$S_API" |
  while read -r sekme; do herdr-app do tab.close "{\"id\":\"$sekme\",\"confirmed\":true}" >/dev/null; done

K="$K" KOD1="$KOD1" KOD2="$KOD2" DEN="$DEN" WEB="$WEB" API="$API" node --input-type=module <<'PANO'
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { coz, yaz } = await import(pathToFileURL(`${process.env.KOK}/paket/mods/agent-paddock/cekirdek/pano.js`));
const e = process.env;
const simdi = Date.now();
const DK = 60_000;
const GUN = 24 * 60 * DK;
const MODEL = { Opus: ["claude", "opus"], Sonnet: ["claude", "sonnet"], Sol: ["codex", "sol"], Luna: ["codex", "luna"], Hydrogen: ["agy", "hydrogen"] };
const arac = (ad) => ({ arac: MODEL[ad][0], model: MODEL[ad][1] });
const gorev = (no, ad, asama, yazan, denetleyen, ek = {}) => {
  const bitti = asama === "bitti" ? simdi - (no % 6) * GUN - 60 * DK : null;
  return {
    no, ad, asama, yazan: arac(yazan), denetleyen: arac(denetleyen), yazanAjan: null, denetleyenAjan: null, bagimli: [],
    olcut: [{ ad: "Tests pass", tamam: bitti !== null }, { ad: "No review findings left", tamam: bitti !== null }],
    soru: null, oncekiAsama: null, olusma: simdi - 8 * GUN, degisme: bitti ?? simdi - 20 * DK,
    ...(bitti !== null && { bitis: bitti }), ...ek,
  };
};
const panolar = {
  "mobile-app": [7, [
    gorev(1, "Refresh the session before it expires", "yapiliyor", "Sonnet", "Sol", { yazanAjan: e.KOD1 }),
    gorev(2, "Offline action queue", "bekliyor", "Sol", "Sonnet", {
      yazanAjan: e.KOD2, bagimli: [], oncekiAsama: "yapiliyor",
      soru: { metin: "Run the migration that upgrades the local database?", aciklama: "The queue code is written. Tests do not run until the schema is upgraded.",
        secenekler: ["Yes, run it once", "No"], zaman: simdi - 4 * DK, ajan: e.KOD2 },
    }),
    gorev(3, "Notification settings screen", "denetim", "Sonnet", "Sol", { denetleyenAjan: e.DEN }),
    gorev(4, "Profile photo upload", "plan", "Sol", "Sonnet", { bagimli: [1] }),
    gorev(5, "Simplify error messages", "plan", "Luna", "Sonnet"),
    gorev(6, "Sign-in screen tests", "bitti", "Hydrogen", "Sol"),
    gorev(7, "Theme variables", "bitti", "Sonnet", "Sol"),
  ]],
  "website": [10, [
    gorev(8, "Keyboard navigable menu", "denetim", "Sonnet", "Sol", { denetleyenAjan: e.WEB }),
    gorev(9, "Contact form validation", "plan", "Sol", "Sonnet"),
    gorev(10, "Compress images", "bitti", "Luna", "Sonnet"),
  ]],
  "api-service": [12, [
    gorev(11, "Paginate list endpoints", "bekliyor", "Sonnet", "Sol", {
      yazanAjan: e.API, oncekiAsama: "denetim",
      soru: { metin: "Pagination is finished. Do you approve?", aciklama: "24 tests passed and the Codex review has no open findings.",
        secenekler: ["Approve", "Send back"], zaman: simdi - 11 * DK, ajan: e.API },
    }),
    gorev(12, "Rate limit", "bitti", "Sonnet", "Sol"),
  ]],
};
for (const [proje, [sonNo, gorevler]] of Object.entries(panolar)) {
  const klasor = `${e.K}/${proje}/.herdr`;
  mkdirSync(klasor);
  const metin = yaz({ surum: 1, sonNo, gorevler });
  coz(metin);
  writeFileSync(`${klasor}/pano.json`, metin, { flag: "wx" });
}
PANO
echo "Kuruldu: $K"
echo "Kapatmak için: scripts/ornek.sh kapat $K"
