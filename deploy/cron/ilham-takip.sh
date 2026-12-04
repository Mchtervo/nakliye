#!/usr/bin/env bash
set -euo pipefail
# Sürekli takip: Peri'ye verilen konular kapanmaz, sırayla yeni işler aranır (scripts/cron-ilham-takip.ts)
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
cron_calistir "ilham-takip" nice -n 10 npm run ts -- scripts/cron-ilham-takip.ts
