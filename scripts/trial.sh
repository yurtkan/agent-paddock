#!/bin/sh
# Run the package in an isolated Herdr instance.
# Usage: scripts/trial.sh sync | open | shot FILE | status | check | do COMMAND [ARG]
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export HERDR_APP_HOME="$ROOT/.trial" HC_SESSION=agent-paddock-trial HERDR_TELEMETRY=0 HERDR_APP_NO_UPDATE=1
unset HC_TERMINAL_ID
sync() {
  mkdir -p "$HERDR_APP_HOME/mods" "$HERDR_APP_HOME/layouts"
  for m in "$ROOT"/agent-paddock/mods/*/; do rsync -a --delete "$m" "$HERDR_APP_HOME/mods/$(basename "$m")/"; done
  rsync -a "$ROOT"/agent-paddock/layouts/ "$HERDR_APP_HOME/layouts/"
}
action="$1"; [ $# -gt 0 ] && shift
case "$action" in
  sync) sync ;;
  open) sync; nohup herdr-app >"$HERDR_APP_HOME/application.log" 2>&1 & ;;
  shot) herdr-app shot "$1" ;;
  status) herdr-app status ;;
  check) sync; for m in "$HERDR_APP_HOME"/mods/agent-paddock*/; do [ -f "$m/main.js" ] && { echo "== $(basename "$m")"; herdr-app check "$m"; }; done ;;
  do) herdr-app do "$@" ;;
  *) sed -n 2,4p "$0"; exit 2 ;;
esac
