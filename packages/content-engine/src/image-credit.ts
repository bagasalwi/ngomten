/**
 * "Sumber gambar" in the caption (12 Nov 2026): a picture found with Cari gambar keeps where it
 * came from (`media_assets.metadata.source`), and the content's current caption credits the sites
 * of the web pictures its designs use, as the last of its Hak cipta lines ("Sumber gambar: CBR").
 *
 * The caption follows the pictures only when they change (shared/image-search: nextImageCredit):
 * the sites it last followed are kept in its `generationMetadata.imageCreditSites`, so a line the
 * person reworded or removed stays until another web picture is used or the last one is taken out.
 */
import { db, schema } from "@mokusocial/database";
import { desc, eq, inArray } from "drizzle-orm";
import { captionFromStored, sanitizeStructuredCaption } from "@mokusocial/caption-engine";
import { imageCreditLine, imageSourceOf, isImageCreditLine, nextImageCredit, usedImageSites, withImageCredit } from "@mokusocial/shared";

type CaptionInsert = typeof schema.captions.$inferInsert;
export type CaptionSelect = typeof schema.captions.$inferSelect;

/** JSON columns come back as strings from MariaDB (longtext); objects pass through. */
function json<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "string") {
    try { return JSON.parse(value) as T; } catch { return fallback; }
  }
  return value as T;
}

/** The sites of the web pictures the content's designs use now (none for the usual content). */
export async function contentImageSites(contentId: string, database: typeof db = db): Promise<string[]> {
  const assets = (await database.select({ id: schema.mediaAssets.id, metadata: schema.mediaAssets.metadata }).from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId)))
    .map((asset) => ({ id: asset.id, metadata: json<Record<string, any>>(asset.metadata, {}) }))
    .filter((asset) => imageSourceOf(asset));
  if (!assets.length) return [];
  const outputs = await database.select({ id: schema.contentOutputs.id, config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));
  const slides = outputs.length
    ? await database.select({ content: schema.carouselSlides.content }).from(schema.carouselSlides).where(inArray(schema.carouselSlides.outputId, outputs.map((output) => output.id)))
    : [];
  // An image slot holds the asset's id, in a page's content or in the output's config.
  const used = JSON.stringify([outputs.map((output) => json(output.config, {})), slides.map((slide) => json(slide.content, {}))]);
  return usedImageSites(assets, used);
}

/**
 * A caption about to be saved, with the credit for the web pictures the designs use (the row is
 * changed in place and returned). Unchanged when none is used.
 */
export async function creditCaptionRow<T extends CaptionInsert>(contentId: string, row: T, database: typeof db = db): Promise<T> {
  const sites = await contentImageSites(contentId, database);
  if (!sites.length) return row;
  const stored = captionFromStored(row.structuredContent, row.renderedContent);
  const caption = sanitizeStructuredCaption({ ...stored, copyright: withImageCredit(stored.copyright, imageCreditLine(sites)) });
  row.structuredContent = caption as unknown as Record<string, any>;
  row.renderedContent = caption.renderedCaption;
  row.generationMetadata = { ...json<Record<string, any>>(row.generationMetadata, {}), imageCreditSites: sites };
  return row;
}

/**
 * After a design changed: the content's current caption follows its web pictures. Returns the
 * caption before and after when its credit line changed, else null (no caption yet, no web
 * picture, or the same pictures as the last time).
 */
export async function syncImageCredit(contentId: string, database: typeof db = db): Promise<{ before: CaptionSelect; caption: CaptionSelect; sites: string[] } | null> {
  const [before] = await database.select().from(schema.captions).where(eq(schema.captions.contentId, contentId)).orderBy(desc(schema.captions.createdAt)).limit(1);
  if (!before) return null;
  const metadata = json<Record<string, any>>(before.generationMetadata, {});
  const stored = captionFromStored(before.structuredContent, before.renderedContent);
  const sites = await contentImageSites(contentId, database);
  // The usual content: no web picture in use and no credit to take back.
  if (!sites.length && !Array.isArray(metadata.imageCreditSites) && !stored.copyright.some(isImageCreditLine)) return null;
  const next = nextImageCredit({ copyright: stored.copyright, recorded: metadata.imageCreditSites, sites });
  if (!next) return null;
  const caption = sanitizeStructuredCaption({ ...stored, copyright: next.copyright });
  await database.update(schema.captions)
    .set({ structuredContent: caption as unknown as Record<string, any>, renderedContent: caption.renderedCaption, generationMetadata: { ...metadata, imageCreditSites: next.sites } })
    .where(eq(schema.captions.id, before.id));
  const [updated] = await database.select().from(schema.captions).where(eq(schema.captions.id, before.id)).limit(1);
  return updated ? { before, caption: updated, sites: next.sites } : null;
}
