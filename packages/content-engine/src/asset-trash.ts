import { db, schema } from "@mokusocial/database";
import { and, eq, inArray, lt } from "drizzle-orm";
import { TRASH_DAYS } from "./content-trash";

/**
 * Tempat sampah aset (0047): Hapus on the Aset page moves the file's row to `asset_trash` and
 * leaves the file in storage, so Pulihkan gives back the very same asset (same id, same file)
 * and a design that used it shows it again. After TRASH_DAYS the worker deletes the files.
 */
export type AssetTrashKind = "content" | "library";

export class AssetTrashError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

interface TrashInput {
  id: string;
  workspaceId: string;
  kind: AssetTrashKind;
  contentId?: string | null;
  name: string;
  type: string;
  storageKey: string;
  sizeBytes: number;
  /** The row as it was. */
  row: Record<string, any>;
  /** Every storage key that goes when the entry is purged (the file, its thumbnail, a preview copy). */
  files: string[];
}

async function moveToTrash(input: TrashInput, actorId: string, remove: () => Promise<unknown>, now: Date) {
  await db.delete(schema.assetTrash).where(eq(schema.assetTrash.id, input.id));
  await db.insert(schema.assetTrash).values({
    id: input.id, workspaceId: input.workspaceId, kind: input.kind, contentId: input.contentId ?? null,
    name: input.name.slice(0, 255), type: input.type, storageKey: input.storageKey, sizeBytes: Math.max(0, Math.round(input.sizeBytes) || 0),
    payload: { row: input.row, files: [...new Set(input.files.filter(Boolean))] }, deletedBy: actorId, deletedAt: now,
  });
  await remove();
}

/** A content's file (source, render, cover) to Tempat sampah. */
export function trashMediaAsset(asset: typeof schema.mediaAssets.$inferSelect, workspaceId: string, actorId: string, extra: { sizeBytes: number; files: string[] }, now = new Date()) {
  return moveToTrash({
    id: asset.id, workspaceId, kind: "content", contentId: asset.contentId, name: asset.originalFilename || asset.id, type: asset.type,
    storageKey: asset.storageKey, sizeBytes: extra.sizeBytes, row: asset, files: [asset.storageKey, ...extra.files],
  }, actorId, () => db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id)), now);
}

/** A Pustaka file to Tempat sampah. */
export function trashLibraryAsset(asset: typeof schema.workspaceAssets.$inferSelect, actorId: string, extra: { files: string[] }, now = new Date()) {
  return moveToTrash({
    id: asset.id, workspaceId: asset.workspaceId, kind: "library", name: asset.name, type: asset.type,
    storageKey: asset.storageKey, sizeBytes: asset.sizeBytes, row: asset, files: [asset.storageKey, ...extra.files],
  }, actorId, () => db.delete(schema.workspaceAssets).where(eq(schema.workspaceAssets.id, asset.id)), now);
}

const asDate = (value: unknown) => (value ? new Date(value as string) : new Date());
const duplicate = (error: unknown) => /duplicate|ER_DUP_ENTRY/i.test(String((error as any)?.code || "") + String((error as any)?.message || ""));

/** Pulihkan: the row goes back where it came from. */
export async function restoreTrashedAsset(id: string, workspaceId: string): Promise<{ kind: AssetTrashKind; contentId: string | null }> {
  const [entry] = await db.select().from(schema.assetTrash).where(and(eq(schema.assetTrash.id, id), eq(schema.assetTrash.workspaceId, workspaceId))).limit(1);
  if (!entry) throw new AssetTrashError("File ini sudah tidak ada di Tempat sampah.", 404);
  const row = (entry.payload as any)?.row as Record<string, any> | undefined;
  if (!row) throw new AssetTrashError("File ini tidak bisa dipulihkan.", 422);
  try {
    if (entry.kind === "library") {
      await db.insert(schema.workspaceAssets).values({ ...(row as any), createdAt: asDate(row.createdAt), updatedAt: new Date() });
    } else {
      const [content] = await db.select({ id: schema.contents.id }).from(schema.contents)
        .where(and(eq(schema.contents.id, String(row.contentId)), eq(schema.contents.workspaceId, workspaceId))).limit(1);
      if (!content) throw new AssetTrashError("Kontennya sudah dihapus, jadi file ini tidak bisa dipulihkan.");
      await db.insert(schema.mediaAssets).values({ ...(row as any), createdAt: asDate(row.createdAt) });
    }
  } catch (error) {
    if (error instanceof AssetTrashError) throw error;
    if (duplicate(error)) throw new AssetTrashError(entry.kind === "library" ? "File yang sama sudah ada lagi di Pustaka." : "Tempat file ini sudah diisi file yang lebih baru.");
    throw error;
  }
  await db.delete(schema.assetTrash).where(eq(schema.assetTrash.id, entry.id));
  return { kind: entry.kind as AssetTrashKind, contentId: entry.contentId };
}

/**
 * Deletes trashed files for good: the entries named in `ids`, or (without `ids`) every entry
 * older than TRASH_DAYS. `deleteFile` removes one storage key and must not throw for a file
 * that is already gone. Answers the purged ids and the bytes freed.
 */
export async function purgeAssetTrash(deleteFile: (storageKey: string) => Promise<unknown>, options: { workspaceId?: string; ids?: string[]; now?: Date; limit?: number } = {}) {
  if (options.ids && !options.ids.length) return { ids: [] as string[], bytes: 0 };
  const cutoff = new Date((options.now ?? new Date()).getTime() - TRASH_DAYS * 86_400_000);
  const entries = await db.select().from(schema.assetTrash)
    .where(and(
      options.ids ? inArray(schema.assetTrash.id, options.ids) : lt(schema.assetTrash.deletedAt, cutoff),
      ...(options.workspaceId ? [eq(schema.assetTrash.workspaceId, options.workspaceId)] : []),
    ))
    .limit(options.limit ?? 200);
  let bytes = 0;
  for (const entry of entries) {
    const files: string[] = Array.isArray((entry.payload as any)?.files) ? (entry.payload as any).files : [entry.storageKey];
    for (const key of files) await deleteFile(key).catch(() => undefined);
    await db.delete(schema.assetTrash).where(eq(schema.assetTrash.id, entry.id));
    bytes += entry.sizeBytes;
  }
  return { ids: entries.map((entry) => entry.id), bytes };
}
