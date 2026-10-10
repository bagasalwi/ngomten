#!/bin/bash
# Builds to build-preview/ and serves it on 127.0.0.1:3006 so UI changes can be reviewed next to production (3005).
cd ~/mokusocial/apps/web && MOKUSOCIAL_BUILD_DIR=build-preview ~/.bun/bin/bun run build >/tmp/preview-build.log 2>&1 || { tail -5 /tmp/preview-build.log; exit 1; }
pkill -f "build-preview/index.js" 2>/dev/null; sleep 0.5
cd ~/mokusocial && (PORT=3006 HOST=127.0.0.1 ORIGIN=http://127.0.0.1:3006 nohup ~/.bun/bin/bun --env-file=.env apps/web/build-preview/index.js >/tmp/preview.log 2>&1 &)
timeout 60 bash -c 'until curl -sf -o /dev/null http://127.0.0.1:3006/login; do sleep 1; done' && echo "preview up on 3006"
