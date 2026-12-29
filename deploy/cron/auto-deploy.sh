#!/usr/bin/env bash
# Dakikada bir: origin/main değiştiyse güvenli deploy.
# flock — manuel deploy.sh ile AYNI kilit; üst üste binmez.
# Build fail → eski commit + .next geri (node_modules dokunulmaz).
#
# Kurulum: crontab'a ekle (deploy/crontab.yukavci)
# AUTO_DEPLOY=1 veya Ayarlar → Otomatik deploy.

set -euo pipefail

REPO="${YUKAVCI_REPO:-/home/yukavci/muhasebbe}"
LOGDIR="${YUKAVCI_LOGDIR:-/home/yukavci/logs}"
LOCKDIR="${YUKAVCI_LOCKDIR:-/home/yukavci/locks}"
LOG="$LOGDIR/auto-deploy.log"
# Manuel deploy.sh ile paylaşılan kilit — npm ci çakışmasını önler
LOCK="$LOCKDIR/deploy.lock"

mkdir -p "$LOGDIR" "$LOCKDIR"
cd "$REPO"

log() { echo "$(date -Is) $*" >>"$LOG"; }

# Takılı kilit: 2 saatten eskiyse temizle (deploy yarım kalmış olabilir)
eski_kilit_temizle() {
  local lock="$1"
  [ -e "$lock" ] || return 0
  if find "$lock" -mmin +120 2>/dev/null | grep -q .; then
    # Dosya eski ama kimse tutmuyorsa (flock boşta) dokunma: exec 9>> mtime güncellemez, sağlam işler öldürülüyordu
    if command -v flock >/dev/null 2>&1 && flock -n "$lock" true 2>/dev/null; then return 0; fi
    log "UYARI: kilit >2s — siliniyor ($lock)"
    if command -v fuser >/dev/null 2>&1; then
      fuser -k "$lock" >>"$LOG" 2>&1 || true
    fi
    rm -f "$lock"
  fi
}

# Eski ad (auto-deploy.lock) → yeni paylaşılan deploy.lock
eski_kilit_temizle "$LOCKDIR/auto-deploy.lock"
eski_kilit_temizle "$LOCK"

# --- TEK flock bloğu: git / npm ci / prisma / build / restart tamamı ---
# Kilit tutulamıyorsa sessiz çık (9>> mtime'ı sıfırlamaz; >2s takılı kilit tespiti çalışır)
exec 9>>"$LOCK"
if ! flock -n 9; then
  echo "$(date -Is) zaten deploy çalışıyor — atlandı" >>"$LOG"
  exit 0
fi
# flock mtime'ı güncellemez; tazele ki sonraki dakikanın cron'u çalışan deploy'u "takılı" sanıp öldürmesin (01.12 13:34)
touch "$LOCK"

bildir() {
  local metin="$1"
  ( cd "$REPO" && npm run ts -- scripts/cron-uyari.ts "$metin" ) >>"$LOG" 2>&1 || true
}

# Telegram + log için hata özeti (mümkün olduğunca tam)
hata_ozet() {
  local dosya="$1"
  if [ ! -f "$dosya" ]; then
    echo "(log yok)"
    return
  fi
  # Telegram ~4096; cron-uyari 4000 keser — son ~80 satır / 3500 char
  tail -n 80 "$dosya" | tail -c 3500
}

