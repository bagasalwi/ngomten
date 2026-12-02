import { error } from "@sveltejs/kit";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, schema } from "@mokusocial/database";
import { buildSourceKey, inferMediaType, isSupportedImageBytes, trashLibraryAsset, trashMediaAsset } from "@mokusocial/content-engine";
import { copyStoredFile, getStorageProvider, StoragePath } from "@mokusocial/storage";
import { probeVideoFile } from "@mokusocial/video-renderer/src/probe";
import { and, asc, count, desc, eq, inArray, isNotNull, like, or, sql, sum } from "drizzle-orm";
import { uploadLimitError } from "$lib/upload-limits";
import { invalidateAssetInventory } from "./asset-inventory";
import { thumbnailKey, THUMBNAIL_WIDTH } from "./thumbnail";

/**
 * Pustaka (0047): files a workspace keeps for reuse. A design never reads a Pustaka file
 * directly: picking one in an editor copies it into the content's images (a hard link on local
 * storage), so deleting either side never breaks the other.
 */
export type LibraryAsset = typeof schema.workspaceAssets.$inferSelect;
export type LibrarySort = "newest" | "oldest" | "name" | "largest";

const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "mkv"];
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];
export const LIBRARY_ACCEPT = "image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm";

export const libraryFileKey = (workspaceId: string, digest: string, extension: string) => `library/${workspaceId}/${digest.slice(0, 32)}.${extension}`;
export const libraryThumbnailKey = (asset: { id: string; workspaceId: string }) => `library/${asset.workspaceId}/thumbnails/${asset.id}-w${THUMBNAIL_WIDTH}.jpg`;
/** What the thumbnail maker needs to know about a Pustaka file. */
export const libraryThumbnailSource = (asset: LibraryAsset) => ({ id: asset.id, contentId: "", storageKey: asset.storageKey, type: asset.type });

