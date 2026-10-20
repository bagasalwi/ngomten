import { error, redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@mokusocial/storage";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { outputDownload } from "$lib/server/render-downloads";
import { zipStore } from "$lib/server/zip";

/** Content-Disposition for a UTF-8 filename with an ASCII fallback. */
function attachment(filename: string): string {
  const ascii = filename.normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replace(/["\\]/g, "").trim() || "download";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/** The output's rendered file: one file as a download, several (carousel slides) as one ZIP. */
export const GET: RequestHandler = async ({ params, locals }) => {
  await outputInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const download = await outputDownload(params.id);
  if (!download) throw error(404, "Output ini belum punya hasil render.");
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
