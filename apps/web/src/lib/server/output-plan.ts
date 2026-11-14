import { IMAGE_DESIGNS, LAYERS_REEL_STYLE, ngobrolinCarouselSlides, ngobrolinLayoutFor, mokulturKitCarouselSlides, mokulturKitLayoutFor, cleanLayoutFor, LAYERS_REEL_TEMPLATE_ID, LAYERS_TEMPLATE_ID, RANKING_FORMATS, RANKING_LIST_ID, defaultRankingContent, layerDocPages, layerOutputConfig, type LayerDoc, type WorkspaceBrand } from "@mokusocial/template-engine";
import { VIDEO_OUTPUT_TEMPLATES, isLayerChoice, type OutputRequest } from "../output-formats";

/** A template builder design an output request names ("layer:<id>"), loaded by the caller. */
export interface LayerTemplateSource { id: string; name: string; doc: LayerDoc }

type SlideType = "cover" | "textImage" | "quote" | "closing";
export interface CreateOutputInput {
  contentId: string;
  type: "video" | "carousel";
  name: string;
  templateId?: string;
  config?: Record<string, unknown>;
  initialSlides?: Array<{ templateSlideType: SlideType; content: Record<string, unknown>; styleOverrides?: Record<string, unknown> }>;
}
/** The one output-creation path (contentEngine.createOutput) layers template defaults; callers only add seeds. */
export type CreateOutput = (input: CreateOutputInput) => Promise<{ id: string; type: string; name: string }>;

const NEWS_NEW_ID = "tmpl_mokultur_news_new_images";

/** Pages that start without a credit take the article's site name ("Variety") as their "Sumber". */
export function withSourceCredit(input: CreateOutputInput, source: string | undefined): CreateOutputInput {
  // The Mokultur kit's Ulasan and Hot Take use that line for the platform and the call.
  const ownLine = ["ulasan", "hottake"].includes(mokulturKitLayoutFor(input.templateId) || "");
  if (!source || ownLine) return input;
  return { ...input, initialSlides: input.initialSlides?.map((slide) => (slide.content.source ? slide : { ...slide, content: { ...slide.content, source } })) };
}

/**
 * Draft for an image output (single image or carousel) seeded from the
 * content: one slide per source image, or one placeholder cover when the
 * source has no images yet (links, text, video uploads).
 */
