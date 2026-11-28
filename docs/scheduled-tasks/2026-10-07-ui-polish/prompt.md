Execute the following user request in /home/ubuntu/mokusocial. The user requested this prompt run once, 3 hours 30 minutes after 2026-10-06 17:15:23 UTC (2026-10-07 03:45:23 Asia/Jakarta). This is the execution, not a request to schedule another run.

Original prompt (preserve all three requirements):

"Card Live Render Preview jangan sticky karena card download tertutup, Saat Create bisa masukin identitas film/anime, Rapihkan Template carousel (ekspektasi saya seperti Canva/Figma)"

Context:
- The latest deployed editor uses a sticky Live Render Preview panel in apps/web/src/lib/components/CanvaEditor.svelte and dynamic sizing in ScaledPreview.svelte. The user now explicitly wants the preview card NOT sticky because it obscures the download card. Preserve appropriate desktop preview sizing while fixing access to downloads.
- Add film/anime identity input to the existing Create flow, following existing data models and preserving that identity through creation and editing. Inspect existing fields and flows before deciding the smallest complete implementation.
- Review and improve the existing carousel template editor toward the user's Canva/Figma expectation: a coherent visual editing workspace, clear slide navigation, usable canvas and controls. Use existing project components and conventions, and read the applicable UI skills and repository instructions.
- There are substantial existing uncommitted changes for Reels Card; preserve them and unrelated files. Read docs/validation/reels-timed-card-template.md for prior work. Do not commit or push unless separately authorized.
- Implement and validate the changes. Write a concise Indonesian report of changes, tests, limitations, and deployment status to the final response, saved by the runner as result.md.
- The live web service runs from apps/web/build on port 3005. NEVER overwrite that build while the service is running. Use MOKUSOCIAL_BUILD_DIR with a separate /tmp output for validation. The previous deployment approval covered the previous release; prepare this new work and report its deployment status without assuming new production deployment approval.
- Follow the configured approval and sandbox mechanisms. Do not disable them or expose credentials. Do not send messages through external services.
