import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { captionInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { db, schema, getAiConfig } from "@ngomten/database";
import { workspaceCaptionProfile, workspaceCaptionRules } from "@ngomten/content-engine";
import { CaptionRewriteError, captionFromStored, contentTypeFromMetadata, isRewritablePart, sanitizeStructuredCaption } from "@ngomten/caption-engine";
import { sourcePostFromMetadata } from "@ngomten/shared/src/source-post";
import { eq } from "drizzle-orm";
import { captionChatFor, rewritePartWithProfile } from "$lib/server/caption-rewrite";
import { workspaceBrand } from "@ngomten/content-engine";

/**
 * POST { part, preset?, instruction?, draft? } — "Tulis ulang bagian ini": new text for one part
 * (Judul, Pembuka, Isi or Ajakan) from one short AI call, with the rest of the caption (the
 * editor's unsaved draft when sent) as context. Answers { text }; nothing is saved.
 */
export const POST: RequestHandler = async ({ params, locals, request, url }) => {
  const { user, workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const existing = await captionInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => ({}));
  if (!isRewritablePart(body?.part)) return json({ error: "Bagian ini tidak bisa ditulis ulang oleh AI." }, { status: 400 });
  const limited = aiAssistLimited("caption-rewrite", user.id);
  if (limited) return json({ error: limited }, { status: 429 });

  const base = captionFromStored(existing.structuredContent, existing.renderedContent);
  const caption = body?.draft && typeof body.draft === "object" ? sanitizeStructuredCaption(body.draft, base) : base;
  const { profile } = await workspaceCaptionProfile(workspace.id);
  // The workspace's rules for the content's type (examples, bans) and the imported post's date.
  const { rules } = await workspaceCaptionRules(workspace.id);
  const metadataRows = await db.select({ key: schema.contentMetadata.key, value: schema.contentMetadata.value, createdAt: schema.contentMetadata.createdAt })
    .from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, existing.contentId));
  try {
    const text = await rewritePartWithProfile({
    topic: (await workspaceBrand(workspace.id)).topic,
      caption, part: body.part, preset: body.preset, instruction: body.instruction, profile,
      rules, type: contentTypeFromMetadata(metadataRows), postCreatedAt: sourcePostFromMetadata(metadataRows)?.createdAt ?? null,
    }, captionChatFor(await getAiConfig()));
    return json({ part: body.part, text });
  } catch (error) {
    if (error instanceof CaptionRewriteError) return json({ error: error.message }, { status: 502 });
    console.error("[captions] rewrite failed:", error instanceof Error ? error.message : error);
    return json({ error: "Bagian ini belum bisa ditulis ulang. Coba lagi." }, { status: 500 });
  }
};
