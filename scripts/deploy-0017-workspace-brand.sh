#!/bin/bash
# Deploy phase 3 (workspace brand, caption profiles, template bank; migration 0017) to production.
# Run as the ubuntu user (works before the branch is merged):
#   git -C ~/mokusocial show feat/workspace-brand:scripts/deploy-0017-workspace-brand.sh | bash
# Credentials are read from ~/mokusocial/.env into a private temp file and never printed.
# CHECK_ONLY=1 runs the pre-checks only; VERIFY_ONLY=1 only the post-migration checks of step 7;
# ENV_FILE picks another env file (e.g. .env.preview); REPO another checkout (default ~/mokusocial).
#
# Rollback (prints the commit to return to at the start):
#   systemctl --user stop mokusocial-web mokusocial-worker
#   either restore the backup:   gunzip -c backups/mokusocial-before-0017-<stamp>.sql.gz | mysql mokusocial
#   or run the rollback SQL in the header of packages/database/drizzle/0017_workspace_brand.sql
#   git reset --hard <previous commit>; (cd apps/web && bun run build)
#   systemctl --user start mokusocial-web mokusocial-worker
set -euo pipefail
cd "${REPO:-$HOME/mokusocial}"
BUN=~/.bun/bin/bun
STAMP=$(date +%Y%m%d-%H%M%S)
ENV_FILE=${ENV_FILE:-.env}
BRANCH=feat/workspace-brand
# sha256 of the caption system prompt the code sent when ai_config has no custom prompt
# (DEFAULT_MOKULTUR_SYSTEM_PROMPT, recorded in tests/fixtures/mokultur_caption_prompt_baseline.json).
DEFAULT_PROMPT_SHA=5f4041c7c47b189a8e1cb21460bf2fa472913c5bfa794eedcf59082e9e80d6e2
CNF=$(mktemp); chmod 600 "$CNF"; trap 'rm -f "$CNF"' EXIT
python3 - "$CNF" "$ENV_FILE" <<'EOF'
import sys
from urllib.parse import urlparse, unquote
url = [l.split("=", 1)[1].strip().strip("\"'") for l in open(sys.argv[2]) if l.startswith("DATABASE_URL=")][0]
u = urlparse(url)
open(sys.argv[1], "w").write(f"[client]\nuser={unquote(u.username)}\npassword={unquote(u.password or '')}\nhost={u.hostname}\nport={u.port or 3306}\ndefault-character-set=utf8mb4\n[mysql]\ndatabase={u.path.lstrip('/')}\n")
EOF
q() { mysql --defaults-extra-file="$CNF" -N -e "$1"; }
# The prompt production sends today: ai_config.systemPrompt when a non-empty string, else the code default.
# (0017 does not touch app_settings, so this reads the same before and after the migration.)
expected_prompt_sha() {
  q "SELECT COALESCE((SELECT IF(JSON_TYPE(JSON_EXTRACT(value,'$.systemPrompt'))='STRING' AND JSON_UNQUOTE(JSON_EXTRACT(value,'$.systemPrompt'))<>'', SHA2(JSON_UNQUOTE(JSON_EXTRACT(value,'$.systemPrompt')),256), NULL) FROM app_settings WHERE \`key\`='ai_config'), '$DEFAULT_PROMPT_SHA')"
}
verify_0017() {
  [ "$(q "SELECT CONCAT_WS('|', JSON_VALUE(brand,'$.primaryLogoUrl'), JSON_VALUE(brand,'$.secondaryLogoUrl'), JSON_VALUE(brand,'$.instagram'), JSON_VALUE(brand,'$.watermark')) FROM workspaces WHERE id='ws_mokultur'")" = "/logos/logo-mokultur.png|/logos/logo-ngobrolin.png|@mokultur|MOKULTUR" ] || { echo "Mokultur brand not set. Stop."; exit 1; }
  [ "$(q "SELECT CONCAT_WS('|', SHA2(system_prompt,256), format_instruction, style_instruction, footer_instruction, \`trigger\`, disclaimer, is_active) FROM caption_profiles WHERE id='cap_prof_mokultur'")" = "$(expected_prompt_sha)||||MOKULTUR CAPTION|This content is for informational and entertainment purposes only.|1" ] || { echo "Mokultur caption profile does not hold today's prompt. Stop."; exit 1; }
  [ "$(q "SELECT COUNT(*) FROM caption_profiles WHERE workspace_id='ws_mokultur' AND is_active=1")" = 1 ] || { echo "Mokultur should have exactly one active caption profile. Stop."; exit 1; }
  [ "$(q "SELECT COUNT(*) FROM templates t JOIN workspace_templates wt ON wt.template_id=t.id AND wt.workspace_id='ws_mokultur' AND wt.is_enabled=1")" = "$(q "SELECT COUNT(*) FROM templates")" ] || { echo "Some bank templates are not enabled for Mokultur. Stop."; exit 1; }
  echo "   Mokultur brand, caption prompt ($(expected_prompt_sha)) and templates OK"
  q "SELECT CONCAT('   ', t.id, ': ', t.name, ' / Mokultur: ', COALESCE(wt.display_name, t.name)) FROM templates t JOIN workspace_templates wt ON wt.template_id=t.id AND wt.workspace_id='ws_mokultur' ORDER BY t.id"
}
if [ "${VERIFY_ONLY:-0}" = 1 ]; then verify_0017; exit 0; fi
COUNTS="SELECT CONCAT_WS('/',(SELECT COUNT(*) FROM contents),(SELECT COUNT(*) FROM content_outputs),(SELECT COUNT(*) FROM media_assets),(SELECT COUNT(*) FROM captions),(SELECT COUNT(*) FROM users),(SELECT COUNT(*) FROM workspaces))"

echo "1/9 Pre-checks"
PREVIOUS=$(git rev-parse HEAD)
echo "   current commit (rollback target): $PREVIOUS"
[ "$(q "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='workspace_templates'")" = 1 ] || { echo "workspace_templates missing: apply 0016 first. Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='workspaces' AND column_name='brand'")" = 0 ] || { echo "workspaces.brand already exists: 0017 was applied before. Stop."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM workspaces WHERE id='ws_mokultur'")" = 1 ] || { echo "Workspace ws_mokultur not found. Stop."; exit 1; }
git rev-parse --verify -q "$BRANCH" > /dev/null || { echo "Branch $BRANCH not found. Stop."; exit 1; }
git merge-base --is-ancestor HEAD "$BRANCH" || { echo "The current commit is not an ancestor of $BRANCH (main moved on?). Rebase the branch first. Stop."; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Uncommitted changes in the checkout. Stop."; exit 1; }
EXPECTED_PROMPT_SHA=$(expected_prompt_sha)
echo "   caption prompt in use: $([ "$EXPECTED_PROMPT_SHA" = "$DEFAULT_PROMPT_SHA" ] && echo 'code default' || echo 'ai_config.systemPrompt') ($EXPECTED_PROMPT_SHA)"
TEMPLATES_BEFORE=$(q "SELECT COUNT(*) FROM templates")
BEFORE=$(q "$COUNTS")
echo "   contents/outputs/assets/captions/users/workspaces before: $BEFORE; templates: $TEMPLATES_BEFORE"
[ "${CHECK_ONLY:-0}" = 1 ] && { echo "Pre-checks passed (CHECK_ONLY)."; exit 0; }
[ "$ENV_FILE" = .env ] || { echo "Refusing to deploy with ENV_FILE=$ENV_FILE."; exit 1; }

echo "2/9 Stop services"
systemctl --user stop mokusocial-web mokusocial-worker

echo "3/9 Backup"
mysqldump --defaults-extra-file="$CNF" --single-transaction --routines --triggers --no-tablespaces "$(q 'SELECT DATABASE()')" | gzip > "backups/mokusocial-before-0017-$STAMP.sql.gz"
ls -la "backups/mokusocial-before-0017-$STAMP.sql.gz"

echo "4/9 Merge code"
git merge --ff-only "$BRANCH"

echo "5/9 Dependencies (content-engine now depends on caption-engine, a workspace package)"
$BUN install --frozen-lockfile

echo "6/9 Apply migration 0017"
mysql --defaults-extra-file="$CNF" < packages/database/drizzle/0017_workspace_brand.sql

echo "7/9 Verify"
AFTER=$(q "$COUNTS")
echo "   contents/outputs/assets/captions/users/workspaces after:  $AFTER"
[ "$BEFORE" = "$AFTER" ] || { echo "Row counts changed. Investigate before starting services."; exit 1; }
[ "$(q "SELECT COUNT(*) FROM templates")" -ge "$TEMPLATES_BEFORE" ] || { echo "Templates disappeared. Stop."; exit 1; }
verify_0017

echo "8/9 Build and start"
(cd apps/web && $BUN run build > /tmp/mokusocial-build-$STAMP.log 2>&1) || { tail -20 /tmp/mokusocial-build-$STAMP.log; exit 1; }
systemctl --user start mokusocial-web mokusocial-worker
timeout 60 bash -c 'until curl -sf -o /dev/null http://127.0.0.1:3005/login; do sleep 1; done'

echo "9/9 Smoke"
(cd apps/web && SMOKE_URL=http://127.0.0.1:3005 $BUN --env-file=../../.env scripts/smoke.ts)
echo "Done. Backup: backups/mokusocial-before-0017-$STAMP.sql.gz; previous commit: $PREVIOUS"
