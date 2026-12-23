import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getStorageProvider } from "@ngomten/storage";
import { requireWorkspace } from "$lib/server/workspace";
import { contentDownloads, fileStem } from "$lib/server/render-downloads";
import { zipStream } from "$lib/server/zip";
import { recordDownload } from "$lib/server/content-downloads";
import { actorOf } from "$lib/server/actor";
import { appTimeZone } from "@ngomten/shared";

/** Most contents in one archive, and the most bytes (a stored ZIP without ZIP64 stops at 4 GB). */
const BULK_DOWNLOAD_LIMIT = 50;
const MAX_BYTES = 3.5 * 1024 ** 3;

/**
 * The rendered files of the selected contents (?ids=a,b,c) as one ZIP: a folder per content
 * (its title), each output's files inside. Contents without renders are left out.
 */
export const GET: RequestHandler = async ({ url, locals, request }) => {
  const { workspace } = requireWorkspace(locals);
  const ids = [...new Set((url.searchParams.get("ids") || "").split(",").map((id) => id.trim()).filter(Boolean))];
  if (!ids.length) throw error(400, "Pilih konten yang ingin di-download.");
  if (ids.length > BULK_DOWNLOAD_LIMIT) throw error(400, `Maksimal ${BULK_DOWNLOAD_LIMIT} konten sekali download.`);
  const owned = await db.select({ id: schema.contents.id, title: schema.contents.title }).from(schema.contents)
    .where(and(inArray(schema.contents.id, ids), eq(schema.contents.workspaceId, workspace.id), isNull(schema.contents.deletedAt)));
  const downloads = await contentDownloads(owned.map((row) => row.id));
  const storage = getStorageProvider();
  const entries: Array<{ name: string; key: string }> = [];
  const folders = new Set<string>();
  for (const content of owned) {
    const outputs = downloads.get(content.id);
    if (!outputs?.length) continue;
    // Two contents with the same title get "(2)".
    let folder = fileStem(content.title || "", content.id).slice(0, 80).trim();
    for (let n = 2; folders.has(folder.toLowerCase()); n++) folder = `${fileStem(content.title || "", content.id).slice(0, 74).trim()} (${n})`;
    folders.add(folder.toLowerCase());
    const names = new Set<string>();
    for (const output of outputs) for (const file of output.files) {
      let name = file.shortName;
      for (let n = 2; names.has(name.toLowerCase()); n++) name = file.shortName.replace(/(\.[a-z0-9]+)$/i, ` (${n})$1`);
      names.add(name.toLowerCase());
      entries.push({ name: `${folder}/${name}`, key: file.storageKey });
    }
  }
  if (!entries.length) throw error(404, "Konten yang dipilih belum punya hasil render.");
  const sizes = await Promise.all(entries.map((entry) => storage.getSize(entry.key).catch(() => -1)));
  if (sizes.some((size) => size < 0)) throw error(404, "Sebagian file render tidak ditemukan. Render ulang kontennya lalu coba lagi.");
  if (sizes.reduce((sum, size) => sum + size, 0) > MAX_BYTES) throw error(413, "Total file terlalu besar untuk satu ZIP. Pilih lebih sedikit konten.");
  // Each output in the archive counts as downloaded (0044), with the render it was.
  if (request.method !== "HEAD") {
    const actor = actorOf(locals);
    for (const outputs of downloads.values()) for (const output of outputs) {
      await recordDownload({ workspaceId: workspace.id, contentId: output.contentId, outputId: output.outputId, renderId: output.renderId, kind: output.kind, channel: locals.apiToken ? "api" : "web", actor })
        .catch((cause) => console.warn("[download] not recorded:", cause));
    }
  }
  const stamp = new Date().toLocaleDateString("sv-SE", { timeZone: appTimeZone() });
  const filename = `Ngomten ${owned.length} konten ${stamp}.zip`;
  return new Response(zipStream(entries.map((entry) => ({ name: entry.name, open: async () => (await storage.getStream(entry.key)).body }))), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
};
