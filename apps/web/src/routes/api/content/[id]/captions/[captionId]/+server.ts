import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { newCaptionVersion } from "$lib/server/agent-api";
import { actorOf } from "$lib/server/actor";

async function captionOf(contentId: string, captionId: string) {
  const [caption] = await db.select().from(schema.captions).where(and(eq(schema.captions.id, captionId), eq(schema.captions.contentId, contentId))).limit(1);
  if (!caption) throw error(404, { error: "NotFound", message: "Caption tidak ditemukan di konten ini." } as App.Error);
  return caption;
}

export const GET: RequestHandler = async ({ params, locals }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  return json({ caption: await captionOf(content.id, params.captionId) });
};

/**
 * PATCH { hook?, body?, metadata?, engagement?, copyright?, hashtags?, headline?, disclaimer? } —
 * a NEW caption version made of this one with those parts replaced (the old version stays); the
 * new one is the content's current caption. copyright and hashtags are arrays of text; metadata is
 * { title?, studio?, genreStatus?, release? }.
 */
export const PATCH: RequestHandler = async ({ params, locals, request }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const base = await captionOf(content.id, params.captionId);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw error(400, "Body harus berupa objek.");
  const result = await newCaptionVersion(content, base, body, actorOf(locals));
  if ("error" in result) throw error(400, result.error);
  return json({ caption: result.caption, previousCaptionId: base.id }, { status: 201 });
};
