#!/usr/bin/env bash
set -euo pipefail
# Peri Gelişim Radarı — "Şimdi tara" kuyruğu (Peri → Radar). Kuyruk boşsa hiç başlatma (boşuna derleme olmasın)
grep -q '"alan"' "${ILHAM_DIR:-/home/yukavci/ilham}/radar/kuyruk.json" 2>/dev/null || exit 0
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
cron_calistir "ilham-radar" nice -n 10 npm run ts -- scripts/cron-ilham-radar.ts
