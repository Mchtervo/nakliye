#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
# Peri'nin ansiklopedisi: yeni fikirleri wiki sayfalarına işler; her gece ayıklama + bakım
cron_calistir "ilham-wiki" nice -n 10 timeout -k 60 3h npm run ts -- scripts/cron-ilham-wiki.ts || true
# Eskiyen fikirleri sayfalardan kaldır (silmez, arşivde kalır) — patron isteği 13.12
cron_calistir "ilham-eskit" nice -n 10 timeout -k 60 2h npm run ts -- scripts/cron-ilham-eskit.ts || true
# Ansiklopedi ayıklama + bakım: artık her gece (eskiden yalnız pazar)
cron_calistir "ilham-wiki-bakim" nice -n 10 timeout -k 60 1h npm run ts -- scripts/cron-ilham-wiki.ts --kontrol