/** A file name as a person types it: no path parts, one line, at most 200 characters. */
export function cleanAssetName(value: unknown, fallback: string): string {
  const name = String(value ?? "").replace(/[\\/\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  return name || fallback;
}
/** A Koleksi name, or null for "Tanpa koleksi". */
export function cleanFolder(value: unknown): string | null {
  const folder = String(value ?? "").replace(/[\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return folder || null;
}

export async function libraryAssetIn(workspaceId: string, id: string): Promise<LibraryAsset> {
  const [asset] = await db.select().from(schema.workspaceAssets).where(and(eq(schema.workspaceAssets.id, id), eq(schema.workspaceAssets.workspaceId, workspaceId))).limit(1);
  if (!asset) throw error(404, "File tidak ditemukan di Pustaka.");
  return asset;
}

/** Checks the file and keeps it in Pustaka; the same file twice answers the one already there. */
export async function addLibraryFile(workspaceId: string, userId: string, file: File | null, folder: string | null = null): Promise<{ asset: LibraryAsset; reused: boolean }> {
  if (!(file instanceof File) || file.size === 0) throw error(400, "Pilih satu file gambar atau video.");
  const type = inferMediaType(file.type, file.name);
  if (type !== "image" && type !== "video") throw error(400, "Hanya file gambar atau video yang dapat diunggah.");
  const limit = uploadLimitError([{ name: file.name, type: file.type, size: file.size }]);
  if (limit) throw error(400, limit);
  const extension = file.name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || "";
  if (type === "image" && !IMAGE_EXTENSIONS.includes(extension)) throw error(400, "Format gambar belum didukung. Pilih PNG, JPG, atau WebP.");
  if (type === "video" && !VIDEO_EXTENSIONS.includes(extension)) throw error(400, "Format video belum didukung. Pilih MP4, MOV, atau WebM.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (type === "image" && !isSupportedImageBytes(bytes)) throw error(400, "File gambar tidak valid atau rusak.");
  const digest = buildSourceKey({ sourceType: "upload", uploadBytes: bytes }).split(":").at(-1)!.slice(0, 64);
  const [existing] = await db.select().from(schema.workspaceAssets).where(and(eq(schema.workspaceAssets.workspaceId, workspaceId), eq(schema.workspaceAssets.fileDigest, digest))).limit(1);
  if (existing) return { asset: existing, reused: true };

  let probed: Awaited<ReturnType<typeof probeVideoFile>> = null;
  if (type === "video") {
    const dir = await mkdtemp(join(tmpdir(), "mokusocial-library-"));
    try {
      const path = join(dir, `upload.${extension}`);
      await writeFile(path, bytes);
      probed = await probeVideoFile(path);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    if (!probed) throw error(400, "File video tidak valid atau rusak.");
  }

  const now = new Date();
  const asset: LibraryAsset = {
    id: `lib_${workspaceId.slice(-12)}_${digest.slice(0, 24)}`,
    workspaceId, type,
    mimeType: file.type || (type === "video" ? "video/mp4" : "application/octet-stream"),
    storageKey: libraryFileKey(workspaceId, digest, extension),
    name: cleanAssetName(file.name, `file.${extension}`),
    folder,
    width: probed?.width ?? null, height: probed?.height ?? null, duration: probed?.duration ?? null,
    sizeBytes: bytes.length, fileDigest: digest, createdBy: userId, createdAt: now, updatedAt: now,
  };
  await getStorageProvider().put(asset.storageKey, bytes, asset.mimeType);
  await db.insert(schema.workspaceAssets).values(asset);
  return { asset, reused: false };
}

export interface LibraryQuery { q?: string; type?: "image" | "video"; folder?: string | null; sort?: LibrarySort; limit?: number; offset?: number }

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export async function listLibrary(workspaceId: string, query: LibraryQuery = {}) {
  const where = and(
    eq(schema.workspaceAssets.workspaceId, workspaceId),
    query.type ? eq(schema.workspaceAssets.type, query.type) : undefined,
    query.folder === undefined ? undefined : query.folder === null ? sql`${schema.workspaceAssets.folder} is null` : eq(schema.workspaceAssets.folder, query.folder),
    query.q?.trim() ? like(schema.workspaceAssets.name, `%${escapeLike(query.q.trim())}%`) : undefined,
  );
  const order = query.sort === "oldest" ? [asc(schema.workspaceAssets.createdAt), asc(schema.workspaceAssets.id)]
    : query.sort === "name" ? [asc(schema.workspaceAssets.name), asc(schema.workspaceAssets.id)]
    : query.sort === "largest" ? [desc(schema.workspaceAssets.sizeBytes), desc(schema.workspaceAssets.id)]
    : [desc(schema.workspaceAssets.createdAt), desc(schema.workspaceAssets.id)];
  const [items, [{ total }]] = await Promise.all([
    db.select().from(schema.workspaceAssets).where(where).orderBy(...order).limit(query.limit ?? 48).offset(query.offset ?? 0),
    db.select({ total: count() }).from(schema.workspaceAssets).where(where),
  ]);
  return { items, total };
}

/** Every Koleksi of the workspace with its file count, by name; plus the totals of Pustaka. */
export async function librarySummary(workspaceId: string) {
  const [folders, [totals]] = await Promise.all([
    db.select({ folder: schema.workspaceAssets.folder, files: count() }).from(schema.workspaceAssets)
      .where(and(eq(schema.workspaceAssets.workspaceId, workspaceId), isNotNull(schema.workspaceAssets.folder)))
      .groupBy(schema.workspaceAssets.folder).orderBy(asc(schema.workspaceAssets.folder)),
    db.select({ files: count(), bytes: sum(schema.workspaceAssets.sizeBytes) }).from(schema.workspaceAssets).where(eq(schema.workspaceAssets.workspaceId, workspaceId)),
  ]);
  return { folders: folders.map((row) => ({ name: String(row.folder), files: row.files })), files: totals?.files ?? 0, bytes: Number(totals?.bytes ?? 0) };
}

/** A Pustaka file as the pages and the picker show it. */
export function libraryView(asset: LibraryAsset) {
  return {
    id: asset.id, name: asset.name, type: asset.type, folder: asset.folder, sizeBytes: asset.sizeBytes,
    width: asset.width, height: asset.height, duration: asset.duration, createdAt: asset.createdAt,
    url: `/api/storage/${asset.storageKey}`, thumbnailUrl: `/api/library/${asset.id}/thumbnail`,
  };
}

/**
 * A Pustaka picture as one of the content's images (role "source"): the file is copied, so the
 * design keeps working when the Pustaka file is deleted. The same file twice answers the asset
 * already there.
 */
export async function copyLibraryToContent(asset: LibraryAsset, contentId: string, userId: string) {
  const existing = (await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId))).find((row) => (row.metadata as any)?.fileDigest === asset.fileDigest);
  if (existing) return { asset: existing, reused: true };
  const extension = asset.storageKey.match(/\.([a-zA-Z0-9]+)$/)?.[1] || "bin";
  const storage = getStorageProvider();
  const storageKey = StoragePath.sourceMedia(contentId, `${asset.fileDigest.slice(0, 32)}.${extension}`);
  if (!(await storage.exists(storageKey))) await copyStoredFile(storage, asset.storageKey, storageKey);
  const row = {
    id: `ast_editor_${contentId}_${asset.fileDigest.slice(0, 24)}`,
    contentId, role: "source", type: asset.type, mimeType: asset.mimeType, storageKey, originalFilename: asset.name,
    width: asset.width, height: asset.height, duration: asset.duration, sizeBytes: asset.sizeBytes,
    metadata: { fileDigest: asset.fileDigest, uploadedFrom: "library", uploadedBy: userId, libraryAssetId: asset.id },
  };
  await db.insert(schema.mediaAssets).values(row);
  invalidateAssetInventory();
  return { asset: row, reused: false };
}

/** "Simpan ke Pustaka": a content's source image or video also becomes a Pustaka file. */
export async function saveAssetToLibrary(asset: typeof schema.mediaAssets.$inferSelect, workspaceId: string, userId: string, folder: string | null = null) {
  if (asset.type !== "image" && asset.type !== "video") throw error(400, "Hanya gambar atau video yang bisa disimpan ke Pustaka.");
  const storage = getStorageProvider();
  if (!(await storage.exists(asset.storageKey))) throw error(404, "File ini sudah tidak ada di storage.");
  const bytes = await storage.get(asset.storageKey);
  const digest = buildSourceKey({ sourceType: "upload", uploadBytes: new Uint8Array(bytes) }).split(":").at(-1)!.slice(0, 64);
  const [existing] = await db.select().from(schema.workspaceAssets).where(and(eq(schema.workspaceAssets.workspaceId, workspaceId), eq(schema.workspaceAssets.fileDigest, digest))).limit(1);
  if (existing) return { asset: existing, reused: true };
  const extension = asset.storageKey.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || "bin";
  const now = new Date();
  const row: LibraryAsset = {
    id: `lib_${workspaceId.slice(-12)}_${digest.slice(0, 24)}`, workspaceId, type: asset.type, mimeType: asset.mimeType,
    storageKey: libraryFileKey(workspaceId, digest, extension), name: cleanAssetName(asset.originalFilename, `file.${extension}`), folder,
    width: asset.width, height: asset.height, duration: asset.duration, sizeBytes: bytes.length, fileDigest: digest, createdBy: userId, createdAt: now, updatedAt: now,
  };
  await copyStoredFile(storage, asset.storageKey, row.storageKey);
  await db.insert(schema.workspaceAssets).values(row);
  return { asset: row, reused: false };
}

export interface AssetUse { outputId: string; outputName: string; outputType: string; where: string }

/**
 * Where a content's file is in use: the designs (and their pages) whose saved settings name the
 * asset's id or its storage key. Render files are "in use" by the output they belong to.
 */
export async function assetUsage(asset: Pick<typeof schema.mediaAssets.$inferSelect, "id" | "contentId" | "storageKey" | "outputId" | "role">): Promise<AssetUse[]> {
  const outputs = await db.select({ id: schema.contentOutputs.id, name: schema.contentOutputs.name, type: schema.contentOutputs.type, config: schema.contentOutputs.config })
    .from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, asset.contentId));
  if (!outputs.length) return [];
  const slides = await db.select({ outputId: schema.carouselSlides.outputId, position: schema.carouselSlides.position, content: schema.carouselSlides.content, styleOverrides: schema.carouselSlides.styleOverrides })
    .from(schema.carouselSlides).where(inArray(schema.carouselSlides.outputId, outputs.map((output) => output.id)));
  const names = (value: unknown) => { const text = JSON.stringify(value ?? ""); return text.includes(asset.id) || text.includes(asset.storageKey); };
  const uses: AssetUse[] = [];
  for (const output of outputs) {
    const pages = slides.filter((slide) => slide.outputId === output.id && names([slide.content, slide.styleOverrides])).map((slide) => slide.position + 1).sort((a, b) => a - b);
    const where = pages.length ? `Halaman ${pages.join(", ")}` : names(output.config) ? "Desain" : asset.outputId === output.id ? "Hasil render" : "";
    if (where) uses.push({ outputId: output.id, outputName: output.name, outputType: output.type, where });
  }
  return uses;
}

/** Every storage key that belongs to a content's file: its thumbnail and the worker's preview copy. */
function mediaAssetFiles(asset: typeof schema.mediaAssets.$inferSelect): string[] {
  const preview = (asset.metadata as any)?.browserPreview?.storageKey;
  return [thumbnailKey(asset), ...(typeof preview === "string" && preview && preview !== asset.storageKey ? [preview] : [])];
}

/** Hapus: the file's row moves to Tempat sampah (the file itself stays until purged). */
export async function trashContentFile(asset: typeof schema.mediaAssets.$inferSelect, workspaceId: string, userId: string) {
  const sizeBytes = asset.sizeBytes ?? await getStorageProvider().getSize(asset.storageKey).catch(() => 0);
  await trashMediaAsset(asset, workspaceId, userId, { sizeBytes, files: mediaAssetFiles(asset) });
  invalidateAssetInventory();
}

export async function trashLibraryFile(asset: LibraryAsset, userId: string) {
  await trashLibraryAsset(asset, userId, { files: [libraryThumbnailKey(asset)] });
}

/** The content's files matching a search: by file name or by the content's title. */
export const contentAssetSearch = (q: string) => {
  const pattern = `%${escapeLike(q.trim())}%`;
  return or(like(schema.mediaAssets.originalFilename, pattern), like(schema.contents.title, pattern));
};
