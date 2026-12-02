import { error } from "@sveltejs/kit";
import { copyStoredFile, getStorageProvider } from "@mokusocial/storage";
import { DESIGN_IMAGE_EXTS, designImageKey, type DesignImageExt } from "@mokusocial/template-engine";
import { addLibraryFile, libraryAssetIn, type LibraryAsset } from "./asset-library";

/**
 * Gambar tetap: pictures that belong to a builder design (stickers, ornaments, an old design
 * brought over). Every one starts as a Pustaka picture (an upload from the builder joins Pustaka
 * first, in Koleksi "Desain") and is then kept under a key of its own, which the layer stores:
 * the design never reads the Pustaka file, so deleting that file leaves the design whole.
 */
export const DESIGN_UPLOAD_FOLDER = "Desain";

export interface DesignImage { src: string; url: string; name: string }

async function keep(asset: LibraryAsset): Promise<DesignImage> {
  const ext = asset.storageKey.split(".").pop()?.toLowerCase() as DesignImageExt;
  if (asset.type !== "image" || !DESIGN_IMAGE_EXTS.includes(ext)) throw error(400, "Pilih gambar PNG, JPG, atau WebP.");
  const storage = getStorageProvider();
  const src = designImageKey(asset.workspaceId, asset.fileDigest, ext);
  if (!(await storage.exists(src))) {
    if (!(await storage.exists(asset.storageKey))) throw error(404, "File gambar ini sudah tidak ada. Unggah lagi.");
    await copyStoredFile(storage, asset.storageKey, src);
  }
  return { src, url: `/api/storage/${src}`, name: asset.name };
}

/** A Pustaka picture as a picture of a design. */
export const designImageFromLibrary = async (workspaceId: string, libraryAssetId: string) => keep(await libraryAssetIn(workspaceId, libraryAssetId));

/** An upload from the builder: it joins Pustaka (the same file twice is the one already there), then the design. */
export async function designImageFromUpload(workspaceId: string, userId: string, file: File | null): Promise<DesignImage> {
  if (!(file instanceof File) || file.size === 0) throw error(400, "Pilih satu file gambar.");
  if (!/\.(png|jpe?g|webp)$/i.test(file.name)) throw error(400, "Format gambar belum didukung. Pilih PNG, JPG, atau WebP.");
  const { asset } = await addLibraryFile(workspaceId, userId, file, DESIGN_UPLOAD_FOLDER);
  return keep(asset);
}
