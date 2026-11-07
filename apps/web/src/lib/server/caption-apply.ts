import { json } from "@sveltejs/kit";
import { contentEngine } from "@mokusocial/content-engine";
import { chooseGenerationVariant, GenerationChoiceError, type GenerationRow as CaptionGenerationRow } from "./caption-generations";
import { actorDetails, actorOf } from "./actor";
import { currentCaptionId } from "./agent-api";

/**
 * Applies option n (counted from 1) of a caption run: it becomes the content's current caption,
 * and headline/copyright follow to designs that still show a placeholder (as "Pakai yang ini").
 * Audited with the caption it replaced.
 */
export async function applyCaptionOption(input: { content: { id: string; title: string | null; context: string | null; sourceText: string | null }; row: CaptionGenerationRow | null; n: string; locals: App.Locals; body: Record<string, unknown> }) {
  if (!input.row) return json({ error: "NotFound", message: "Belum ada job caption dengan pilihan untuk konten ini. Mulai dengan POST /api/content/<id>/caption-jobs." }, { status: 404 });
  const n = Number(input.n);
  if (!Number.isInteger(n) || n < 1) return json({ error: "BadRequest", message: "Nomor pilihan dimulai dari 1." }, { status: 400 });
  const actor = actorOf(input.locals);
  try {
    const previous = await currentCaptionId(input.content.id);
    const caption = await chooseGenerationVariant({ row: input.row, index: n - 1, userId: actor.userId, content: input.content, keepUnverified: input.body?.keepUnverified === true });
    await contentEngine.logAudit("caption.option_applied", "content", input.content.id, actor.userId, { jobId: input.row.id, option: n, before: { captionId: previous }, after: { captionId: (caption as any)?.id ?? null }, ...actorDetails(actor) });
    return json({ caption }, { status: 201 });
  } catch (error) {
    if (error instanceof GenerationChoiceError) return json({ error: "Conflict", message: error.message }, { status: error.status });
    throw error;
  }
}
