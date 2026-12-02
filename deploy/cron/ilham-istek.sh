#!/usr/bin/env bash
set -euo pipefail
# Bekleyen istek yoksa hiç başlatma (2 dakikada bir boşuna derleme olmasın)
grep -q "\"bekliyor\"" "${ILHAM_DIR:-/home/yukavci/ilham}/istekler.json" 2>/dev/null || exit 0
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
cron_calistir "ilham-istek" npm run ts -- scripts/cron-ilham-istek.ts
