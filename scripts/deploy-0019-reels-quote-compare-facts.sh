#!/bin/bash
# Deploy Reels Quote, Compare and Facts (migration 0019, insert-only) to production.
# Run as the ubuntu user (works before the branch is merged):
#   git -C ~/mokusocial show feat/reels-quote-compare-facts:scripts/deploy-0019-reels-quote-compare-facts.sh | bash
# Credentials are read from the env file into a private temp file and never printed.
# CHECK_ONLY=1 runs the pre-checks only; VERIFY_ONLY=1 only the post-migration checks of step 7;
# ENV_FILE picks another env file (e.g. .env.preview); REPO another checkout (default ~/mokusocial).
#
# Rollback (prints the commit to return to at the start):
#   systemctl --user stop mokusocial-web mokusocial-worker
#   either restore the backup:   gunzip -c backups/mokusocial-before-0019-<stamp>.sql.gz | mysql mokusocial
#   or run the rollback SQL in the header of packages/database/drizzle/0019_reels_quote_compare_facts.sql
#   git reset --hard <previous commit>; (cd apps/web && bun run build)
#   systemctl --user start mokusocial-web mokusocial-worker
set -euo pipefail
cd "${REPO:-$HOME/mokusocial}"
BUN=~/.bun/bin/bun
STAMP=$(date +%Y%m%d-%H%M%S)
ENV_FILE=${ENV_FILE:-.env}
BRANCH=feat/reels-quote-compare-facts
IDS="'tmpl_reels_quote','tmpl_reels_compare','tmpl_reels_facts'"
SLUGS="'reels-quote','reels-compare','reels-facts'"
CNF=$(mktemp); chmod 600 "$CNF"; trap 'rm -f "$CNF"' EXIT
python3 - "$CNF" "$ENV_FILE" <<'EOF'
import sys
from urllib.parse import urlparse, unquote
url = [l.split("=", 1)[1].strip().strip("\"'") for l in open(sys.argv[2]) if l.startswith("DATABASE_URL=")][0]
u = urlparse(url)
open(sys.argv[1], "w").write(f"[client]\nuser={unquote(u.username)}\npassword={unquote(u.password or '')}\nhost={u.hostname}\nport={u.port or 3306}\ndefault-character-set=utf8mb4\n[mysql]\ndatabase={u.path.lstrip('/')}\n")
EOF
q() { mysql --defaults-extra-file="$CNF" -N -e "$1"; }
verify_0019() {
  [ "$(q "SELECT COUNT(*) FROM templates WHERE id IN ($IDS) AND is_active=1 AND type='video' AND renderer='html' AND JSON_VALUE(default_config,'$.layoutStyle')=slug")" = 3 ] || { echo "The three reels templates are not all in the bank. Stop."; exit 1; }
  [ "$(q "SELECT COUNT(*) FROM workspace_templates WHERE workspace_id='ws_mokultur' AND template_id IN ($IDS) AND is_enabled=1 AND display_name LIKE 'Mokultur Reels · %'")" = 3 ] || { echo "The reels templates are not all enabled for Mokultur. Stop."; exit 1; }
  [ "$(q "SELECT COUNT(*) FROM workspace_templates WHERE template_id IN ($IDS) AND workspace_id<>'ws_mokultur'")" = 0 ] || { echo "Another workspace got a reels template row. Stop."; exit 1; }
  echo "   reels templates in the bank and enabled for Mokultur:"
  q "SELECT CONCAT('   ', t.id, ': ', t.name, ' / Mokultur: ', wt.display_name) FROM templates t JOIN workspace_templates wt ON wt.template_id=t.id AND wt.workspace_id='ws_mokultur' WHERE t.id IN ($IDS) ORDER BY t.id"
}
if [ "${VERIFY_ONLY:-0}" = 1 ]; then verify_0019; exit 0; fi
COUNTS="SELECT CONCAT_WS('/',(SELECT COUNT(*) FROM contents),(SELECT COUNT(*) FROM content_outputs),(SELECT COUNT(*) FROM media_assets),(SELECT COUNT(*) FROM captions),(SELECT COUNT(*) FROM users),(SELECT COUNT(*) FROM workspaces))"
# Rows that must stay byte-identical: every template and workspace template that existed before
# (GROUP_CONCAT is lifted past its 1024-byte default so the hash covers every row).
FINGERPRINT="SET SESSION group_concat_max_len=16777216; SELECT CONCAT_WS('/',(SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|',id,name,slug,version,is_active,default_config) ORDER BY id SEPARATOR '#'),256) FROM templates WHERE id NOT IN ($IDS)),(SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|',workspace_id,template_id,is_enabled,sort,COALESCE(display_name,''),default_config) ORDER BY workspace_id,template_id SEPARATOR '#'),256) FROM workspace_templates WHERE template_id NOT IN ($IDS)))"

