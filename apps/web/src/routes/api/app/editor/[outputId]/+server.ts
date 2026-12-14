import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { selectPrimaryVideo, workspaceBrand } from "@ngomten/content-engine";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { playableVideoSrc } from "$lib/playable-video";
import { asc, eq } from "drizzle-orm";
import { imageDesignForTemplate, templateRegistry } from "@ngomten/template-engine";
import { dragRules, fieldsFor, pageFields, supports } from "$lib/app-preview/kit";
import { SLIDE_LAYOUTS, SLIDE_TYPE_LABELS } from "$lib/slide-layouts";
import { pickerImages } from "$lib/picker-images";
import { previewKit } from "$lib/server/app-preview-kit";

/**
 * GET — what the Android app's native editor needs for one output: the output (template, config,
 * updatedAt for the save's conflict check), whether the native editor draws its template, the
 * workspace brand, the content's media, the Reels Card insert images, the panels' fields, the drag
 * rules, and the preview kit to load.
 */
export const GET: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspace(locals);
  await outputInWorkspace(params.outputId, workspace.id);
  const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.outputId)).limit(1);
  if (!output) return json({ error: "NotFound", message: "Desain tidak ditemukan." }, { status: 404 });
  const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, output.contentId));
  const sources = assets.filter((asset) => asset.role !== "render" && !asset.outputId);
  const video = selectPrimaryVideo(sources);
  const picture = video ? null : sources.find((asset) => asset.type === "image");
  const config = (output.config && typeof output.config === "object" ? output.config : {}) as Record<string, any>;
  const kit = await previewKit();
  const pages = output.type === "carousel" ? await imagePages(output.id, output.templateId || "", sources) : null;
  return json({
    output: { id: output.id, contentId: output.contentId, name: output.name, type: output.type, status: output.status, templateId: output.templateId, config, updatedAt: output.updatedAt },
    supported: pages ? pages.supported : supports(output.templateId || "", config),
    // Image outputs (carousel or single image): the pages and what the page editor offers.
    pages,
    // The panels' controls and what a drag on each part changes (kit.ts).
    fields: fieldsFor(output.templateId || "", config),
    drag: dragRules(output.templateId || "", config),
    brand: await workspaceBrand(workspace.id),
    // assetId: the timeline's audio wave (GET /api/content/:id/assets/:assetId/waveform); duration in seconds when known.
    media: video ? { url: playableVideoSrc(video), type: "video", assetId: video.id, duration: video.duration ?? null } : picture ? { url: `/api/storage/${picture.storageKey}`, type: "image" } : null,
    insertImages: Object.fromEntries(sources.filter((asset) => asset.type === "image" && asset.storageKey).map((asset) => [asset.id, `/api/storage/${asset.storageKey}`])),
    kit: { version: kit.version, url: `/api/app/preview-kit.js?v=${kit.version}` },
  }, { headers: { "Cache-Control": "no-store" } });
};

/** The image designs the app's page editor draws (the rest open in the web editor). */
const NATIVE_PAGE_DESIGNS = ["classic", "clean", "stiker"];

/**
 * An image output's pages for the app: its design and size, the pages in order (type, content,
 * page style), the text fields of every page type it can hold, the layouts "Tambah halaman" offers
 * (as the web editor filters them) and the content's pictures for the image slots.
 */
async function imagePages(outputId: string, templateId: string, sources: Array<typeof schema.mediaAssets.$inferSelect>) {
  const design = imageDesignForTemplate(templateId) || "";
  const template = templateRegistry.get(templateId);
  const slideTypes = Object.keys(template?.slideTypes || {});
  const slides = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, outputId)).orderBy(asc(schema.carouselSlides.position));
  const supportsFullImage = ["classic", "spotlight", "cinema", "notes", "news-poster", "single-image"].includes(design);
  const layouts = SLIDE_LAYOUTS.filter((layout) => (layout.type !== "fullImage" || supportsFullImage) && slideTypes.includes(layout.type))
    .map((layout) => ({ type: layout.type, label: layout.label, description: layout.description, group: layout.group ?? null }));
  const types = [...new Set([...slideTypes, ...slides.map((slide) => slide.templateSlideType)])];
  const images = sources.filter((asset) => asset.type === "image" && asset.storageKey);
  return {
    supported: NATIVE_PAGE_DESIGNS.includes(design),
    design,
    size: template?.dimensions || { width: 1080, height: 1350 },
    slides: slides.map((slide) => ({ id: slide.id, type: slide.templateSlideType, content: slide.content, styleOverrides: slide.styleOverrides ?? null })),
    fields: Object.fromEntries(types.map((type) => [type, pageFields(templateId, design, type)])),
    typeLabels: SLIDE_TYPE_LABELS,
    layouts,
    images: pickerImages(images).map((image, index) => ({ ...image, storageKey: images[index].storageKey })),
  };
}

