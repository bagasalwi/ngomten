#!/bin/bash
# Pembaruan aplikasi (Pengaturan → Pembaruan aplikasi): brings this checkout to the newest commit
# of its branch on origin, the way the runbook does it by hand:
#   stop → backup (only when the update brings migrations) → fast-forward → install →
#   migrations → build → start → health check.
# When a step fails after the services stopped, the code and the previous build are put back and
# the services are started again. Migrations that already ran stay (they are additive); the backup
# made before them is named in the status.
#
# The web app starts this script in a unit of its own (systemd-run --user), so stopping the web
# service does not stop the update. It takes no arguments: what it does cannot be steered from
# the browser. By hand: `bash scripts/self-update.sh`; `CHECK_ONLY=1` stops after the pre-checks.
#
# Settings, read from .env (never printed):
#   SELF_UPDATE_SERVICES    units to stop and start        (default "ngomten-web ngomten-worker")
#   SELF_UPDATE_SYSTEMCTL   how to reach them              (default "systemctl --user")
#   SELF_UPDATE_HEALTH_URL  answers 2xx/3xx when web is up (default http://127.0.0.1:$PORT/login)
#   SELF_UPDATE_BUN         the bun binary                 (default: bun on PATH, ~/.bun/bin/bun)
#
# Progress goes to .update/status.json (the page reads it) and .update/update.log.

