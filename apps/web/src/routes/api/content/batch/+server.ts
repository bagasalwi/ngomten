import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { ContentInputError, contentEngine, setContentType } from "@mokusocial/content-engine";
import { isContentTypeId } from "@mokusocial/caption-engine";
import { isContentOrigin } from "@mokusocial/shared/src/source-post";
import { requireWorkspace } from "$lib/server/workspace";
import { sourceKeyForUrl } from "$lib/server/source-keys";
import { setContentOrigin } from "$lib/server/agent-api";

const BATCH_MAX = 100;

/**
 * POST { urls: string[], contentType?, origin? } — one content per post or video link (X, TikTok,
 * Facebook), each processed by the worker like "Dari link". Answers
 * { created: [{ url, contentId }], duplicates: [{ url, contentId, inTrash, sameBatch }], failed: [{ url, error }] }:
 * a link whose source already has a content (also twice in the same batch) is a duplicate with the
 * existing id; it is never created twice. At most 100 links per call.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
  const { user, workspace } = requireWorkspace(locals);
  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.urls) || !body.urls.length) throw error(400, "Kirim { urls: [link, …] }.");
  if (body.urls.length > BATCH_MAX) throw error(400, `Maksimal ${BATCH_MAX} link sekali kirim.`);
  if (body.contentType !== undefined && !isContentTypeId(body.contentType)) throw error(400, "contentType harus news, reupload, atau fan.");
  if (body.origin !== undefined && !isContentOrigin(body.origin)) throw error(400, "origin (Asal konten) harus resmi, fan_made, ai_generated, atau tidak_jelas.");

  const created: Array<{ url: string; contentId: string }> = [];
  const duplicates: Array<{ url: string; contentId: string; inTrash: boolean; sameBatch: boolean }> = [];
  const failed: Array<{ url: string; error: string }> = [];
  const seen = new Map<string, string>();
  for (const raw of body.urls as unknown[]) {
    const url = typeof raw === "string" ? raw.trim() : "";
    const key = sourceKeyForUrl(url);
    if (!url || !key) { failed.push({ url: String(raw ?? ""), error: "Bukan link post atau video yang didukung (X, TikTok, Facebook)." }); continue; }
    if (key.startsWith("article:")) { failed.push({ url, error: "Link artikel perlu template: buat lewat POST /api/content dengan outputs." }); continue; }
    if (seen.has(key)) { duplicates.push({ url, contentId: seen.get(key)!, inTrash: false, sameBatch: true }); continue; }
    const [existing] = await db.select({ id: schema.contents.id, deletedAt: schema.contents.deletedAt }).from(schema.contents)
      .where(and(eq(schema.contents.workspaceId, workspace.id), eq(schema.contents.sourceKey, key))).limit(1);
    if (existing) {
      seen.set(key, existing.id);
      duplicates.push({ url, contentId: existing.id, inTrash: Boolean(existing.deletedAt), sameBatch: false });
      continue;
    }
    try {
      const result = await contentEngine.createFromSource({ workspaceId: workspace.id, sourceType: "url", sourceUrl: url, createdBy: user.id });
      seen.set(key, result.content.id);
      if (!result.created) { duplicates.push({ url, contentId: result.content.id, inTrash: Boolean((result.content as any).deletedAt), sameBatch: false }); continue; }
      if (body.contentType) await setContentType(result.content.id, body.contentType);
      if (body.origin !== undefined) await setContentOrigin(result.content.id, body.origin);
      created.push({ url, contentId: result.content.id });
    } catch (cause) {
      failed.push({ url, error: cause instanceof ContentInputError ? cause.message : "Konten belum bisa dibuat. Coba lagi." });
      if (!(cause instanceof ContentInputError)) console.error("[content/batch] create failed:", url, cause);
    }
  }
  return json({ created, duplicates, failed }, { status: created.length ? 201 : 200 });
};
