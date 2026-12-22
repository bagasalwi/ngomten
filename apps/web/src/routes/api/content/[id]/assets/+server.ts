import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { ChunkedUploadError, finishChunkedUploads } from "$lib/server/chunked-uploads";
import { isAudioFile, uploadLimitError } from "$lib/upload-limits";
import { db, schema } from "@ngomten/database";
import { buildSourceKey, inferMediaType, isSupportedImageBytes } from "@ngomten/content-engine";
import { getStorageProvider, StoragePath } from "@ngomten/storage";
import { probeAudioFile, probeVideoFile } from "@ngomten/video-renderer/src/probe";
import { eq } from "drizzle-orm";

const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "mkv"];
const AUDIO_EXTENSIONS = ["mp3", "m4a", "aac", "wav", "ogg", "flac"];
type Accept = "image" | "video" | "audio";
const acceptOf = (value: unknown): Accept => (value === "video" || value === "audio" ? value : "image");

/** Runs `use` with the bytes written to a temp file. */
async function withTempFile<T>(bytes: Uint8Array, extension: string, use: (path: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "ngomten-asset-"));
  try {
    const path = join(dir, `upload.${extension}`);
    await writeFile(path, bytes);
    return await use(path);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Musik latar (Audio in the Reels editor): a sound file the content's reels can play, role "music". */
async function addMusicAsset(contentId: string, userId: string, file: File | null): Promise<{ status: number; body: { asset: any; reused: boolean } }> {
  const extension = file?.name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || "";
  if (!(file instanceof File) || file.size === 0 || !isAudioFile(file)) throw error(400, "Pilih satu file audio.");
  if (!AUDIO_EXTENSIONS.includes(extension)) throw error(400, "Format audio belum didukung. Pilih MP3, M4A, WAV, OGG, atau FLAC.");
  const limit = uploadLimitError([{ name: file.name, type: file.type, size: file.size }]);
  if (limit) throw error(400, limit);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = buildSourceKey({ sourceType: "upload", uploadBytes: bytes }).split(":").at(-1)!;
  const own = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId));
  const existing = own.find((asset) => asset.type === "audio" && asset.metadata?.fileDigest === digest);
  if (existing) return { status: 200, body: { asset: existing, reused: true } };
  const probed = await withTempFile(bytes, extension, probeAudioFile);
  if (!probed) throw error(400, "File audio tidak valid atau rusak.");
  const storageKey = StoragePath.sourceMedia(contentId, `${digest.slice(0, 32)}.${extension}`);
  const asset = {
    id: `ast_music_${contentId}_${digest.slice(0, 24)}`, contentId, role: "music", type: "audio",
    mimeType: file.type.startsWith("audio/") ? file.type : "audio/mpeg", storageKey, originalFilename: file.name, duration: probed.duration,
    metadata: { fileDigest: digest, uploadedFrom: "content-editor", uploadedBy: userId },
  };
  await getStorageProvider().put(storageKey, bytes, asset.mimeType);
  await db.insert(schema.mediaAssets).values(asset);
  return { status: 201, body: { asset, reused: false } };
}

