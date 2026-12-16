#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
# Peri nöbetçisi: gündüz 10 dakikada bir X + Threads'e bakar (Claude kotası harcamaz, yalnız okur).
# Çok patlayan bir paylaşım gördüyse hızlı turu (Claude) saatini beklemeden hemen başlatır.
sleep $((RANDOM % 120))
cron_calistir "ilham-nobet" nice -n 10 timeout -k 30 6m npm run ts -- scripts/cron-ilham-nobet.ts
TETIK="${ILHAM_DIR:-/home/yukavci/ilham}/nobet-tetik"
if [ -f "$TETIK" ]; then
  rm -f "$TETIK"
  cron_calistir "ilham-hizli" nice -n 10 npm run ts -- scripts/cron-ilham.ts --hizli
fi
