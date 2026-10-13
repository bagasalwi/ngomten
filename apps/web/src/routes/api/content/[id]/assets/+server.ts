import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { buildSourceKey, inferMediaType, isSupportedImageBytes } from "@mokusocial/content-engine";
import { getStorageProvider, StoragePath } from "@mokusocial/storage";
import { eq } from "drizzle-orm";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export const POST: RequestHandler = async ({ params, request, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const currentUser = (locals as any).user;
  if (!currentUser?.id) throw error(401, "Unauthorized");

  const [content] = await db.select({ id: schema.contents.id }).from(schema.contents).where(eq(schema.contents.id, params.id)).limit(1);
  if (!content) throw error(404, "Content not found");

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw error(400, "Pilih satu file gambar.");
  if (file.size > MAX_IMAGE_BYTES) throw error(400, "Ukuran gambar maksimal 20 MB.");
  if (inferMediaType(file.type, file.name) !== "image") throw error(400, "Hanya file gambar yang dapat diunggah.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isSupportedImageBytes(bytes)) throw error(400, "File gambar tidak valid atau rusak.");
  const digest = buildSourceKey({ sourceType: "upload", uploadBytes: bytes }).split(":").at(-1)!;
  const existingAssets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, params.id));
  const existing = existingAssets.find((asset) => asset.metadata?.fileDigest === digest);
  if (existing) return json({ asset: existing, reused: true });

  const extension = file.name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || "bin";
  const storageKey = StoragePath.sourceMedia(params.id, `${digest.slice(0, 32)}.${extension}`);
  const asset = {
    id: `ast_editor_${params.id}_${digest.slice(0, 24)}`,
    contentId: params.id,
    role: "source",
    type: "image",
    mimeType: file.type || "application/octet-stream",
    storageKey,
    originalFilename: file.name,
    metadata: { fileDigest: digest, uploadedFrom: "content-editor", uploadedBy: currentUser.id },
  };
  await getStorageProvider().put(storageKey, bytes, asset.mimeType);
  await db.insert(schema.mediaAssets).values(asset);
  return json({ asset, reused: false }, { status: 201 });
};