export function buildImageOutputInput(input: {
  contentId: string;
  imageMode: "single" | "carousel";
  imageTemplateId: string;
  variantId?: string;
  sourceAssetIds: string[];
  title: string;
  summary: string;
  author?: string;
  extraConfig?: Record<string, unknown>;
  /** The content's workspace brand: News New starts with its tagline as the highlight. */
  brand?: Pick<WorkspaceBrand, "tagline">;
}): CreateOutputInput {
  const variantId = input.variantId || "classic";
  const { contentId, imageMode, imageTemplateId, sourceAssetIds, title, summary } = input;
  const isNewsNew = imageTemplateId === NEWS_NEW_ID;
  const initialNewsContent = {
    badge: input.brand?.tagline || "",
    title,
    subtitle: summary,
    source: "",
    image: sourceAssetIds[0] || "",
    secondaryImage: sourceAssetIds[1] || "",
    tertiaryImage: sourceAssetIds[2] || "",
    cropX: 50, cropY: 50, secondaryCropX: 50, secondaryCropY: 50, tertiaryCropX: 50, tertiaryCropY: 50,
  };
  // The Mokultur kit's badge is a score, an episode number or a tag label: it starts empty.
  const kitBadge = mokulturKitLayoutFor(imageTemplateId) || cleanLayoutFor(imageTemplateId) ? "" : "KULTUR";
  const slideImages = sourceAssetIds.length > 0 ? sourceAssetIds : imageMode === "carousel" ? ["", ""] : [""];
  // Ngobrolin carousels start as their five pages; more source images add items before the last page.
  const nkLayout = imageMode === "carousel" ? ngobrolinLayoutFor(imageTemplateId) : undefined;
  const mkLayout = imageMode === "carousel" ? mokulturKitLayoutFor(imageTemplateId) : undefined;
  // The Mokultur kit's KYC carousel starts the same way: cover, isi pages, the CTA page.
  const nkTypes: ("cover" | "textImage" | "quote" | "closing")[] = nkLayout ? ngobrolinCarouselSlides(nkLayout) : mkLayout ? mokulturKitCarouselSlides(mkLayout) : [];
  while (nkTypes.length > 1 && nkTypes.length < sourceAssetIds.length) nkTypes.splice(nkTypes.length - 1, 0, "textImage");
  // Ranking List: one cover whose rows take the source images in order (four sample rows at least).
  const isRanking = imageTemplateId === RANKING_LIST_ID;
  const slides = isRanking
    ? [{ templateSlideType: "cover" as const, content: defaultRankingContent(sourceAssetIds.slice(0, RANKING_FORMATS["4:5"].maxRows)) as unknown as Record<string, unknown>, styleOverrides: { variantId } }]
    : isNewsNew
    ? [{ templateSlideType: "cover" as const, content: initialNewsContent, styleOverrides: { variantId } }]
    : nkTypes.length > 1
    ? nkTypes.map((type, index) => ({
        templateSlideType: type,
        content: { ...(type === "cover" ? { badge: "", title } : type === "textImage" ? { heading: "", body: "" } : {}), image: sourceAssetIds[index] || "", source: "" },
        styleOverrides: { variantId },
      }))
    : slideImages.map((assetId, index) => ({
        templateSlideType: index === 0 ? "cover" as const : "textImage" as const,
        content: index === 0
          ? { badge: kitBadge, title, image: assetId, source: "", ...(imageTemplateId === "tmpl_mokultur_single_image" ? { author: input.author || "", bylinePrefix: "Oleh" } : {}) }
          : { badge: kitBadge, heading: title, body: summary, image: assetId, source: "" },
        styleOverrides: { variantId },
      }));
  return {
    contentId,
    type: "carousel",
    name: `${imageMode === "single" ? "Gambar Tunggal" : "Carousel"}: ${IMAGE_DESIGNS.find((template) => template.id === imageTemplateId)?.name || "Template Gambar"}`,
    templateId: imageTemplateId,
    config: {
      imageMode, imageTemplateId, variantId, sourceAssetIds,
      autoGenerated: true, aiSynced: false, aspectRatio: "4:5",
      ...(isNewsNew ? { autoSeed: initialNewsContent } : {}),
      ...input.extraConfig,
    },
    initialSlides: slides,
  };
}

/**
 * Draft for a template builder design: a single image (the first page design), or a carousel with
 * one slide per page design (more source images repeat the last page design).
 */
export function buildLayerOutputInput(input: {
  contentId: string;
  imageMode: "single" | "carousel";
  template: LayerTemplateSource;
  sourceAssetIds: string[];
  title: string;
  summary: string;
}): CreateOutputInput {
  const pages = layerDocPages(input.template.doc);
  const carousel = input.imageMode === "carousel";
  const count = carousel ? Math.max(pages.length, input.sourceAssetIds.length) : 1;
  const initialSlides = Array.from({ length: count }, (_, index) => {
    const page = pages[Math.min(index, pages.length - 1)];
    return {
      templateSlideType: "cover" as const,
      content: {
        badge: "KULTUR", title: index === 0 ? input.title : "", subtitle: index === 0 ? "" : input.summary, source: "",
        image: input.sourceAssetIds[index] || "", secondaryImage: carousel ? "" : input.sourceAssetIds[1] || "",
        tertiaryImage: carousel ? "" : input.sourceAssetIds[2] || "",
        cropX: 50, cropY: 50, ...(page.id ? { layerPage: page.id } : {}),
      },
    };
  });
  return {
    contentId: input.contentId,
    type: "carousel",
    name: `${carousel ? "Carousel" : "Gambar Tunggal"}: ${input.template.name}`,
    templateId: LAYERS_TEMPLATE_ID,
    config: {
      imageMode: input.imageMode, imageTemplateId: LAYERS_TEMPLATE_ID, variantId: "classic", sourceAssetIds: input.sourceAssetIds,
      autoGenerated: true, aiSynced: false, ...layerOutputConfig(input.template),
    },
    initialSlides,
  };
}

