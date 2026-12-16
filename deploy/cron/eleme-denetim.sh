#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
# Gece eleme denetimi: elenen mesajlarda kaçan koridor tır yükü var mı (Claude üyeliği, ek ücret yok)
# → Yönetim → Sistem → Yapay zekâ verimi. Pazar: haftalık kalıp notu Peri'ye.
cron_calistir "eleme-denetim" nice -n 10 timeout -k 30 25m npm run ts -- scripts/cron-eleme-denetim.ts