# Everything lives in main() so bash has read the whole file before the merge replaces it.
main() {
  set -uo pipefail
  REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
  cd "$REPO" || exit 1
  STATE_DIR="$REPO/.update"
  mkdir -p "$STATE_DIR"
  STATUS="$STATE_DIR/status.json"
  LOG="$STATE_DIR/update.log"
  STAMP=$(date +%Y%m%d-%H%M%S)

  # One update at a time.
  exec 9>"$STATE_DIR/lock"
  flock -n 9 || { echo "Pembaruan lain sedang berjalan."; exit 75; }

  : > "$LOG"
  exec >>"$LOG" 2>&1

  env_value() { python3 - "$1" "$REPO/.env" <<'EOF'
import sys
key, path = sys.argv[1], sys.argv[2]
try:
    lines = open(path, encoding="utf-8").read().splitlines()
except OSError:
    lines = []
for line in lines:
    line = line.strip()
    if line.startswith(key + "="):
        print(line.split("=", 1)[1].strip().strip("\"'"))
        break
EOF
  }

  SERVICES=$(env_value SELF_UPDATE_SERVICES); SERVICES=${SERVICES:-ngomten-web ngomten-worker}
  SYSTEMCTL=$(env_value SELF_UPDATE_SYSTEMCTL); SYSTEMCTL=${SYSTEMCTL:-systemctl --user}
  PORT_VALUE=$(env_value PORT); PORT_VALUE=${PORT_VALUE:-3000}
  HEALTH_URL=$(env_value SELF_UPDATE_HEALTH_URL); HEALTH_URL=${HEALTH_URL:-http://127.0.0.1:$PORT_VALUE/login}
  BUN=$(env_value SELF_UPDATE_BUN)
  [ -n "$BUN" ] || BUN=$(command -v bun || true)
  [ -n "$BUN" ] || { [ -x "$HOME/.bun/bin/bun" ] && BUN="$HOME/.bun/bin/bun"; }
  [ -n "$BUN" ] || { [ -x /usr/local/bin/bun ] && BUN=/usr/local/bin/bun; }
  [ -n "$BUN" ] && export PATH="$(dirname "$BUN"):$PATH"

  STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  STEP=check
  FROM=""; TO=""; BACKUP=""; APPLIED=""; STOPPED=0; MERGED=0; BUILD_KEPT=0
  BUILD_DIR="$REPO/apps/web/build"
  BUILD_PREV="$REPO/apps/web/build.prev-update"

  # status <state> <message> [rolledBack]
  status() {
    STATE="$1" MESSAGE="$2" ROLLED="${3:-}" STEP="$STEP" FROM="$FROM" TO="$TO" BACKUP="$BACKUP" APPLIED="$APPLIED" STARTED="$STARTED" PID="$$" \
    python3 - "$STATUS" <<'EOF'
import json, os, sys, time
e = os.environ
done = e["STATE"] != "running"
data = {
    "state": e["STATE"], "step": e["STEP"], "message": e["MESSAGE"], "pid": int(e["PID"]),
    "from": e["FROM"], "to": e["TO"], "backup": e["BACKUP"],
    "migrations": [name for name in e["APPLIED"].split("\n") if name],
    "rolledBack": e["ROLLED"] == "1",
    "startedAt": e["STARTED"], "finishedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()) if done else None,
}
tmp = sys.argv[1] + ".tmp"
json.dump(data, open(tmp, "w", encoding="utf-8"))
os.replace(tmp, sys.argv[1])
EOF
  }
  step() { STEP="$1"; echo; echo "== $1: $2 ($(date +%H:%M:%S))"; status running "$2"; }

  services() { # services stop|start
    # shellcheck disable=SC2086 -- the unit names and the systemctl command are word lists
    $SYSTEMCTL "$1" $SERVICES
  }
  healthy() {
    local tries=0
    until curl -sf -o /dev/null --max-time 5 "$HEALTH_URL"; do
      tries=$((tries + 1))
      [ "$tries" -ge 60 ] && return 1
      sleep 2
    done
  }

  # A failed step: put back what was changed, start the services, say what happened.
  fail() {
    local message="$1" rolled=""
    echo "FAILED at $STEP: $message"
    if [ "$MERGED" = 1 ]; then
      echo "-- putting the code back to $FROM"
      git reset --hard "$FROM" && "$BUN" install --frozen-lockfile
      if [ "$BUILD_KEPT" = 1 ] && [ -d "$BUILD_PREV" ]; then
        rm -rf "$BUILD_DIR" && mv "$BUILD_PREV" "$BUILD_DIR"
      fi
      rolled=1
    fi
    if [ "$STOPPED" = 1 ]; then
      echo "-- starting the services again"
      if services start && healthy; then
        message="$message Aplikasi berjalan lagi di versi sebelumnya."
      else
        message="$message Layanan belum menyala lagi: periksa di server (lihat .update/update.log)."
      fi
    fi
    status failed "$message" "$rolled"
    exit 1
  }

  status running "Memeriksa repositori"
  echo "== check: $(date)"

  [ -n "$BUN" ] || fail "bun tidak ditemukan di server. Isi SELF_UPDATE_BUN di .env."
  [ -d .git ] || fail "Folder aplikasi ini bukan checkout git."
  BRANCH=$(git rev-parse --abbrev-ref HEAD)
  [ "$BRANCH" != HEAD ] || fail "Checkout tidak berada di sebuah branch."
  [ -z "$(git status --porcelain --untracked-files=no)" ] || fail "Ada perubahan file di server yang belum di-commit. Bereskan dulu lewat SSH."
  git fetch --quiet origin "$BRANCH" || fail "Tidak bisa mengambil data dari repositori (git fetch)."
  FROM=$(git rev-parse HEAD)
  TO=$(git rev-parse "origin/$BRANCH")
  echo "branch $BRANCH: $FROM -> $TO"
  if [ "$FROM" = "$TO" ]; then
    status done "Aplikasi sudah di versi terbaru."
    exit 0
  fi
  git merge-base --is-ancestor "$FROM" "$TO" || fail "Riwayat di server berbeda dari repositori (bukan fast-forward): biasanya karena riwayat repo publik ditulis ulang. Kalau tidak ada perubahan sendiri di server, jalankan lewat SSH: git fetch origin && git reset --hard origin/$BRANCH, lalu perbarui lagi."
  # Migration files this update adds or changes. Which ones actually run is decided by the ledger
  # (scripts/db-migrate.ts, table schema_migrations) after the pull; these only decide the backup.
  PENDING=$(git diff --name-only "$FROM" "$TO" -- packages/database/drizzle | grep -E '^packages/database/drizzle/[0-9A-Za-z_.-]+\.sql$' | sort || true)
  LOCK_CHANGED=$(git diff --name-only "$FROM" "$TO" -- bun.lock apps/social-service/requirements.txt || true)
  echo "migrations in this update: ${PENDING:-none}"
  if [ "${CHECK_ONLY:-0}" = 1 ]; then
    status done "Pemeriksaan selesai: siap diperbarui."
    exit 0
  fi

  CNF=""
  if [ -n "$PENDING" ]; then
    command -v mysql > /dev/null && command -v mysqldump > /dev/null || fail "Pembaruan ini membawa migrasi database, tetapi mysql/mysqldump tidak ada di server."
    CNF=$(mktemp); chmod 600 "$CNF"; trap 'rm -f "$CNF"' EXIT
    python3 - "$CNF" "$REPO/.env" <<'EOF' || fail "DATABASE_URL di .env tidak terbaca."
import sys
from urllib.parse import urlparse, unquote
url = [l.split("=", 1)[1].strip().strip("\"'") for l in open(sys.argv[2], encoding="utf-8") if l.startswith("DATABASE_URL=")][0]
u = urlparse(url)
open(sys.argv[1], "w").write(f"[client]\nuser={unquote(u.username or '')}\npassword={unquote(u.password or '')}\nhost={u.hostname}\nport={u.port or 3306}\ndefault-character-set=utf8mb4\n[mysql]\ndatabase={u.path.lstrip('/')}\n")
EOF
    DATABASE=$(mysql --defaults-extra-file="$CNF" -N -e "SELECT DATABASE()") || fail "Tidak bisa terhubung ke database."
  fi

  step stop "Menghentikan layanan"
  STOPPED=1
  services stop || fail "Layanan tidak bisa dihentikan."

  if [ -n "$PENDING" ]; then
    step backup "Mencadangkan database"
    mkdir -p backups
    BACKUP="backups/ngomten-before-update-$STAMP.sql.gz"
    mysqldump --defaults-extra-file="$CNF" --single-transaction --routines --triggers --no-tablespaces "$DATABASE" | gzip > "$BACKUP"
    [ "${PIPESTATUS[0]}" = 0 ] && [ -s "$BACKUP" ] || { BACKUP=""; fail "Cadangan database gagal dibuat, jadi tidak ada yang diubah."; }
    ls -la "$BACKUP"
  fi

  step pull "Mengambil kode terbaru"
  # The running build is kept aside: a failed update gets it back without building again.
  rm -rf "$BUILD_PREV"
  if [ -d "$BUILD_DIR" ]; then cp -a "$BUILD_DIR" "$BUILD_PREV" && BUILD_KEPT=1; fi
  MERGED=1
  git merge --ff-only "$TO" || fail "Kode terbaru tidak bisa digabung."

  step install "Memasang dependensi"
  "$BUN" install --frozen-lockfile || fail "Dependensi gagal dipasang."

  if [ -n "$PENDING" ]; then
    step migrate "Menjalankan migrasi database"
    MIGRATE_OUT=$("$BUN" --env-file="$REPO/.env" scripts/db-migrate.ts 2>&1); MIGRATE_RC=$?
    echo "$MIGRATE_OUT"
    APPLIED=$(printf '%s\n' "$MIGRATE_OUT" | sed -n 's/^-- //p')
    [ "$MIGRATE_RC" = 0 ] || fail "Migrasi database gagal: $(printf '%s\n' "$MIGRATE_OUT" | tail -n 3 | tr '\n' ' ') Cadangan sebelum migrasi: $BACKUP."
  fi

  # New built-in templates come as seed data, not SQL: add the ones this database lacks (never changes
  # existing ones).
  "$BUN" --env-file="$REPO/.env" scripts/seed-templates.ts --catalogue-only || echo "warning: template seed failed (continuing)"
  # A Playwright bump needs its Chromium; a changed requirements.txt needs the publishing venv updated.
  if printf '%s\n' "$LOCK_CHANGED" | grep -q '^bun.lock$'; then "$BUN" x playwright install chromium || echo "warning: playwright install failed"; fi
  SOCIAL_VENV=$(env_value SOCIAL_VENV)
  if [ -n "$SOCIAL_VENV" ] && printf '%s\n' "$LOCK_CHANGED" | grep -q 'requirements.txt$'; then
    "$SOCIAL_VENV/bin/pip" install -q -r apps/social-service/requirements.txt || fail "Dependensi layanan publikasi gagal dipasang."
  fi

  step build "Membangun aplikasi"
  # The build sets its own heap and memory limit (apps/web/scripts/build.ts): one that needs more is
  # stopped with 137 or 134, and the server keeps running.
  (cd apps/web && "$BUN" run build)
  case $? in
    0) ;;
    134 | 137) fail "Build gagal: memori server tidak cukup." ;;
    *) fail "Build gagal." ;;
  esac

  step start "Menyalakan layanan"
  services start || fail "Layanan tidak bisa dinyalakan."
  healthy || fail "Aplikasi tidak menjawab setelah dinyalakan."
  rm -rf "$BUILD_PREV"

  STEP=done
  echo; echo "== done: $(date)"
  status done "Aplikasi diperbarui ke $(git rev-parse --short HEAD)."
}

main "$@"; exit $?
