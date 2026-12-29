#!/usr/bin/env bash
DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
source "$DIR/_ortak.sh"
# Facebook grupları (görünmez tarayıcı, yedek hesap) — lib/kaynaklar/facebook.ts
# Build ile tarayıcı aynı anda belleği bitiriyor (29.12 17:13 OOM): deploy sürüyorsa en çok 10 dk bekle.
flock -w 600 "$LOCKDIR/deploy.lock" true || true
# 29.12: 17:00 turu dondu, kilidi bırakmadığı için 3 tur atlandı. Normal tur en çok ~19 dk;
# 25 dk'da kapanır ki 30 dakikalık sıradaki tur yetişsin.
cron_calistir "facebook" timeout -k 30 25m npm run ts -- scripts/cron-facebook.ts
