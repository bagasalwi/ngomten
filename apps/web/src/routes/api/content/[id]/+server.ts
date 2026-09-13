import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { eq, desc } from "drizzle-orm";

export const GET: RequestHandler = async ({ params }) => {
  const [content] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id))
    .limit(1);

  if (!content) throw error(404, "Content not found");

  const outputs = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.contentId, params.id))
    .orderBy(desc(schema.contentOutputs.createdAt));

  const assets = await db
    .select()
    .from(schema.mediaAssets)
    .where(eq(schema.mediaAssets.contentId, params.id))
    .orderBy(desc(schema.mediaAssets.createdAt));

  const captions = await db
    .select()
    .from(schema.captions)
    .where(eq(schema.captions.contentId, params.id))
    .orderBy(desc(schema.captions.createdAt));

  const metadata = await db
    .select()
    .from(schema.contentMetadata)
    .where(eq(schema.contentMetadata.contentId, params.id));

  const approvals = await db
    .select()
    .from(schema.approvals)
    .where(eq(schema.approvals.contentId, params.id))
    .orderBy(desc(schema.approvals.approvedAt));

  const publications = await db
    .select()
    .from(schema.publications)
    .where(eq(schema.publications.contentId, params.id))
    .orderBy(desc(schema.publications.createdAt));

  const auditLogs = await db
    .select()
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.entityId, params.id))
    .orderBy(desc(schema.auditLogs.createdAt));

  return json({
    content,
    outputs,
    assets,
    captions,
    metadata,
    approvals,
    publications,
    auditLogs,
  });
};

export const PATCH: RequestHandler = async ({ params, request }) => {
  const body = await request.json();
  const updates: Record<string, unknown> = {};
  if (typeof body.title === "string" && body.title.trim()) updates.title = body.title.trim();
  if (typeof body.context === "string") updates.context = body.context.trim() || null;
  if (typeof body.contentStatus === "string") updates.contentStatus = body.contentStatus;
  await db
    .update(schema.contents)
    .set({
      ...updates,
      updatedAt: new Date(),
    })
    .where(eq(schema.contents.id, params.id));

  const [updated] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id));

  return json({ content: updated });
};

export const DELETE: RequestHandler = async ({ params }) => {
  await contentEngine.deleteContent(params.id);
  return json({ success: true, message: "Konten berhasil dihapus." });
};
