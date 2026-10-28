import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { captionInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { applyCaptionEdit, captionFromStored } from "@mokusocial/caption-engine";
import { eq } from "drizzle-orm";

/**
 * PATCH { structuredContent?, renderedContent? } — saves an edited caption. Parts are merged over
 * the stored caption and the text is rendered from them; a whole text is read back into parts.
 * rendered_content and structured_content always describe the same caption.
 */
export const PATCH: RequestHandler = async ({ params, request, locals }) => {
  const existing = await captionInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Data caption tidak valid." }, { status: 400 });

  // A caption stored without parts (or with parts older than its text) is read from its text.
  const base = captionFromStored(existing.structuredContent, existing.renderedContent);
  const result = applyCaptionEdit(body, base);
  if ("error" in result) return json({ error: result.error }, { status: 400 });

  try {
    await db
      .update(schema.captions)
      .set({ renderedContent: result.caption.renderedCaption, structuredContent: result.caption as unknown as Record<string, any> })
      .where(eq(schema.captions.id, params.id));
    const [updated] = await db.select().from(schema.captions).where(eq(schema.captions.id, params.id));
    return json({ caption: updated ?? { ...existing, renderedContent: result.caption.renderedCaption, structuredContent: result.caption } });
  } catch (error) {
    console.error("[captions] save failed:", error instanceof Error ? error.message : error);
    return json({ error: "Caption gagal disimpan. Coba lagi." }, { status: 500 });
  }
};
