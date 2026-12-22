#!/bin/sh
set -eu
if ! command -v node >/dev/null 2>&1; then
  echo "Kokpit: Node.js 20 veya üzeri gerekli. node komutunu PATH’e ekle." >&2
  exit 1
fi
klasor=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec node "$klasor/kur.mjs" kaldir "$@"
