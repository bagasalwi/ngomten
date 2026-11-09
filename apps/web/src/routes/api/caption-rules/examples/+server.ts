import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema, readCaptionRules, writeCaptionRules } from "@mokusocial/database";
import { MAX_CAPTION_EXAMPLES, isWorkKindId, normalizeStyleRules } from "@mokusocial/caption-engine";
import { contentTypeOf, workKindOf } from "@mokusocial/content-engine";
import { and, eq } from "drizzle-orm";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";

/**
 * POST { captionId } — "Tandai contoh bagus": the caption (as it reads now) joins the workspace's
 * approved examples, with the content's Tipe konten; the oldest beyond 20 drops out. Any member.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const captionId = typeof body?.captionId === "string" ? body.captionId : "";
  const [row] = captionId ? await db.select({ id: schema.captions.id, contentId: schema.captions.contentId, rendered: schema.captions.renderedContent, structured: schema.captions.structuredContent, generationMetadata: schema.captions.generationMetadata, workspaceId: schema.contents.workspaceId })
    .from(schema.captions).innerJoin(schema.contents, eq(schema.contents.id, schema.captions.contentId))
    .where(and(eq(schema.captions.id, captionId), eq(schema.contents.workspaceId, workspace.id))).limit(1) : [];
  if (!row) return json({ error: "Caption tidak ditemukan." }, { status: 404 });
  const rendered = String(row.rendered || "").trim();
  if (!rendered) return json({ error: "Caption ini kosong." }, { status: 400 });
  const structured: any = typeof row.structured === "string" ? JSON.parse(row.structured) : row.structured;
  const current = normalizeStyleRules(await readCaptionRules(workspace.id));
  // Jenis karya: what the caption was written as (its run), else the content's Identitas or detected kind.
  const meta: any = typeof row.generationMetadata === "string" ? JSON.parse(row.generationMetadata) : row.generationMetadata;
  const kind = isWorkKindId(meta?.workKind?.id) ? meta.workKind.id : await workKindOf(row.contentId);
  const example = { id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: await contentTypeOf(row.contentId), ...(kind ? { kind } : {}), headline: String(structured?.headline ?? "").trim(), caption: rendered, addedAt: new Date().toISOString(), captionId: row.id };
  const examples = [...current.examples.filter((item) => item.captionId !== row.id), example].slice(-MAX_CAPTION_EXAMPLES);
  // The rest of the rules (larangan, aturan redaksi, hak cipta franchise) stay as they are.
  await writeCaptionRules(workspace.id, { ...current, examples });
  return json({ example, count: examples.length }, { status: 201 });
};

/** DELETE { id } — removes an approved example (workspace admin). */
export const DELETE: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const id = typeof body?.id === "string" ? body.id : "";
  const current = normalizeStyleRules(await readCaptionRules(workspace.id));
  const examples = current.examples.filter((item) => item.id !== id);
  if (examples.length === current.examples.length) return json({ error: "Contoh tidak ditemukan." }, { status: 404 });
  await writeCaptionRules(workspace.id, { ...current, examples });
  return json({ count: examples.length });
};
