#!/usr/bin/env bash
set -euo pipefail
# Peri Gelişim Radarı — her sabah her projenin sıradaki alanı (7 alan → haftada bir tam tur). scripts/cron-ilham-radar.ts
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
export RADAR_GUNLUK=1
cron_calistir "ilham-radar" nice -n 10 npm run ts -- scripts/cron-ilham-radar.ts
