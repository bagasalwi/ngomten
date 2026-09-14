#!/usr/bin/env bash
# Daily database backups and weekly media backups for Mokultur services.
# These backups share the application volume, so an offsite copy is still required.
set -euo pipefail

DEST="${BACKUP_DIR:-/var/backups/mokultur}"
DB_KEEP_DAYS="${DB_KEEP_DAYS:-14}"
MEDIA_KEEP_DAYS="${MEDIA_KEEP_DAYS:-30}"
DATABASES=(mokultur seputarotaku mokusocial)
MEDIA_SOURCES=(
  "mokultur:/var/www/mokultur-elysia/storage"
  "mokusocial:/var/lib/mokusocial/uploads"
)
STAMP="$(date +%Y%m%d-%H%M%S)"

mkdir -p "$DEST/db" "$DEST/media"

for db in "${DATABASES[@]}"; do
  target="$DEST/db/${db}-${STAMP}.sql.gz"
  mysqldump --single-transaction --quick --routines --events \
    --default-character-set=utf8mb4 "$db" | gzip -c > "$target.part"
  gzip -t "$target.part"
  mv "$target.part" "$target"
  echo "db $db -> $target ($(du -h "$target" | cut -f1))"
done

for source in "${MEDIA_SOURCES[@]}"; do
  label="${source%%:*}"
  media_dir="${source#*:}"
  seed_file="$DEST/media/.seeded-${label}"
  if [ "$(date +%u)" = "7" ] || [ ! -e "$seed_file" ]; then
    target="$DEST/media/${label}-storage-${STAMP}.tar.gz"
    tar -czf "$target.part" -C "$(dirname "$media_dir")" "$(basename "$media_dir")"
    mv "$target.part" "$target"
    touch "$seed_file"
    echo "media $label -> $target ($(du -h "$target" | cut -f1))"
  fi
done

find "$DEST/db" -name '*.sql.gz' -mtime "+$DB_KEEP_DAYS" -delete
find "$DEST/media" -name '*.tar.gz' -mtime "+$MEDIA_KEEP_DAYS" -delete
find "$DEST" -name '*.part' -mtime +1 -delete

echo "done; $(du -sh "$DEST" | cut -f1) total"
