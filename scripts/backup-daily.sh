#!/bin/bash
# Daily backup of Ngomten (systemd user timer deploy/ngomten-backup.timer, 03:17 server time):
#   - the database as a gzip dump in $BACKUP_DIR/db/ (kept 14 days);
#   - the keys: .env (SESSION_SECRET, SOCIAL_SECRETS_KEY, STORAGE_SECRETS_KEY …) and the storage
#     settings in $BACKUP_DIR/keys/ (mode 600, kept 14 days). Without them a restored database
#     cannot decrypt two-step secrets, social sessions or the bucket key;
#   - the uploads on this disk as daily snapshots in $BACKUP_DIR/uploads/<date>/ with hard links to
#     the previous snapshot (rsync --link-dest), so unchanged files cost no space (kept 7 snapshots).
#     With a bucket in charge only what is still on the disk is copied; the bucket keeps its own.
# Credentials are read from .env into a private temp file and never printed. Same disk as the app:
# this guards against deletion and bad migrations, not against losing the machine (see
# docs/ops/backups.md for the off-site step). Run by hand: scripts/backup-daily.sh
set -euo pipefail
REPO=${REPO:-$(cd "$(dirname "$0")/.." && pwd)}
BACKUP_DIR=${BACKUP_DIR:-/var/lib/ngomten/backups}
KEEP_DB_DAYS=${KEEP_DB_DAYS:-14}
KEEP_UPLOAD_SNAPSHOTS=${KEEP_UPLOAD_SNAPSHOTS:-7}
STAMP=$(date +%Y%m%d-%H%M%S)
TODAY=$(date +%Y-%m-%d)
cd "$REPO"
UPLOADS=$(grep -E '^STORAGE_LOCAL_DIR=' .env | cut -d= -f2- | tr -d '"'"'" || true)
UPLOADS=${UPLOADS:-storage/uploads}
case "$UPLOADS" in /*) ;; *) UPLOADS="$REPO/$UPLOADS" ;; esac
CNF=$(mktemp); chmod 600 "$CNF"; trap 'rm -f "$CNF"' EXIT
python3 - "$CNF" .env <<'EOF'
import sys
from urllib.parse import urlparse, unquote
url = [l.split("=", 1)[1].strip().strip("\"'") for l in open(sys.argv[2]) if l.startswith("DATABASE_URL=")][0]
u = urlparse(url)
open(sys.argv[1], "w").write(f"[client]\nuser={unquote(u.username)}\npassword={unquote(u.password or '')}\nhost={u.hostname}\nport={u.port or 3306}\n[mysql]\ndatabase={u.path.lstrip('/')}\n")
EOF
DB=$(mysql --defaults-extra-file="$CNF" -N -e 'SELECT DATABASE()')
mkdir -p "$BACKUP_DIR/db" "$BACKUP_DIR/uploads" "$BACKUP_DIR/keys"
chmod 700 "$BACKUP_DIR/keys"

echo "[backup] database $DB"
mysqldump --defaults-extra-file="$CNF" --single-transaction --routines --triggers --no-tablespaces "$DB" | gzip > "$BACKUP_DIR/db/$DB-$STAMP.sql.gz.part"
mv "$BACKUP_DIR/db/$DB-$STAMP.sql.gz.part" "$BACKUP_DIR/db/$DB-$STAMP.sql.gz"
# A dump that cannot be read back is no backup.
gzip -t "$BACKUP_DIR/db/$DB-$STAMP.sql.gz"
find "$BACKUP_DIR/db" -name "*.sql.gz" -mtime +"$KEEP_DB_DAYS" -delete

# Storage settings (Pengaturan → Penyimpanan): which bucket, its key encrypted. With a bucket in
# charge the uploads below are only what is still on this disk; the bucket keeps its own copies.
# (|| true: no such line is normal, and grep's "no match" must not stop the backup under pipefail.)
SETTINGS=$(grep -E '^STORAGE_SETTINGS_FILE=' .env | cut -d= -f2- | tr -d '"'"'" || true)
SETTINGS=${SETTINGS:-$(dirname "$UPLOADS")/storage-settings.json}
[ -f "$SETTINGS" ] && install -m 600 "$SETTINGS" "$BACKUP_DIR/storage-settings.json"

echo "[backup] keys"
tar -czf "$BACKUP_DIR/keys/keys-$STAMP.tar.gz.part" .env $( [ -f "$SETTINGS" ] && echo "$SETTINGS" ) 2>/dev/null
chmod 600 "$BACKUP_DIR/keys/keys-$STAMP.tar.gz.part" && mv "$BACKUP_DIR/keys/keys-$STAMP.tar.gz.part" "$BACKUP_DIR/keys/keys-$STAMP.tar.gz"
find "$BACKUP_DIR/keys" -name "keys-*.tar.gz" -mtime +"$KEEP_DB_DAYS" -delete

if [ ! -d "$UPLOADS" ]; then
  echo "[backup] no upload folder at $UPLOADS (bucket only?): skipped the snapshot"
  echo "[backup] done: $(ls -1 "$BACKUP_DIR/db" | wc -l) dumps, $(du -sh "$BACKUP_DIR" | cut -f1) total"
  exit 0
fi
echo "[backup] uploads $UPLOADS"
PREVIOUS=$(ls -1d "$BACKUP_DIR"/uploads/20* 2>/dev/null | sort | tail -1 || true)
TARGET="$BACKUP_DIR/uploads/$TODAY"
rsync -a --delete --exclude=.tmp/ --exclude=.chunked/ ${PREVIOUS:+--link-dest="$PREVIOUS"} "$UPLOADS/" "$TARGET.part/"
rm -rf "$TARGET"; mv "$TARGET.part" "$TARGET"
ls -1d "$BACKUP_DIR"/uploads/20* | sort | head -n -"$KEEP_UPLOAD_SNAPSHOTS" | xargs -r rm -rf

echo "[backup] done: $(ls -1 "$BACKUP_DIR/db" | wc -l) dumps, $(ls -1d "$BACKUP_DIR"/uploads/20* | wc -l) upload snapshots, $(du -sh "$BACKUP_DIR" | cut -f1) total"
