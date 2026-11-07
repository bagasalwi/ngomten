import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, desc, eq } from "drizzle-orm";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { outputDownload } from "$lib/server/render-downloads";
import { parseOutputFields, patchOutputFields } from "$lib/server/agent-api";
import { actorOf } from "$lib/server/actor";

async function outputOf(contentId: string, outputId: string) {
  const [output] = await db.select().from(schema.contentOutputs)
    .where(and(eq(schema.contentOutputs.id, outputId), eq(schema.contentOutputs.contentId, contentId))).limit(1);
  if (!output) throw error(404, { error: "NotFound", message: "Output tidak ditemukan di konten ini." } as App.Error);
  return output;
}

/**
 * One output and where its render stands: status (draft | ready | rendering | rendered | failed),
 * the newest render (progress, error), and once rendered the download link (recorded as a download).
 */
export const GET: RequestHandler = async ({ params, locals }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const output = await outputOf(content.id, params.outputId);
  const [render] = await db.select({ id: schema.renders.id, status: schema.renders.status, progress: schema.renders.progress, executor: schema.renders.executor, error: schema.renders.error, createdAt: schema.renders.createdAt, completedAt: schema.renders.completedAt })
    .from(schema.renders).where(eq(schema.renders.outputId, output.id)).orderBy(desc(schema.renders.createdAt)).limit(1);
  const download = output.status === "rendered" ? await outputDownload(output.id) : null;
  return json({
    output,
    render: render ?? null,
    download: download ? { href: `/api/outputs/${output.id}/download`, renderId: download.renderId, kind: download.kind, files: download.files.map((file) => file.filename) } : null,
  });
};

/** PATCH { headline?, category?, source?, taglineCopy? } — the output's texts (see agent-api.ts). */
export const PATCH: RequestHandler = async ({ params, locals, request }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const output = await outputOf(content.id, params.outputId);
  const parsed = parseOutputFields(await request.json().catch(() => null));
  if ("error" in parsed) throw error(400, parsed.error);
  const result = await patchOutputFields(output, parsed.fields, actorOf(locals));
  const [updated] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, output.id)).limit(1);
  const [named] = await db.select({ title: schema.contents.title }).from(schema.contents).where(eq(schema.contents.id, content.id)).limit(1);
  return json({ output: updated, changed: result.changed, contentTitle: named?.title ?? null });
};
