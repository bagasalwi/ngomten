import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { isSupportedImageBytes } from "@mokusocial/content-engine";
import { fetchTweetCard, TweetFetchError } from "@mokusocial/source-adapters";
import { publicFetch } from "@mokusocial/shared/src/public-fetch";
import { getStorageProvider, StoragePath } from "@mokusocial/storage";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";

const PHOTO_MAX_BYTES = 20 * 1024 * 1024;

/**
 * POST { url, photos? } — "Ambil tweet" in the Tweet template and the Reels Card's tweet style: the tweet's fields for the page (author, text,
 * avatar, counts) and its photos as content images (role "source"; the same photo twice is reused).
 * Nothing on the page changes here: the editor applies the fields and saves the page itself.
 */
export const POST: RequestHandler = async ({ params, request, locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  let card;
  try {
    card = await fetchTweetCard(String(body?.url || ""), publicFetch as unknown as typeof fetch);
  } catch (error) {
    return json({ error: error instanceof TweetFetchError ? error.message : "Tweet belum bisa diambil." }, { status: error instanceof TweetFetchError ? 400 : 502 });
  }

  const existing = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, params.id));
  const storage = getStorageProvider();
  const assets: Array<Record<string, unknown> & { id: string }> = [];
  // A reel keeps its video: no photos for it ({ photos: false }).
  for (const [index, photoUrl] of (body?.photos === false ? [] : card.photos.slice(0, 4)).entries()) {
    const reused = existing.find((asset) => (asset.metadata as any)?.sourceUrl === photoUrl);
    if (reused) { assets.push(reused); continue; }
    try {
      // Photo URLs come from fxtwitter's answer: public addresses only, redirects re-checked.
      const response = await publicFetch(photoUrl, { headers: { "User-Agent": "Mokusocial/1.0" }, signal: AbortSignal.timeout(30_000) });
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!response.ok || bytes.length > PHOTO_MAX_BYTES || !isSupportedImageBytes(bytes)) continue;
      const mimeType = (response.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
      const extension = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
      const asset = {
        id: `ast_tweet_${card.id}_${index + 1}_${params.id.slice(-6)}`,
        contentId: params.id, role: "source", type: "image", mimeType,
        storageKey: StoragePath.sourceMedia(params.id, `x-photo-${card.id}-${index + 1}.${extension}`),
        originalFilename: `x-photo-${card.id}-${index + 1}.${extension}`,
        metadata: { provider: "fxtwitter", mediaIndex: index, sourceUrl: photoUrl, byteSize: bytes.length, importedAt: new Date().toISOString() },
      };
      await storage.put(asset.storageKey, bytes, mimeType);
      await db.insert(schema.mediaAssets).values(asset);
      assets.push(asset);
    } catch (error) {
      console.warn("Tweet photo not imported", photoUrl, error);
    }
  }
  return json({ fields: card.fields, assets, imageAssetId: assets[0]?.id ?? null });
};
