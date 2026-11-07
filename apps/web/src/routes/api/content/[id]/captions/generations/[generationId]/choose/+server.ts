import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { chooseGenerationVariant, GenerationChoiceError, loadGeneration } from "$lib/server/caption-generations";
import { contentEngine } from "@mokusocial/content-engine";
import { currentCaptionId } from "$lib/server/agent-api";
import { actorDetails, actorOf } from "$lib/server/actor";

/**
 * POST { index } — "Pakai yang ini": the option becomes the content's current caption (a new
 * version); headline and copyright follow to designs that still show a placeholder. Choosing
 * another option of the same run later adds one more version.
 */
export const POST: RequestHandler = async ({ params, locals, request, url }) => {
  const { user, workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const content = await contentInWorkspace(params.id, workspace.id);
  const row = await loadGeneration(params.id, params.generationId);
  if (!row) return json({ error: "Pembuatan caption ini tidak ditemukan." }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  try {
    // keepUnverified: the person ticked "Ikutkan kalimat yang belum terverifikasi" on the option.
    const previous = await currentCaptionId(content.id);
    const caption = await chooseGenerationVariant({ row, index: Number(body?.index), userId: user.id, content, keepUnverified: body?.keepUnverified === true });
    const actor = actorOf(locals);
    await contentEngine.logAudit("caption.option_applied", "content", content.id, actor.userId, { jobId: row.id, option: Number(body?.index) + 1, before: { captionId: previous }, after: { captionId: caption.id }, ...actorDetails(actor) })
      .catch((cause) => console.warn("[captions] choice not audited:", cause));
    return json({ caption }, { status: 201 });
  } catch (error) {
    if (error instanceof GenerationChoiceError) return json({ error: error.message }, { status: error.status });
    console.error("[captions] choosing an option failed:", error instanceof Error ? error.message : error);
    return json({ error: "Caption gagal dipakai. Coba lagi." }, { status: 500 });
  }
};
