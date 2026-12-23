import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { eq } from "drizzle-orm";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { contentDownloads } from "$lib/server/render-downloads";
import { listDownloads, recordDownload } from "$lib/server/content-downloads";
import { actorOf } from "$lib/server/actor";
import { DOWNLOAD_CHANNELS, DOWNLOAD_KINDS, isDownloadChannel, type DownloadKind } from "$lib/downloads";

const outputsOf = (contentId: string) => db.select({ id: schema.contentOutputs.id, status: schema.contentOutputs.status, activeRenderId: schema.contentOutputs.activeRenderId })
  .from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));

/** This content's downloads, newest first (also in GET /api/content/<id> → downloads). */
export const GET: RequestHandler = async ({ params, locals }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  return json({ downloads: await listDownloads(content.id, await outputsOf(content.id)) });
};

/**
 * Records a download made outside the app's own buttons: Simpan / Bagikan (channel "share"), an
 * agent that fetched the render file itself (channel "api"), or a person's note on a post made by
 * hand. Body: { outputId?, channel?, kind?, note? }. outputId may be left out when the content has
 * one rendered output. The render recorded is the output's current one.
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
  const { workspace } = requireWorkspace(locals);
  const content = await contentInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => ({}));
  if (!body || typeof body !== "object" || Array.isArray(body)) throw error(400, "Body harus berupa objek.");
  if (body.channel !== undefined && !isDownloadChannel(body.channel)) throw error(400, `channel harus salah satu dari: ${DOWNLOAD_CHANNELS.join(", ")}.`);
  if (body.kind !== undefined && !DOWNLOAD_KINDS.includes(body.kind)) throw error(400, "kind harus video, cover, carousel, atau image.");
  if (body.note !== undefined && body.note !== null && typeof body.note !== "string") throw error(400, "note harus berupa teks.");
  const rendered = (await contentDownloads([content.id])).get(content.id) || [];
  if (!rendered.length) throw error(409, "Konten ini belum punya hasil render untuk di-download.");
  let output = rendered[0];
  if (body.outputId !== undefined) {
    const found = rendered.find((item) => item.outputId === body.outputId);
    if (!found) throw error(404, "Desain itu tidak ada di konten ini atau belum dirender.");
    output = found;
  } else if (rendered.length > 1) {
    throw error(400, `Konten ini punya ${rendered.length} desain yang sudah dirender. Sebutkan outputId: ${rendered.map((item) => item.outputId).join(", ")}.`);
  }
  const recorded = await recordDownload({
    workspaceId: workspace.id, contentId: content.id, outputId: output.outputId, renderId: output.renderId,
    kind: (body.kind as DownloadKind | undefined) ?? output.kind,
    channel: body.channel ?? (locals.apiToken ? "api" : "web"),
    actor: actorOf(locals), note: body.note,
  });
  const downloads = await listDownloads(content.id, await outputsOf(content.id));
  return json({ download: downloads.find((item) => item.id === recorded.id) ?? null, created: recorded.created, downloads }, { status: recorded.created ? 201 : 200 });
};