echo "1/9 Pre-checks"
PREVIOUS=$(git rev-parse HEAD)
echo "   current commit (rollback target): $PREVIOUS"
[ "$(q "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='workspace_templates' AND column_name='display_name'")" = 1 ] || { echo "workspace_templates.display_name missing: apply 0017 first. Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM templates WHERE id='tmpl_music_now_playing'")" = 1 ] || { echo "Music layouts missing: apply 0018 first. Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM templates WHERE id IN ($IDS)")" = 0 ] || { echo "Reels templates already exist: 0019 was applied before (VERIFY_ONLY=1 checks it). Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM templates WHERE slug IN ($SLUGS)")" = 0 ] || { echo "A template already uses a reels template slug. Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM workspaces WHERE id='ws_mokultur'")" = 1 ] || { echo "Workspace ws_mokultur not found. Stop."; exit 1; }
git rev-parse --verify -q "$BRANCH" > /dev/null || { echo "Branch $BRANCH not found. Stop."; exit 1; }
git merge-base --is-ancestor HEAD "$BRANCH" || { echo "The current commit is not an ancestor of $BRANCH (main moved on?). Rebase the branch first. Stop."; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Uncommitted changes in the checkout. Stop."; exit 1; }
git show "$BRANCH:packages/database/drizzle/0019_reels_quote_compare_facts.sql" > /dev/null || { echo "0019 migration missing on $BRANCH. Stop."; exit 1; }
BEFORE=$(q "$COUNTS")
PRINT_BEFORE=$(q "$FINGERPRINT")
TEMPLATES_BEFORE=$(q "SELECT COUNT(*) FROM templates")
echo "   contents/outputs/assets/captions/users/workspaces before: $BEFORE; templates: $TEMPLATES_BEFORE"
[ "${CHECK_ONLY:-0}" = 1 ] && { echo "Pre-checks passed (CHECK_ONLY)."; exit 0; }
[ "$ENV_FILE" = .env ] || { echo "Refusing to deploy with ENV_FILE=$ENV_FILE."; exit 1; }

echo "2/9 Stop services"
systemctl --user stop mokusocial-web mokusocial-worker

echo "3/9 Backup"
mkdir -p backups
mysqldump --defaults-extra-file="$CNF" --single-transaction --routines --triggers --no-tablespaces "$(q 'SELECT DATABASE()')" | gzip > "backups/mokusocial-before-0019-$STAMP.sql.gz"
ls -la "backups/mokusocial-before-0019-$STAMP.sql.gz"

echo "4/9 Merge code"
git merge --ff-only "$BRANCH"

echo "5/9 Dependencies"
$BUN install --frozen-lockfile

echo "6/9 Apply migration 0019"
mysql --defaults-extra-file="$CNF" < packages/database/drizzle/0019_reels_quote_compare_facts.sql

echo "7/9 Verify"
AFTER=$(q "$COUNTS")
echo "   contents/outputs/assets/captions/users/workspaces after:  $AFTER"
[ "$BEFORE" = "$AFTER" ] || { echo "Row counts changed. Investigate before starting services."; exit 1; }
[ "$(q "$FINGERPRINT")" = "$PRINT_BEFORE" ] || { echo "Existing templates or workspace templates changed. Investigate before starting services."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM templates")" = "$((TEMPLATES_BEFORE + 3))" ] || { echo "Expected exactly three new templates. Stop."; exit 1; }
verify_0019

echo "8/9 Build and start"
(cd apps/web && $BUN run build > /tmp/mokusocial-build-$STAMP.log 2>&1) || { tail -20 /tmp/mokusocial-build-$STAMP.log; exit 1; }
systemctl --user start mokusocial-web mokusocial-worker
timeout 60 bash -c 'until curl -sf -o /dev/null http://127.0.0.1:3005/login; do sleep 1; done'

echo "9/9 Smoke"
(cd apps/web && SMOKE_URL=http://127.0.0.1:3005 $BUN --env-file=../../.env scripts/smoke.ts)
echo "Done. Backup: backups/mokusocial-before-0019-$STAMP.sql.gz; previous commit: $PREVIOUS"
