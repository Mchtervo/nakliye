#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "$(dirname "$0")/_ortak.sh"
cron_calistir "ilham-beceri" nice -n 10 npm run ts -- scripts/cron-ilham-beceri.ts
