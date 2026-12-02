#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
# Her gün aynı dakikada girmesin (bot gibi görünmesin): 0-10 dk rastgele bekle
sleep $((RANDOM % 600))
cron_calistir "ilham-hizli" nice -n 10 npm run ts -- scripts/cron-ilham.ts --hizli