/** Checks the file and adds it to the content as a "source" asset; the same file twice answers the existing one. */
async function addContentAsset(contentId: string, userId: string, file: File | null, videos: boolean): Promise<{ status: number; body: { asset: any; reused: boolean } }> {
  if (!(file instanceof File) || file.size === 0) throw error(400, videos ? "Pilih satu file gambar atau video." : "Pilih satu file gambar.");
  const type = inferMediaType(file.type, file.name);
  if (type !== "image" && !(videos && type === "video")) throw error(400, videos ? "Hanya file gambar atau video yang dapat diunggah." : "Hanya file gambar yang dapat diunggah.");
  const limit = uploadLimitError([{ name: file.name, type: file.type, size: file.size }]);
  if (limit) throw error(400, limit);

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (type === "image" && !isSupportedImageBytes(bytes)) throw error(400, "File gambar tidak valid atau rusak.");
  const digest = buildSourceKey({ sourceType: "upload", uploadBytes: bytes }).split(":").at(-1)!;
  const existingAssets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId));
  const existing = existingAssets.find((asset) => asset.metadata?.fileDigest === digest);
  if (existing) return { status: 200, body: { asset: existing, reused: true } };

  const extension = file.name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || "bin";
  let probed: Awaited<ReturnType<typeof probeVideoFile>> = null;
  if (type === "video") {
    if (!VIDEO_EXTENSIONS.includes(extension)) throw error(400, "Format video belum didukung. Pilih MP4, MOV, atau WebM.");
    // The file must hold a playable video stream; its length and size go on the asset.
    probed = await withTempFile(bytes, extension, probeVideoFile);
    if (!probed) throw error(400, "File video tidak valid atau rusak.");
  }

  const storageKey = StoragePath.sourceMedia(contentId, `${digest.slice(0, 32)}.${extension}`);
  const asset = {
    id: `ast_editor_${contentId}_${digest.slice(0, 24)}`,
    contentId,
    role: "source",
    type,
    mimeType: file.type || (type === "video" ? "video/mp4" : "application/octet-stream"),
    storageKey,
    originalFilename: file.name,
    ...(probed ? { width: probed.width, height: probed.height, duration: probed.duration } : {}),
    metadata: { fileDigest: digest, uploadedFrom: "content-editor", uploadedBy: userId, ...(probed ? { hasAudio: probed.hasAudio } : {}) },
  };
  await getStorageProvider().put(storageKey, bytes, asset.mimeType);
  await db.insert(schema.mediaAssets).values(asset);
  return { status: 201, body: { asset, reused: false } };
}

/**
 * Adds a media file to the content (role "source"): multipart { file, accept? }, or JSON
 * { uploadId, accept? } for a file sent in pieces first (POST/PUT /api/uploads; lib/upload picks
 * the way). Both run the same checks and give the same asset. Images up to 20 MB; with
 * accept=video (Reels Compare's media B, the main media) also videos up to 95 MB, the same limits
 * as creating content (uploadLimitError); with accept=audio one sound file up to 40 MB for a reel's
 * music. The same file twice returns the existing asset.
 */
export const POST: RequestHandler = async ({ params, request, locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id);
  const currentUser = (locals as any).user;
  if (!currentUser?.id) throw error(401, "Unauthorized");

  const [content] = await db.select({ id: schema.contents.id }).from(schema.contents).where(eq(schema.contents.id, params.id)).limit(1);
  if (!content) throw error(404, "Content not found");

  if ((request.headers.get("content-type") || "").includes("application/json")) {
    if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
    const body = await request.json().catch(() => null);
    const accept = acceptOf(body?.accept);
    try {
      const result = await finishChunkedUploads([String(body?.uploadId || "")], { userId: currentUser.id, workspaceId: workspace.id }, `content-asset:${params.id}:${accept}`,
        ([upload]) => (accept === "audio" ? addMusicAsset(params.id, currentUser.id, upload.file) : addContentAsset(params.id, currentUser.id, upload.file, accept === "video")));
      return json(result.body, { status: result.status });
    } catch (failure) {
      if (failure instanceof ChunkedUploadError) throw error(failure.status === 422 ? 422 : 400, failure.status === 422 ? failure.message : "Unggahan file tidak lengkap. Pilih file lagi.");
      throw failure;
    }
  }

  const form = await request.formData();
  const file = form.get("file");
  const accept = acceptOf(form.get("accept")), sent = file instanceof File ? file : null;
  const result = accept === "audio" ? await addMusicAsset(params.id, currentUser.id, sent) : await addContentAsset(params.id, currentUser.id, sent, accept === "video");
  return json(result.body, { status: result.status });
};