script_izinleri() {
  chmod +x "$REPO"/deploy/deploy.sh \
    "$REPO"/deploy/cron/*.sh \
    "$REPO"/deploy/nginx-body-size.sh 2>/dev/null || true
}

# Ayarlar'dan kapalıysa çık — AUTO_DEPLOY=1 env varsa her zaman açık
set +e
( cd "$REPO" && npm run ts -- scripts/auto-deploy-acik-mi.ts ) >>"$LOG" 2>&1
ACIK=$?
set -e
if [ "$ACIK" -ne 0 ]; then
  # Sessiz — her dakika log şişmesin
  exit 0
fi

git fetch origin main --quiet 2>>"$LOG" || {
  log "git fetch HATA"
  exit 0
}

LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse origin/main)"

if [ "$LOCAL" = "$REMOTE" ]; then
  exit 0
fi

# Facebook turu (tarayıcı 1 GB+) sürerken build başlatma: 29.12 17:13'te bellek bitti, tur dondu,
# reklam paneli servisleri öldü. Tur en çok 25 dk; sonraki dakikanın cron'u yeniden dener.
FB_LOCK="$LOCKDIR/facebook.lock"
if [ -e "$FB_LOCK" ] && ! flock -n "$FB_LOCK" true; then
  log "Facebook turu sürüyor — deploy bekliyor"
  exit 0
fi

SHORT="$(git rev-parse --short origin/main)"
MSG="$(git log -1 --format=%s origin/main | tr '\n' ' ' | cut -c1-120)"
log "YENİ commit $SHORT — $MSG (eski=$(git rev-parse --short HEAD))"

# --- Güvenli deploy: önce yedek, başarısızsa geri ---
OLD_SHA="$LOCAL"
NEXT_BAK=""
if [ -d .next ]; then
  NEXT_BAK=".next.bak.$$"
  rm -rf "$NEXT_BAK"
  cp -a .next "$NEXT_BAK"
fi

# Geri alma: SADECE git + .next. node_modules'a DOKUNMA.
geri_al() {
  log "GERİ AL → $OLD_SHA (node_modules dokunulmuyor)"
  git reset --hard "$OLD_SHA" >>"$LOG" 2>&1 || true
  script_izinleri
  if [ -n "$NEXT_BAK" ] && [ -d "$NEXT_BAK" ]; then
    rm -rf .next
    mv "$NEXT_BAK" .next
    log ".next yedeği geri yüklendi"
  else
    log ".next yedeği yok — mevcut .next bırakıldı"
  fi
}

# npm ci: fail → rm node_modules + cache clean → 1 kez daha
npm_ci_guvenli() {
  local logf
  logf="$(mktemp /tmp/yukavci-npmci.XXXXXX)"
  set +e
  npm ci >"$logf" 2>&1
  local kod=$?
  set -e
  cat "$logf" >>"$LOG"
  if [ "$kod" -eq 0 ]; then
    rm -f "$logf"
    return 0
  fi

  log "npm ci HATA — node_modules sil + cache clean, 2. deneme"
  hata_ozet "$logf" >>"$LOG"
  rm -rf node_modules
  npm cache clean --force >>"$LOG" 2>&1 || true

  set +e
  npm ci >"$logf" 2>&1
  kod=$?
  set -e
  cat "$logf" >>"$LOG"
  if [ "$kod" -eq 0 ]; then
    rm -f "$logf"
    return 0
  fi

  local oz
  oz="$(hata_ozet "$logf")"
  rm -f "$logf"
  bildir "❌ Deploy npm ci 2x fail: $SHORT — $MSG

$oz"
  geri_al
  return 1
}

set +e
git reset --hard origin/main >>"$LOG" 2>&1
script_izinleri
set -e

# Paketler değişmediyse npm ci atlanır: npm ci node_modules'u silip baştan kurar,
# o ~1 dakika boyunca çalışan site ve zamanlanmış işler modül bulamayıp hata verir.
if [ ! -d node_modules ] || ! git diff --quiet "$OLD_SHA" HEAD -- package-lock.json package.json; then
  log "paketler değişti → npm ci"
  if ! npm_ci_guvenli; then
    exit 1
  fi
else
  log "paketler değişmedi → npm ci atlandı"
fi

set +e
PRISMA_LOG="$(mktemp /tmp/yukavci-prisma.XXXXXX)"
npx prisma generate >"$PRISMA_LOG" 2>&1
MIG_KOD=$?
if [ "$MIG_KOD" -eq 0 ]; then
  npx prisma migrate deploy >>"$PRISMA_LOG" 2>&1
  MIG_KOD=$?
fi
cat "$PRISMA_LOG" >>"$LOG"
if [ "$MIG_KOD" -ne 0 ]; then
  log "prisma HATA exit=$MIG_KOD"
  bildir "❌ Deploy prisma: $SHORT — $MSG

$(hata_ozet "$PRISMA_LOG")"
  rm -f "$PRISMA_LOG"
  geri_al
  exit 1
fi
rm -f "$PRISMA_LOG"

# Okuyucu (daemon) betikleri site derlemesine girmez: bozuk dosya servisi düşürmesin
SOZ_LOG="$(mktemp /tmp/yukavci-soz.XXXXXX)"
if [ -f scripts/sozdizimi-kontrol.mjs ] && ! node scripts/sozdizimi-kontrol.mjs >"$SOZ_LOG" 2>&1; then
  cat "$SOZ_LOG" >>"$LOG"
  log "scripts sözdizimi HATA"
  bildir "❌ Deploy sözdizimi: $SHORT — $MSG

$(head -5 "$SOZ_LOG")"
  rm -f "$SOZ_LOG"
  geri_al
  exit 1
fi
rm -f "$SOZ_LOG"

# Kesintisiz build: yeni sürüm ayrı klasöre (.next-yeni) derlenir, site bu sırada
# eski .next ile AÇIK kalır. Derleme bitince klasörler değiştirilir ve site yeniden
# başlatılır (kesinti birkaç saniye; eskiden derleme boyunca 3-5 dk kapalıydı).
rm -rf .next-yeni
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=2048}"
BUILD_LOG="$(mktemp /tmp/yukavci-build.XXXXXX)"
NEXT_DIST_DIR=.next-yeni npm run build >"$BUILD_LOG" 2>&1
BUILD_KOD=$?
# Derleme tsconfig.json'a .next-yeni yolunu ekler; çalışma ağacı temiz kalsın
git checkout -- tsconfig.json >>"$LOG" 2>&1 || true
if [ "$BUILD_KOD" -eq 0 ] && [ ! -f .next-yeni/BUILD_ID ]; then
  echo "BUILD_ID yok (.next-yeni)" >>"$BUILD_LOG"
  BUILD_KOD=1
fi
cat "$BUILD_LOG" >>"$LOG"
if [ "$BUILD_KOD" -ne 0 ]; then
  log "build HATA exit=$BUILD_KOD"
  bildir "❌ Deploy build: $SHORT — $MSG

$(hata_ozet "$BUILD_LOG")"
  rm -f "$BUILD_LOG"
  rm -rf .next-yeni
  # Site eski .next ile çalışmaya devam ediyor: yalnız git geri alınır
  git reset --hard "$OLD_SHA" >>"$LOG" 2>&1 || true
  script_izinleri
  if [ -n "$NEXT_BAK" ] && [ -d "$NEXT_BAK" ]; then
    rm -rf "$NEXT_BAK"
  fi
  exit 1
fi
rm -f "$BUILD_LOG"
set -e

# Build OK — klasörleri değiştir. Eski derleme doğrulama bitene kadar yedek kalır
# (geri_al onu geri koyar).
if [ -n "$NEXT_BAK" ] && [ -d "$NEXT_BAK" ]; then
  rm -rf "$NEXT_BAK"
fi
NEXT_BAK=".next.onceki"
rm -rf "$NEXT_BAK"
if [ -d .next ]; then
  mv .next "$NEXT_BAK"
fi
mv .next-yeni .next

# Daemon yalnızca GramJS / kuyruk / prisma / bağımlılık değişince restart.
# UI-only push → catch-up döngüsü ve mesaj kaçırma riski olmasın.
daemon_etkilendi() {
  local eski="$1" yeni="$2"
  git diff --name-only "$eski" "$yeni" | grep -E \
    '^(scripts/telegram-daemon\.ts|scripts/ts-kayit\.mjs|scripts/ts-cozucu\.mjs|scripts/cron-katil\.ts|scripts/cron-grup-cik\.ts|lib/kaynaklar/|lib/(iller|ilceler|bolgeler|koridor|arac|ayarlar|prisma|prismaAna|baglam|istanbulYaka|ilanTazelik)\.ts|lib/bildirim/|lib/ai/|package(-lock)?\.json|prisma/|deploy/yukavci-telegram\.service)' \
    >/dev/null
}

DAEMON_RESTART=0
if daemon_etkilendi "$OLD_SHA" "HEAD"; then
  DAEMON_RESTART=1
  log "daemon kodu değişti → yukavci-telegram restart"
else
  log "daemon kodu değişmedi → yukavci-telegram dokunulmadı (catch-up atlandı)"
fi

set +e
pm2 restart yukavci --update-env >>"$LOG" 2>&1 || pm2 start yukavci --update-env >>"$LOG" 2>&1
pm2 save >>"$LOG" 2>&1
if [ "$DAEMON_RESTART" -eq 1 ]; then
  sudo -n /bin/systemctl restart yukavci-telegram >>"$LOG" 2>&1 || log "yukavci-telegram restart yetkisi yok (sudoers)"
fi
# Bu deploy'da yeniden başlatılan ek hatlar (geri almada yalnız bunlar yeniden başlatılır) ve
# deploy öncesi çalışır durumda olduğu için doğrulanacak olanlar.
WA_YENIDEN=""
WA_DENETLE=""
declare -A WA_NRESTART=()
# WhatsApp okuyucular: aynı kuyruk kodu veya kendi dosyaları değişince.
# Her yeniden bağlanış telefonda "senkronizasyon tamamlandı" bildirimi çıkarır:
# yalnız okuyucunun kendi kodu / kuyruk yazımı / şema / paket değişince.
if git diff --name-only "$OLD_SHA" HEAD | grep -E \
  '^(scripts/whatsapp-daemon\.ts|scripts/ts-kayit\.mjs|scripts/ts-cozucu\.mjs|lib/ai/|lib/kaynaklar/|lib/(iller|ilceler|bolgeler|koridor|arac|ayarlar|prisma|prismaAna|baglam|istanbulYaka|ilanTazelik)\.ts|prisma/|package(-lock)?\.json|deploy/yukavci-whatsapp@?\.service)' >/dev/null; then
  # Ana numara (13.12'den beri devre dışı: WhatsApp oturumu kapattı) yalnız etkinse
  if systemctl is-enabled yukavci-whatsapp >/dev/null 2>&1; then
    log "whatsapp daemon kodu değişti → yukavci-whatsapp restart"
    sudo -n /bin/systemctl restart yukavci-whatsapp >>"$LOG" 2>&1 || log "yukavci-whatsapp restart yetkisi yok (sudoers)"
  fi
  # Ek okuyucu numaralar (yukavci-whatsapp@2, @3 …)
  for hat in $(systemctl list-units --type=service --all --no-legend --plain 'yukavci-whatsapp@*' 2>/dev/null | awk '{print $1}' | sed -n 's/^yukavci-whatsapp@\(.*\)\.service$/\1/p'); do
    # Deploy öncesi çalışan hat sonradan çökerse deploy suçludur; zaten duran hat denetlenmez
    ONCE_AKTIF="$(systemctl is-active "yukavci-whatsapp@$hat" 2>/dev/null || true)"
    log "whatsapp daemon kodu değişti → yukavci-whatsapp@$hat restart"
    if sudo -n /bin/systemctl restart "yukavci-whatsapp@$hat" >>"$LOG" 2>&1; then
      WA_YENIDEN="$WA_YENIDEN $hat"
      if [ "$ONCE_AKTIF" = "active" ]; then
        WA_DENETLE="$WA_DENETLE $hat"
        WA_NRESTART["$hat"]="$(systemctl show -p NRestarts --value "yukavci-whatsapp@$hat" 2>/dev/null || echo 0)"
      fi
    else
      log "yukavci-whatsapp@$hat restart yetkisi yok"
    fi
  done
fi

sleep 3
HATA=0
PID="$(pm2 pid yukavci 2>/dev/null | head -1 | tr -d '[:space:]')"
if ! [[ "$PID" =~ ^[0-9]+$ ]] || [ "$PID" -le 0 ]; then
  log "pm2 online değil"
  HATA=1
fi
TG="$(systemctl is-active yukavci-telegram 2>/dev/null || true)"
if [ "$TG" != "active" ]; then
  log "telegram daemon active değil ($TG)"
  HATA=1
fi
# WhatsApp ek hatları: node açılışta birkaç saniye "active" görünür, sonra çökebilir
# (Restart=always, RestartSec=30 → sessiz çökme döngüsü). 50 sn bekleyip hem durumuna
# hem de systemd'nin otomatik yeniden başlatma sayacına (NRestarts) bakılır.
if [ -n "$WA_DENETLE" ]; then
  sleep 50
  for hat in $WA_DENETLE; do
    DURUM="$(systemctl is-active "yukavci-whatsapp@$hat" 2>/dev/null || true)"
    NR="$(systemctl show -p NRestarts --value "yukavci-whatsapp@$hat" 2>/dev/null || echo 0)"
    if [ "$DURUM" != "active" ] || [ "${NR:-0}" != "${WA_NRESTART[$hat]:-0}" ]; then
      log "yukavci-whatsapp@$hat sağlıksız (durum=$DURUM, NRestarts ${WA_NRESTART[$hat]:-0}→$NR)"
      HATA=1
    fi
  done
fi
HTTP="$(curl -sI -o /dev/null -w '%{http_code}' --max-time 10 http://127.0.0.1:3200/ || echo '000')"
case "$HTTP" in
  200|301|302|303|307|308) ;;
  *)
    log "HTTP $HTTP"
    HATA=1
    ;;
esac
set -e

if [ "$HATA" -ne 0 ]; then
  log "doğrulama başarısız — geri alınıyor"
  geri_al
  set +e
  pm2 restart yukavci --update-env >>"$LOG" 2>&1
  # Geri alınca daemon da eski koda dönsün
  sudo -n /bin/systemctl restart yukavci-telegram >>"$LOG" 2>&1 || true
  # Bu deploy'da yeniden başlatılan WhatsApp hatları da eski koda dönsün (yalnız onlar:
  # gereksiz yeniden bağlanış telefonda senkronizasyon bildirimi çıkarır)
  for hat in $WA_YENIDEN; do
    sudo -n /bin/systemctl restart "yukavci-whatsapp@$hat" >>"$LOG" 2>&1 || log "yukavci-whatsapp@$hat geri alma restart yetkisi yok"
  done
  set -e
  bildir "❌ Deploy hatası (doğrulama): $SHORT — $MSG (eski sürüme dönüldü)"
  exit 1
fi

script_izinleri
# Doğrulama geçti: eski derleme yedeği artık gereksiz
rm -rf .next.onceki

# Keşif/çıkış saatleri dosyadan gelsin (crontab.yukavci)
if [ -f "$REPO/deploy/crontab.yukavci" ]; then
  crontab "$REPO/deploy/crontab.yukavci" >>"$LOG" 2>&1 || log "crontab güncellenemedi"
fi

# Daemon: katil / linkHasat / grupTemizlik değişince de restart
if git diff --name-only "$OLD_SHA" "HEAD" | grep -E \
  '^(scripts/cron-katil\.ts|scripts/cron-grup-temizlik\.ts|lib/kaynaklar/(linkHasat|grupTemizlik)\.ts)' \
  >/dev/null; then
  if [ "$DAEMON_RESTART" -eq 0 ]; then
    DAEMON_RESTART=1
    log "hasat/katil değişti → daemon restart"
    set +e
    sudo -n /bin/systemctl restart yukavci-telegram >>"$LOG" 2>&1 || true
    set -e
  fi
fi

npm run ts -- scripts/guncelleme-bildir.ts "$MSG" >>"$LOG" 2>&1 || log "güncelleme push'u gönderilemedi"

if [ "$DAEMON_RESTART" -eq 1 ]; then
  log "DEPLOY OK $SHORT (daemon restart)"
  bildir "✅ Deploy: $SHORT — $MSG"
else
  log "DEPLOY OK $SHORT (daemon aynı)"
  bildir "✅ Deploy: $SHORT — $MSG (daemon restart yok)"
fi
exit 0
