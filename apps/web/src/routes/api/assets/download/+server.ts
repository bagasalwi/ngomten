import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq, getTableColumns, inArray } from "drizzle-orm";
import { getStorageProvider } from "@mokusocial/storage";
import { requireWorkspace } from "$lib/server/workspace";
import { zipStream } from "$lib/server/zip";

const MAX = 200;
const idList = (value: string | null) => [...new Set((value || "").split(",").map((id) => id.trim()).filter(Boolean))].slice(0, MAX);

/** `name`, or `name (2).ext` when the ZIP already has that name. */
function uniqueName(name: string, taken: Set<string>): string {
  const clean = name.replace(/[\\/:*?"<>|\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim() || "file";
  const dot = clean.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ""];
  let candidate = clean;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

/** GET ?ids=a,b&library=c,d — the chosen files of the Aset page in one ZIP (files that are gone are left out). */
export const GET: RequestHandler = async ({ locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  const ids = idList(url.searchParams.get("ids"));
  const libraryIds = idList(url.searchParams.get("library"));
  if (!ids.length && !libraryIds.length) throw error(400, "Pilih file dulu.");
  const [assets, library] = await Promise.all([
    ids.length ? db.select(getTableColumns(schema.mediaAssets)).from(schema.mediaAssets)
      .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
      .where(and(eq(schema.contents.workspaceId, workspace.id), inArray(schema.mediaAssets.id, ids))) : [],
    libraryIds.length ? db.select().from(schema.workspaceAssets).where(and(eq(schema.workspaceAssets.workspaceId, workspace.id), inArray(schema.workspaceAssets.id, libraryIds))) : [],
  ]);
  const storage = getStorageProvider();
  const taken = new Set<string>();
  const entries: Array<{ name: string; key: string }> = [];
  for (const file of [...library.map((asset) => ({ name: asset.name, key: asset.storageKey })), ...assets.map((asset) => ({ name: asset.originalFilename || asset.id, key: asset.storageKey }))]) {
    if (await storage.exists(file.key)) entries.push({ name: uniqueName(file.name, taken), key: file.key });
  }
  if (!entries.length) throw error(404, "File yang dipilih sudah tidak ada di storage.");
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(zipStream(entries.map((entry) => ({ name: entry.name, open: async () => (await storage.getStream(entry.key)).body }))), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="Aset ${entries.length} file ${stamp}.zip"`, "Cache-Control": "no-store" },
  });
};
