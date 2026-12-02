#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
# Peri'nin ansiklopedisi: yeni fikirleri wiki sayfalarına işler; pazar gecesi ayrıca haftalık bakım
cron_calistir "ilham-wiki" nice -n 10 timeout -k 60 3h npm run ts -- scripts/cron-ilham-wiki.ts
if [ "$(date +%u)" = "7" ]; then
  cron_calistir "ilham-wiki-bakim" nice -n 10 timeout -k 60 1h npm run ts -- scripts/cron-ilham-wiki.ts --kontrol
fi
