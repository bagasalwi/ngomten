import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { downloadWebImage, WebImageError } from "$lib/server/image-search";
import { db, schema } from "@mokusocial/database";
import { buildSourceKey } from "@mokusocial/content-engine";
import { imageSiteName, imageSourceOf, type ImageSource } from "@mokusocial/shared";
import { getStorageProvider, StoragePath } from "@mokusocial/storage";
import { eq } from "drizzle-orm";

/**
 * POST { url, pageUrl?, title? } — a picture picked in "Cari gambar" joins the content's images
 * (role "source"), with where it came from on the asset (`metadata.source`: url, site, pageUrl,
 * title). The caption credits it once a design uses it ("Sumber gambar: …", image-credit.ts).
 * The same picture twice answers the existing asset. 201 { asset, reused }.
 */
export const POST: RequestHandler = async ({ params, request, locals, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const content = await contentInWorkspace(params.id, workspace.id);
  if (rateLimited(`image-import:${user.id}`, LIMITS.imageImport)) return json({ error: "Terlalu banyak gambar diambil dalam satu jam. Coba lagi nanti." }, { status: 429 });
  const body = await request.json().catch(() => ({}));
  const imageUrl = typeof body?.url === "string" ? body.url.trim() : "";
  if (!imageUrl || imageUrl.length > 2048) return json({ error: "Alamat gambar tidak valid." }, { status: 400 });
  const pageUrl = typeof body?.pageUrl === "string" && /^https?:\/\//i.test(body.pageUrl) ? body.pageUrl.trim().slice(0, 2048) : null;
  const site = imageSiteName(imageUrl, pageUrl);
  if (!site) return json({ error: "Alamat gambar tidak valid." }, { status: 400 });
  const source: ImageSource = { url: imageUrl, site, pageUrl, title: typeof body?.title === "string" ? body.title.replace(/\s+/g, " ").trim().slice(0, 300) : "" };

  let image: Awaited<ReturnType<typeof downloadWebImage>>;
  try {
    image = await downloadWebImage(imageUrl);
  } catch (cause) {
    if (cause instanceof WebImageError) return json({ error: cause.message, url: imageUrl, pageUrl }, { status: cause.status });
    console.error("[image-search] download failed:", cause instanceof Error ? cause.message : cause);
    return json({ error: "Gambar ini tidak bisa diunduh sekarang. Buka gambarnya, salin, lalu tempel di sini.", url: imageUrl, pageUrl }, { status: 502 });
  }

  const digest = buildSourceKey({ sourceType: "upload", uploadBytes: image.bytes }).split(":").at(-1)!;
  const existing = (await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, content.id))).find((asset) => (asset.metadata as any)?.fileDigest === digest);
  if (existing) {
    // The same picture uploaded by hand before: it now also says where it came from.
    if (!imageSourceOf(existing)) {
      const metadata = { ...((existing.metadata as Record<string, any>) || {}), source };
      await db.update(schema.mediaAssets).set({ metadata }).where(eq(schema.mediaAssets.id, existing.id));
      return json({ asset: { ...existing, metadata }, reused: true });
    }
    return json({ asset: existing, reused: true });
  }
  const storageKey = StoragePath.sourceMedia(content.id, `${digest.slice(0, 32)}.${image.extension}`);
  const name = decodeURIComponent(new URL(imageUrl).pathname.split("/").filter(Boolean).pop() || "").replace(/[^\w.-]+/g, "-").slice(0, 80);
  const asset = {
    id: `ast_editor_${content.id}_${digest.slice(0, 24)}`,
    contentId: content.id,
    role: "source",
    type: "image",
    mimeType: image.mimeType,
    storageKey,
    originalFilename: /\.(jpe?g|png|webp)$/i.test(name) ? name : `${site.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "gambar"}.${image.extension}`,
    metadata: { fileDigest: digest, uploadedFrom: "image-search", uploadedBy: user.id, byteSize: image.bytes.length, source },
  };
  await getStorageProvider().put(storageKey, image.bytes, image.mimeType);
  await db.insert(schema.mediaAssets).values(asset);
  return json({ asset, reused: false }, { status: 201 });
};
