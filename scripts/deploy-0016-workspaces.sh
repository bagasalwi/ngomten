#!/bin/bash
# Deploy phase 2 (workspaces, migration 0016) to production.
# Run as the ubuntu user (works before the branch is merged):
#   git -C ~/mokusocial show feat/workspaces:scripts/deploy-0016-workspaces.sh | bash
# Credentials are read from ~/mokusocial/.env into a private temp file and never printed.
# CHECK_ONLY=1 runs the pre-checks only; ENV_FILE picks another env file (e.g. .env.preview).
set -euo pipefail
cd ~/mokusocial
BUN=~/.bun/bin/bun
STAMP=$(date +%Y%m%d-%H%M%S)
ENV_FILE=${ENV_FILE:-.env}
CNF=$(mktemp); chmod 600 "$CNF"; trap 'rm -f "$CNF"' EXIT
python3 - "$CNF" "$ENV_FILE" <<'EOF'
import sys
from urllib.parse import urlparse, unquote
url = [l.split("=", 1)[1].strip().strip("\"'") for l in open(sys.argv[2]) if l.startswith("DATABASE_URL=")][0]
u = urlparse(url)
open(sys.argv[1], "w").write(f"[client]\nuser={unquote(u.username)}\npassword={unquote(u.password or '')}\nhost={u.hostname}\nport={u.port or 3306}\n[mysql]\ndatabase={u.path.lstrip('/')}\n")
EOF
q() { mysql --defaults-extra-file="$CNF" -N -e "$1"; }

echo "1/8 Pre-checks"
[ "$(q "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='workspaces'")" = 0 ] || { echo "workspaces table already exists: 0016 was applied before. Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND index_name IN ('contents_source_key_unique','caption_profiles_slug_unique')")" -ge 2 ] || { echo "Expected unique indexes not found. Stop."; exit 1; }
git merge-base --is-ancestor HEAD feat/workspaces || { echo "main is not an ancestor of feat/workspaces. Stop."; exit 1; }
BEFORE=$(q "SELECT CONCAT((SELECT COUNT(*) FROM contents),'/',(SELECT COUNT(*) FROM content_outputs),'/',(SELECT COUNT(*) FROM media_assets),'/',(SELECT COUNT(*) FROM users))")
echo "   contents/outputs/assets/users before: $BEFORE"
[ "${CHECK_ONLY:-0}" = 1 ] && { echo "Pre-checks passed (CHECK_ONLY)."; exit 0; }
[ "$ENV_FILE" = .env ] || { echo "Refusing to deploy with ENV_FILE=$ENV_FILE."; exit 1; }

echo "2/8 Stop services"
systemctl --user stop mokusocial-web mokusocial-worker

echo "3/8 Backup"
mysqldump --defaults-extra-file="$CNF" --single-transaction --routines --triggers --no-tablespaces "$(q 'SELECT DATABASE()')" | gzip > "backups/mokusocial-before-0016-$STAMP.sql.gz"
ls -la "backups/mokusocial-before-0016-$STAMP.sql.gz"

echo "4/8 Merge code"
git merge --ff-only feat/workspaces

echo "5/8 Apply migration 0016"
mysql --defaults-extra-file="$CNF" < packages/database/drizzle/0016_workspaces.sql

echo "6/8 Verify"
AFTER=$(q "SELECT CONCAT((SELECT COUNT(*) FROM contents),'/',(SELECT COUNT(*) FROM content_outputs),'/',(SELECT COUNT(*) FROM media_assets),'/',(SELECT COUNT(*) FROM users))")
echo "   contents/outputs/assets/users after:  $AFTER"
[ "$BEFORE" = "$AFTER" ] || { echo "Row counts changed. Investigate before starting services."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM contents WHERE workspace_id<>'ws_mokultur'")" = 0 ] || { echo "Contents outside Mokultur. Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM workspace_members")" = "$(q "SELECT COUNT(*) FROM users")" ] || { echo "Membership count mismatch. Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM workspace_templates")" = "$(q "SELECT COUNT(*) FROM templates")" ] || { echo "Template defaults mismatch. Stop."; exit 1; }
q "SELECT role, COUNT(*) FROM workspace_members GROUP BY role"

echo "7/8 Build and start"
(cd apps/web && $BUN run build > /tmp/mokusocial-build-$STAMP.log 2>&1) || { tail -20 /tmp/mokusocial-build-$STAMP.log; exit 1; }
systemctl --user start mokusocial-web mokusocial-worker
timeout 60 bash -c 'until curl -sf -o /dev/null http://127.0.0.1:3005/login; do sleep 1; done'

echo "8/8 Smoke"
(cd apps/web && SMOKE_URL=http://127.0.0.1:3005 $BUN --env-file=../../.env scripts/smoke.ts)
echo "Done. Backup: backups/mokusocial-before-0016-$STAMP.sql.gz"
