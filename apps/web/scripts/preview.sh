#!/bin/bash
# Builds to build-preview/ and serves it on 127.0.0.1:3006 so UI changes can be reviewed next to production (3005).
# With ~/mokusocial/.env.preview (separate database + storage) it also runs a preview worker, so jobs
# (imports, transcription, lyrics, renders) can be exercised without touching production data.
# Without it, the preview web server reads the production .env and no worker is started.
ENV_FILE=.env; [ -f ~/mokusocial/.env.preview ] && ENV_FILE=.env.preview
cd ~/mokusocial/apps/web && MOKUSOCIAL_BUILD_DIR=build-preview ~/.bun/bin/bun run build >/tmp/preview-build.log 2>&1 || { tail -5 /tmp/preview-build.log; exit 1; }
# Stop the previous preview: the SvelteKit server ignores SIGTERM while connections stay open,
# so escalate to SIGKILL (otherwise every rebuild leaves an orphan holding memory).
for pattern in "[b]uild-preview/index.js" "[p]review-worker-marker"; do
  pkill -f "$pattern" 2>/dev/null; for _ in 1 2 3 4 5 6; do pgrep -f "$pattern" >/dev/null || break; sleep 0.5; done; pkill -9 -f "$pattern" 2>/dev/null
done
cd ~/mokusocial && (PORT=3006 HOST=127.0.0.1 ORIGIN=http://127.0.0.1:3006 nohup ~/.bun/bin/bun --env-file=$ENV_FILE apps/web/build-preview/index.js >/tmp/preview.log 2>&1 &)
if [ "$ENV_FILE" = .env.preview ]; then
  (nohup ~/.bun/bin/bun --env-file=.env.preview apps/worker/src/index.ts preview-worker-marker >/tmp/preview-worker.log 2>&1 &)
fi
timeout 60 bash -c 'until curl -sf -o /dev/null http://127.0.0.1:3006/login; do sleep 1; done' && echo "preview up on 3006 (env: $ENV_FILE)"
# Server-render every main page and editor once per template; a failure here means do not deploy.
cd ~/mokusocial/apps/web && ~/.bun/bin/bun --env-file=../../$ENV_FILE scripts/smoke.ts || echo "SMOKE FAILED: fix before deploying"