/** A reel dressed in a 9:16 builder design: the video goes in its video layer (or fills the canvas). */
export function buildLayerReelOutputInput(input: { contentId: string; template: LayerTemplateSource; mediaAssetId?: string }): CreateOutputInput {
  return {
    contentId: input.contentId,
    type: "video",
    name: `${input.template.name} Reel`,
    templateId: LAYERS_REEL_TEMPLATE_ID,
    config: {
      layoutStyle: LAYERS_REEL_STYLE, variantId: "classic", autoGenerated: true, aiSynced: false, mediaDuration: 10,
      ...layerOutputConfig(input.template), ...(input.mediaAssetId ? { mediaAssetId: input.mediaAssetId } : {}),
    },
  };
}

/** Image ids a request may use: a single image keeps only what its template can hold. */
export function sourceIdsForRequest(request: OutputRequest, sourceAssetIds: string[]): string[] {
  if (request.format !== "single") return sourceAssetIds;
  const maximum = isLayerChoice(request.templateId) ? 3 : IMAGE_DESIGNS.find((template) => template.id === request.templateId)?.maxSingleSources || 1;
  return sourceAssetIds.slice(0, maximum);
}

/**
 * Outputs requested on /content/new. Each one is marked `requestedAtCreate`
 * so the worker syncs AI copy into it and does not add its own default draft.
 */
export function buildRequestedOutputInputs(input: {
  contentId: string;
  requests: OutputRequest[];
  title: string;
  summary: string;
  author?: string;
  /** Source images in order (image uploads); empty for links, text and video. */
  sourceAssetIds?: string[];
  /** Uploaded video to use as the reel's media, when known at creation. */
  videoAssetId?: string;
  /** The content's workspace brand (texts for seeded copy). */
  brand?: Pick<WorkspaceBrand, "tagline">;
  /** Builder designs the requests name, by "layer:<id>" (requests for missing ones are skipped). */
  layerTemplates?: Map<string, LayerTemplateSource>;
}): CreateOutputInput[] {
  const sourceAssetIds = input.sourceAssetIds || [];
  return input.requests.map((request): CreateOutputInput | null => {
    if (request.format === "video" && isLayerChoice(request.templateId)) {
      const template = input.layerTemplates?.get(request.templateId);
      if (!template || template.doc.format !== "9:16") return null;
      const draft = buildLayerReelOutputInput({ contentId: input.contentId, template, mediaAssetId: input.videoAssetId || sourceAssetIds[0] });
      return { ...draft, config: { ...draft.config, requestedAtCreate: true } };
    }
    if (request.format === "video") {
      const template = VIDEO_OUTPUT_TEMPLATES.find((item) => item.id === request.templateId);
      const mediaAssetId = input.videoAssetId || sourceAssetIds[0];
      return {
        contentId: input.contentId,
        type: "video",
        name: `${template?.name || "Video"} Reel`,
        templateId: request.templateId,
        config: { autoGenerated: true, aiSynced: false, aspectRatio: "9:16", requestedAtCreate: true, ...(mediaAssetId ? { mediaAssetId } : {}) },
      };
    }
    const ids = sourceIdsForRequest(request, sourceAssetIds);
    if (isLayerChoice(request.templateId)) {
      const template = input.layerTemplates?.get(request.templateId);
      if (!template) return null;
      const draft = buildLayerOutputInput({ contentId: input.contentId, imageMode: request.format, template, sourceAssetIds: ids, title: input.title, summary: input.summary });
      return { ...draft, config: { ...draft.config, requestedAtCreate: true, autoSeed: { title: input.title, source: "" } } };
    }
    const draft = buildImageOutputInput({
      contentId: input.contentId,
      imageMode: request.format,
      imageTemplateId: request.templateId,
      sourceAssetIds: ids,
      title: input.title,
      summary: input.summary,
      author: input.author,
      brand: input.brand,
    });
    const isNewsNew = request.templateId === NEWS_NEW_ID;
    return {
      ...draft,
      config: {
        ...draft.config,
        requestedAtCreate: true,
        // The worker replaces seeded copy with the AI headline/source while it is untouched.
        // A ranking list's title is the list's name ("WEEKLY ANIME RATING"), never the story headline.
        ...(isNewsNew || request.templateId === RANKING_LIST_ID ? {} : { autoSeed: { title: input.title, source: "" } }),
      },
    };
  }).filter((item): item is CreateOutputInput => item !== null);
}

export async function createRequestedOutputs(inputs: CreateOutputInput[], createOutput: CreateOutput) {
  const created = [];
  // Sequential: createOutput may insert a missing template row, which must not race.
  for (const input of inputs) created.push(await createOutput(input));
  return created;
}
