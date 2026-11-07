import { error, redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, desc, eq } from "drizzle-orm";
import { getStorageProvider } from "@mokusocial/storage";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { outputDownload } from "$lib/server/render-downloads";
import { recordDownload } from "$lib/server/content-downloads";
import { actorOf } from "$lib/server/actor";
import { zipStore } from "$lib/server/zip";

/** Content-Disposition for a UTF-8 filename with an ASCII fallback. */
function attachment(filename: string): string {
  const ascii = filename.normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replace(/["\\]/g, "").trim() || "download";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/**
 * The output's rendered file: one file as a download, several (carousel slides) as one ZIP;
 * ?part=cover the video's cover JPEG. Every GET is recorded as a download (0044) with the render it
 * was, so the editor and Konten show "Diunduh … oleh …"; HEAD requests are not.
 */
export const GET: RequestHandler = async ({ params, locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const download = await outputDownload(params.id);
  if (!download) throw error(404, "Output ini belum punya hasil render.");
  const record = (kind: "video" | "cover" | "carousel" | "image") => request.method === "HEAD" ? Promise.resolve() : recordDownload({
    workspaceId: workspace.id, contentId: download.contentId, outputId: download.outputId, renderId: download.renderId,
    kind, channel: locals.apiToken ? "api" : "web", actor: actorOf(locals),
  }).then(() => undefined, (cause) => console.warn("[download] not recorded:", cause));

  if (url.searchParams.get("part") === "cover") {
    const [cover] = await db.select({ storageKey: schema.mediaAssets.storageKey, originalFilename: schema.mediaAssets.originalFilename }).from(schema.mediaAssets)
      .where(and(eq(schema.mediaAssets.outputId, params.id), eq(schema.mediaAssets.role, "cover"), ...(download.renderId ? [eq(schema.mediaAssets.renderId, download.renderId)] : [])))
      .orderBy(desc(schema.mediaAssets.createdAt)).limit(1);
    if (!cover) throw error(404, "Render ini belum punya cover.");
    await record("cover");
    const filename = cover.originalFilename || `${download.fileStem} - cover.jpg`;
    throw redirect(303, `/api/storage/${cover.storageKey}?download=1&filename=${encodeURIComponent(filename)}`);
  }

  await record(download.kind);
  if (download.files.length === 1) {
    const [file] = download.files;
    throw redirect(303, `/api/storage/${file.storageKey}?download=1&filename=${encodeURIComponent(file.filename)}`);
  }
  const storage = getStorageProvider();
  const entries = await Promise.all(download.files.map(async (file) => ({ name: file.filename, data: new Uint8Array(await storage.get(file.storageKey)) })));
  const zip = zipStore(entries);
  return new Response(new Blob([zip as Uint8Array<ArrayBuffer>]), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(zip.length),
      "Content-Disposition": attachment(`${download.fileStem}.zip`),
      "Cache-Control": "private, no-store",
    },
  });
};
