#!/bin/sh
set -eu
if ! command -v node >/dev/null 2>&1; then
  echo "Agent Paddock: Node.js 20 or later is required. Add the node command to PATH." >&2
  exit 1
fi
folder=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec node "$folder/installer/install.mjs" uninstall "$@"
