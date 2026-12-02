#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
cron_calistir "ilham-ozet" nice -n 10 npm run ts -- scripts/cron-ilham-ozet.ts
