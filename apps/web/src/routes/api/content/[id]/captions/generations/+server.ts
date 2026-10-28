import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { startCaptionGeneration } from "$lib/server/caption-generations";

/**
 * POST { context, trigger, editorialPrimary, style: { tones, length, notes }, verifiedFacts? } —
 * "Buat 3 pilihan": stores the inputs and queues the worker (web research and one AI call that
 * writes three options). Answers at once (202) with the run to poll at ./[generationId]; a run
 * already open for this content is returned instead of starting a second one.
 */
export const POST: RequestHandler = async ({ params, locals, request, url }) => {
  const { user, workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await contentInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => ({}));
  const limited = aiAssistLimited("caption-variants", user.id);
  if (limited) return json({ error: limited }, { status: 429 });
  try {
    const { generation, created } = await startCaptionGeneration({ contentId: params.id, workspaceId: workspace.id, userId: user.id, body });
    return json({ generation, created }, { status: 202 });
  } catch (error) {
    console.error("[captions] generation could not be queued:", error instanceof Error ? error.message : error);
    return json({ error: "Pembuatan caption belum bisa dimulai. Coba lagi." }, { status: 500 });
  }
};
