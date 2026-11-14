import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, asc, eq } from "drizzle-orm";
import { isExtraBinding, normalizeLayerDoc } from "@mokusocial/template-engine";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isRenderedRole } from "$lib/asset-roles";

/**
 * "Edit desain konten ini": the template builder on one output's own copy of a builder design
 * (config.layerDoc). Anyone who may edit the content may open it; the workspace's template and
 * other contents are not touched. The preview shows this content's texts and pictures.
 */
export const load: PageServerLoad = async ({ locals, params }) => {
  const { workspace } = requireWorkspace(locals);
  const content = await contentInWorkspace(params.id, workspace.id);
  const [output] = await db.select().from(schema.contentOutputs)
    .where(and(eq(schema.contentOutputs.id, params.outputId), eq(schema.contentOutputs.contentId, content.id))).limit(1);
  if (!output) error(404, "Output tidak ditemukan di konten ini.");
  const config = (output.config || {}) as Record<string, any>;
  const parsed = normalizeLayerDoc(config.layerDoc);
  if ("error" in parsed) error(404, "Output ini tidak memakai template buatan, jadi desainnya diatur di editor.");
  const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, content.id));
  const url = (ref: unknown) => { const asset = typeof ref === "string" && ref ? assets.find((item) => item.id === ref) : undefined; return asset ? `/api/storage/${asset.storageKey}` : ""; };
  const pick = (source: Record<string, any>) => Object.fromEntries(Object.entries(source).filter(([key, value]) => isExtraBinding(key) && typeof value === "string" && value.trim())) as Record<string, string>;
  let sample: { title: string; subtitle: string; badge: string; source: string };
  let extras: Record<string, string>;
  let photos: string[];
  if (output.type === "video") {
    // A reel: the texts live in the config; the video box shows a still, so offer the content's first picture.
    sample = { title: String(config.headline || content.title || ""), subtitle: String(config.subtitle || ""), badge: String(config.category || ""), source: String(config.source || "") };
    extras = pick(config);
    const still = assets.find((asset) => asset.type === "image" && !isRenderedRole(asset.role));
    photos = [url(config.image) || (still ? `/api/storage/${still.storageKey}` : ""), url(config.secondaryImage), url(config.tertiaryImage)];
  } else {
    const [slide] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id)).orderBy(asc(schema.carouselSlides.position)).limit(1);
    const c = (slide?.content || {}) as Record<string, any>;
    sample = { title: String(c.title || content.title || ""), subtitle: String(c.subtitle || ""), badge: String(c.badge || ""), source: String(c.source || "") };
    extras = pick(c);
    photos = [url(c.image), url(c.secondaryImage), url(c.tertiaryImage)];
  }
  // Trailing empty slots are dropped; a hole in the middle keeps its place.
  while (photos.length && !photos[photos.length - 1]) photos.pop();
  return {
    contentId: content.id,
    output: { id: output.id, name: output.name, type: output.type, templateId: output.templateId, config },
    doc: parsed.doc, sample, extras, photos: photos.map((item) => item || photos.find(Boolean) || ""),
  };
};
