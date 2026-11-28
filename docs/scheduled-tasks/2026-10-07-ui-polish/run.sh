#!/usr/bin/env bash
set -euo pipefail
cd /home/ubuntu/mokusocial
task_dir=/home/ubuntu/mokusocial/docs/scheduled-tasks/2026-10-07-ui-polish
date -u '+Started: %Y-%m-%d %H:%M:%S UTC' > "$task_dir/status.txt"
set +e
/home/ubuntu/.local/bin/codex exec --approve-for-me -C /home/ubuntu/mokusocial --color never -o "$task_dir/result.md" - < "$task_dir/prompt.md" > "$task_dir/execution.log" 2>&1
task_exit=$?
set -e
date -u '+Finished: %Y-%m-%d %H:%M:%S UTC' >> "$task_dir/status.txt"
printf 'Exit code: %s\n' "$task_exit" >> "$task_dir/status.txt"
exit "$task_exit"
