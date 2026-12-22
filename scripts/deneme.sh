#!/bin/sh
# Paketi yalıtılmış bir Herdr'da dener. Günlük Herdr'ına ve oturumlarına dokunmaz.
# Kullanım: scripts/deneme.sh esitle | ac | shot DOSYA | durum | kontrol | do KOMUT [ARG] | hc ARG...
set -e
KOK="$(cd "$(dirname "$0")/.." && pwd)"
export HERDR_APP_HOME="$KOK/.deneme" HC_SESSION=agent-paddock-deneme HERDR_TELEMETRY=0 HERDR_APP_NO_UPDATE=1
unset HC_TERMINAL_ID
esitle() {
  mkdir -p "$HERDR_APP_HOME/mods" "$HERDR_APP_HOME/layouts"
  for m in "$KOK"/paket/mods/*/; do rsync -a --delete "$m" "$HERDR_APP_HOME/mods/$(basename "$m")/"; done
  rsync -a "$KOK"/paket/layouts/ "$HERDR_APP_HOME/layouts/"
}
is="$1"; [ $# -gt 0 ] && shift
case "$is" in
  esitle) esitle ;;
  ac) esitle; nohup herdr-app >"$HERDR_APP_HOME/uygulama.log" 2>&1 & ;;
  shot) herdr-app shot "$1" ;;
  durum) herdr-app status ;;
  kontrol) esitle; for m in "$HERDR_APP_HOME"/mods/agent-paddock*/; do [ -f "$m/main.js" ] && { echo "== $(basename "$m")"; herdr-app check "$m"; }; done ;;
  do) herdr-app do "$@" ;;
  hc) hc "$@" ;;
  *) sed -n 2,4p "$0"; exit 2 ;;
esac
