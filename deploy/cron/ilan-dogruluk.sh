#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
# Gece ilan okuma doğruluk testi (Claude üyeliği, ek ücret yok) → Yönetim → Sistem → Yapay zekâ verimi
cron_calistir "ilan-dogruluk" nice -n 10 timeout -k 30 20m npm run ts -- scripts/cron-ilan-dogruluk.ts
