import { db, schema } from "@ngomten/database";
import { eq, and, asc, inArray } from "drizzle-orm";
import {
  WorkIdentitySchema, workIdentityValues, WORK_IDENTITY_KEYS, type WorkIdentity,
  ContentType,
  ContentStatus,
  OutputStatus,
  JobType,
  JobStatus,
  type ContentTypeValue,
  parseVideoLink,
  isVideoPlatformDisabled,
  DISABLED_VIDEO_PLATFORM_MESSAGE,
} from "@ngomten/shared";
import { identityWithReference } from "@ngomten/caption-engine/src/reference";
import { templateRegistry, imageDesignForTemplate, bincangCarouselSlides, bincangLayoutFor, stikerCarouselSlides, stikerLayoutFor, familyStartPages, familyTemplate, resolveTemplateConfig, isReelsCard, validateReelsCard, isMusicTemplate, isMusicLayout, validateMusicLayout, isReelsDesign, validateReelsDesign, isHighlight, validateHighlight, isClassicWhiteReels, validateClassicWhiteLayout, applyBrandKit, brandKitFamilyFor, brandKitDesignFor, brandKitForNewImage, normalizeBrandKit, validateBrandKit, type BrandKit } from "@ngomten/template-engine";
import { createHash } from "node:crypto";
import { getStorageProvider } from "@ngomten/storage";
export * from "./image-content";
export * from "./source-monitors";
export * from "./source-drafts-group";
export * from "./source-drafts-topics";
export * from "./image-slots";
export * from "./workspaces";
export * from "./render-leases";
export * from "./render-cancel";
export * from "./output-copy";
export * from "./caption-sync";
export * from "./caption-choice";
export * from "./image-credit";
export * from "./content-type";
export * from "./finished-work";
export * from "./weekly-releases";
export * from "./content-title";
export * from "./content-trash";
export * from "./asset-trash";
export * from "./media-purge";
export * from "./content-archive";
export * from "./after-publish";
import { fillEmptyImageSlots } from "./image-slots";
import { workspaceBrand, workspaceIdForContent, workspaceIdForJobPayload, workspaceTemplateDefaults } from "./workspaces";

export interface ContentSourceInput {
  sourceType: "x" | "upload" | "text" | string;
  sourceUrl?: string;
  sourceText?: string;
  context?: string;
  workIdentity?: WorkIdentity;
  uploadBytes?: Uint8Array;
  originalFilename?: string;
}

function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizedText(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function buildSourceKey(input: ContentSourceInput): string {
  if (["x", "youtube", "tiktok", "facebook"].includes(input.sourceType)) {
    const source = parseVideoLink(input.sourceUrl || "");
    if (!source || source.platform !== input.sourceType) throw new Error("A supported post or video URL is required");
    return source.sourceKey;
  }

  if (input.sourceType === "upload") {
    if (!input.uploadBytes?.byteLength) throw new Error("A source file is required");
    return `upload:sha256:${sha256(input.uploadBytes)}`;
  }

  const text = normalizedText(input.sourceText || "");
  if (!text) throw new Error("Source text is required");
  return `text:sha256:${sha256(text)}`;
}

/**
 * A new content's name. Links have none yet (null, 0045): the AI caption or a person names them and
 * the UI shows "X Post 1890…" meanwhile (displayTitle). Uploads keep the file's name, text its
 * first line.
 */
export function deriveInitialTitle(input: ContentSourceInput): string | null {
  if (["x", "youtube", "tiktok", "facebook"].includes(input.sourceType)) return null;
  if (input.sourceType === "upload") {
    const filename = input.originalFilename?.trim() || "Uploaded Content";
    return filename.replace(/\.[^.]+$/, "");
  }
  return input.sourceText?.trim().split(/\r?\n/)[0]?.slice(0, 512) || "Manual Content";
}

export function selectPrimaryVideo<T extends { type: string }>(assets: T[]): T | undefined {
  return assets.find((asset) => asset.type === "video");
}

export function inferMediaType(mimeType: string, filename: string): "video" | "image" | "document" {
  if (mimeType.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(filename)) {
    return "video";
  }
  if (mimeType.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif)$/i.test(filename)) {
    return "image";
  }
  return "document";
}

/** Invalid create request; HTTP callers map it to 400. */
export class ContentInputError extends Error {}

export function getContentCompletionStatus(input: {
  hasVideo: boolean;
  hasImage?: boolean;
  captionSucceeded: boolean;
}): string {
  if (!input.captionSucceeded) return ContentStatus.CAPTION_FAILED;
  return input.hasVideo || input.hasImage ? ContentStatus.EDITING : ContentStatus.CAPTION_READY;
}

export class ContentEngine {
  // 1. Audit Logging helper (Section 75)
  /**
   * Put the content's video frames (media role "frame") into empty image slots of one
   * carousel/single-image output. Returns how many slides changed; never overwrites a slot.
   */
  async fillImageSlotsFromFrames(outputId: string): Promise<number> {
    const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId)).limit(1);
    if (!output || output.type !== ContentType.CAROUSEL) return 0;
    const frames = await db.select().from(schema.mediaAssets)
      .where(and(eq(schema.mediaAssets.contentId, output.contentId), eq(schema.mediaAssets.role, "frame")));
    if (!frames.length) return 0;
    const frameIds = frames.sort((a, b) => Number(a.metadata?.order ?? 0) - Number(b.metadata?.order ?? 0)).map((frame) => frame.id);
    const slides = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, outputId));
    const changes = fillEmptyImageSlots(slides.map((slide) => ({ ...slide, content: (slide.content || {}) as Record<string, unknown> })), frameIds);
    for (const { slide, content } of changes) {
      await db.update(schema.carouselSlides).set({ content, updatedAt: new Date() }).where(eq(schema.carouselSlides.id, slide.id));
    }
    return changes.length;
  }

  /**
   * Dress a new output in the default brand kit (Templates → Brand kit → "default").
   * Style keys only; content is never touched. Music Lyrics keeps its own song-card look.
   * Without a default kit (or before migration 0014) the config is returned unchanged.
   */
  async withDefaultBrandKit<T extends { type: string; templateId?: string | null; config: Record<string, any> }>(output: T, workspaceId: string | null | undefined): Promise<Record<string, any>> {
    if (isMusicTemplate(output.templateId) || isMusicTemplate(output.config?.layoutStyle)) return output.config;
    // Reels Quote / Compare / Facts take their look from the template and the workspace brand only.
    if (isReelsDesign(output.templateId) || isReelsDesign(output.config?.layoutStyle)) return output.config;
    const family = brandKitFamilyFor(output);
    if (!family || !workspaceId) return output.config;
    if (family === "easy-image") return output.config;
    let kit: BrandKit | null = null;
    try {
      // The default kit of the content's own workspace; another media's kit never applies.
      const [record] = await db.select().from(schema.brandKits)
        .where(and(eq(schema.brandKits.workspaceId, workspaceId), eq(schema.brandKits.isDefault, true))).limit(1);
      if (record && !validateBrandKit(record.config)) kit = normalizeBrandKit(record.config as BrandKit);
      if (!kit) return output.config;
      // Images keep their template's look unless the kit says "Pakai juga untuk gambar baru". Then
      // only colours and fonts go into config.editorialStyle, where a carousel's style lives (the
      // kit once landed on config.headline/summary/source, which changed nothing and broke code
      // reading config.headline as text). The editor's "Brand kit" action applies a whole kit.
      if (family === "editorial") {
        const editorialStyle = kit.newImages ? brandKitForNewImage(output.config.editorialStyle, kit, brandKitDesignFor(output.templateId)) : null;
        return editorialStyle ? { ...output.config, editorialStyle, brandKitId: record.id } : output.config;
      }
      return { ...applyBrandKit(family, output.config, kit, { design: brandKitDesignFor(output.templateId) }), brandKitId: record.id };
    } catch (error: any) {
      console.warn("[ContentEngine] Default brand kit not applied:", error?.message || error);
      return output.config;
    }
  }

  async logAudit(
    eventType: string,
    entityType: string,
    entityId: string,
    actorId: string = "system",
    details: Record<string, unknown> = {}
  ) {
    await db.insert(schema.auditLogs).values({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      eventType,
      entityType,
      entityId,
      actorId,
      details,
      // DB default is the server time (WIB); timestamps are UTC (drizzle).
      createdAt: new Date(),
    });
  }

  // 2. Job Enqueuing helper (Section 42-43)
  async enqueueJob(
    type: string,
    payload: Record<string, unknown>,
    scheduledAt: Date = new Date(),
    /** maxAttempt 1: a job a person retries themselves (no automatic second AI call). */
    options: { maxAttempt?: number } = {},
  ) {
    const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    // Jobs act on content: record its workspace so the dashboard and jobs page can scope them.
    const workspaceId = await workspaceIdForJobPayload(payload).catch(() => null);
    const job = {
      id,
      workspaceId,
      type,
      status: JobStatus.PENDING,
      payload,
      attempt: 0,
      maxAttempt: Math.max(1, Math.round(options.maxAttempt ?? 3)),
      scheduledAt,
      createdAt: new Date(),
    };

    await db.insert(schema.jobs).values(job);
    return job;
  }

  // 3. Content Operations — one canonical source per content
  async createContent(input: ContentSourceInput & {
    /** The workspace the content belongs to; the same source may exist once per workspace. */
    workspaceId: string;
    sourceKey?: string;
    title?: string;
    sourceType: string;
    createdBy?: string;
    enqueueProcessing?: boolean;
  }) {
    if (!input.workspaceId) throw new Error("workspaceId is required to create content");
    // An upload may come without context or text: the worker then leaves the caption to the editor.
    // A labelled line in the reference or the pasted text ("Anime: Frieren") is the Identitas when none was filled.
    const given = identityWithReference(input.workIdentity, input.context, input.sourceText);
    const identity = given ? WorkIdentitySchema.parse(given) : undefined;
    const sourceKey = input.sourceKey || buildSourceKey(input);
    const sameSource = and(eq(schema.contents.workspaceId, input.workspaceId), eq(schema.contents.sourceKey, sourceKey));

    const [existing] = await db
      .select()
      .from(schema.contents)
      .where(sameSource)
      .limit(1);
    if (existing) return { content: existing, created: false };

    const id = `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const content = {
      id,
      workspaceId: input.workspaceId,
      sourceKey,
      title: input.title?.trim() || deriveInitialTitle(input),
      sourceType: input.sourceType,
      sourceUrl: input.sourceUrl || null,
      sourceExternalId: null,
      sourceText: input.sourceText || null,
      context: input.context || null,
      contentStatus: ContentStatus.DRAFT,
      createdBy: input.createdBy || "usr_admin",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    try {
      await db.transaction(async tx => {
        await tx.insert(schema.contents).values(content);
        if (identity) {
          const rows = this.identityRows(id, identity);
          if (rows.length) await tx.insert(schema.contentMetadata).values(rows);
        }
      });
    } catch (error: any) {
      if (error?.code !== "ER_DUP_ENTRY" && error?.cause?.code !== "ER_DUP_ENTRY") throw error;
      const [duplicate] = await db
        .select()
        .from(schema.contents)
        .where(sameSource)
        .limit(1);
      if (duplicate) return { content: duplicate, created: false };
      throw error;
    }

    await this.logAudit("content.created", "content", id, input.createdBy, {
      title: content.title,
      sourceType: input.sourceType,
      sourceKey,
    });

    if (input.enqueueProcessing !== false) {
      await this.enqueueJob(JobType.CONTENT_PROCESS, {
        contentId: id,
      });
    }

    return { content, created: true };
  }

  /**
   * Link or text content, validated the same way for every caller: POST /api/content
   * ("Dari link" / text) and the source monitor worker.
   */
  async createFromSource(input: {
    workspaceId: string;
    sourceType?: unknown;
    sourceUrl?: unknown;
    sourceText?: unknown;
    context?: unknown;
    workIdentity?: WorkIdentity;
    createdBy: string;
    sourceKey?: string;
    title?: string;
    /** false when the caller creates outputs first and enqueues processing itself. */
    enqueueProcessing?: boolean;
  }) {
    const sourceType = input.sourceType === "manual" ? "text" : typeof input.sourceType === "string" && input.sourceType ? input.sourceType : "x";
    if (!["x", "url", "text"].includes(sourceType)) {
      throw new ContentInputError("sourceType must be url, x, text, or a multipart upload");
    }
    const videoLink = sourceType === "url" || sourceType === "x" ? parseVideoLink(input.sourceUrl as string) : null;
    if (isVideoPlatformDisabled(videoLink)) throw new ContentInputError(DISABLED_VIDEO_PLATFORM_MESSAGE);
    if ((sourceType === "url" || sourceType === "x") && (!videoLink || (sourceType === "x" && videoLink.platform !== "x"))) {
      throw new ContentInputError("Masukkan link post atau video publik dari X, TikTok, atau Facebook.");
    }
    const sourceText = typeof input.sourceText === "string" ? input.sourceText : undefined;
    if (sourceType === "text" && !sourceText?.trim()) {
      throw new ContentInputError("Source text is required");
    }
    return this.createContent({
      workspaceId: input.workspaceId,
      sourceType: videoLink?.platform || sourceType,
      workIdentity: input.workIdentity,
      sourceUrl: videoLink?.url,
      sourceText,
      context: typeof input.context === "string" ? input.context : undefined,
      createdBy: input.createdBy,
      ...(input.sourceKey ? { sourceKey: input.sourceKey } : {}),
      ...(input.title ? { title: input.title } : {}),
      ...(input.enqueueProcessing === false ? { enqueueProcessing: false } : {}),
    });
  }

  private identityRows(contentId: string, identity: WorkIdentity) {
    const now = new Date();
    return Object.entries(workIdentityValues(identity)).map(([key, value]) => ({
      id: `cmd_${crypto.randomUUID()}`, contentId, category: "production", key, value,
      sourceName: "manual", confidence: 1, verifiedAt: now, createdAt: now,
    }));
  }

  async saveWorkIdentity(contentId: string, input: WorkIdentity) {
    const identity = WorkIdentitySchema.parse(input);
    await db.transaction(async tx => {
      // Replace the editable identity as a set, including cleared season/format.
      await tx.delete(schema.contentMetadata).where(and(
        eq(schema.contentMetadata.contentId, contentId),
        inArray(schema.contentMetadata.key, WORK_IDENTITY_KEYS),
      ));
      const rows = this.identityRows(contentId, identity);
      if (rows.length) await tx.insert(schema.contentMetadata).values(rows);
    });
  }

  // 4. Output Operations (Section 7, 13)
  async createOutput(input: {
    contentId: string;
    /** Optional check: the content's workspace (template defaults and brand kit always come from it). */
    workspaceId?: string;
    type: ContentTypeValue;
    name: string;
    templateId?: string;
    config?: Record<string, unknown>;
    initialSlides?: Array<{
      templateSlideType: "cover" | "textImage" | "quote" | "closing";
      content: Record<string, unknown>;
      styleOverrides?: Record<string, unknown>;
    }>;
  }) {
    const workspaceId = await workspaceIdForContent(input.contentId);
    if (!workspaceId) throw new Error(`Content ${input.contentId} not found`);
    if (input.workspaceId && input.workspaceId !== workspaceId) throw new Error("Content belongs to another workspace");
    const id = `out_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const template = input.templateId
      ? templateRegistry.get(input.templateId)
      : input.type === ContentType.CAROUSEL
      ? templateRegistry.get("editorial-v1")
      : templateRegistry.get("reel-v1");

    let templateRecord: any = null;
    if (template) {
      [templateRecord] = await db.select().from(schema.templates).where(eq(schema.templates.id, template.id)).limit(1);
      if (!templateRecord) {
        const defaultConfig = resolveTemplateConfig(template.slug, template.dimensions);
        await db.insert(schema.templates).values({
          id: template.id, slug: template.slug, name: template.name, type: template.type,
          renderer: template.renderer, version: 1, defaultConfig,
          schema: { slideTypes: Object.keys(template.slideTypes || {}) }, isActive: true,
        });
        [templateRecord] = await db.select().from(schema.templates).where(eq(schema.templates.id, template.id)).limit(1);
      }
    }
    // The workspace's saved default, not the catalogue's: each media keeps its own look.
    // Canvas size underneath, as the catalogue row is seeded, so an empty workspace default still has it.
    const storedTemplateConfig = template ? { ...template.dimensions, ...(await workspaceTemplateDefaults(workspaceId, template.id)) } : {};
    if (isReelsCard(template?.id) && (!templateRecord?.isActive || input.type !== "video")) {
      throw new Error("Template Reels Card harus aktif dan menggunakan output video.");
    }
    if (isHighlight(template?.id) && (!templateRecord?.isActive || input.type !== "video")) {
      throw new Error("Template Highlight harus aktif dan menggunakan output video.");
    }
    if (isMusicLayout(template?.id) && (!templateRecord?.isActive || input.type !== "video")) {
      throw new Error("Template musik harus aktif dan menggunakan output video.");
    }
    if (isReelsDesign(template?.id) && (!templateRecord?.isActive || input.type !== "video")) {
      throw new Error("Template reels ini harus aktif dan menggunakan output video.");
    }
    // Brand texts (category, watermark, tagline, music badge) sit under the workspace default.
    const templateConfig = template ? resolveTemplateConfig(template.slug, storedTemplateConfig, undefined, await workspaceBrand(workspaceId)) : {};
    const output = {
      id,
      contentId: input.contentId,
      type: input.type,
      name: input.name,
      status: OutputStatus.DRAFT,
      templateId: template?.id || null,
      templateVersion: templateRecord?.version || 1,
      config: { ...templateConfig, ...input.config },
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    output.config = await this.withDefaultBrandKit(output, workspaceId);
    if (isReelsCard(output.templateId) || isReelsCard(output.config.layoutStyle)) {
      const issue = validateReelsCard(output.config);
      if (issue) throw new Error(issue);
    }
    if (isHighlight(output.templateId) || isHighlight(output.config.layoutStyle)) {
      const issue = validateHighlight(output.config);
      if (issue) throw new Error(issue);
    }
    if (isMusicLayout(output.templateId) || isMusicLayout(output.config.layoutStyle)) {
      const issue = validateMusicLayout(output.config);
      if (issue) throw new Error(issue);
    }
    if (isReelsDesign(output.templateId) || isReelsDesign(output.config.layoutStyle)) {
      const issue = validateReelsDesign(output.config);
      if (issue) throw new Error(issue);
    }
    if (isClassicWhiteReels(output.templateId) || isClassicWhiteReels(output.config.layoutStyle)) {
      const issue = validateClassicWhiteLayout(output.config);
      if (issue) throw new Error(issue);
    }
    await db.insert(schema.contentOutputs).values(output);

    await this.logAudit("output.created", "content_output", id, "system", {
      type: input.type,
      name: input.name,
    });

    // If it's a carousel, automatically create the 4 standard starter slides
    if (input.type === ContentType.CAROUSEL) {
      if (input.initialSlides?.length) {
        for (let index = 0; index < input.initialSlides.length; index++) {
          const slide = input.initialSlides[index];
          await db.insert(schema.carouselSlides).values({
            id: `sld_${Date.now()}_${index + 1}_${Math.random().toString(36).slice(2, 5)}`,
            outputId: id,
            position: index + 1,
            templateSlideType: slide.templateSlideType,
            content: slide.content,
            styleOverrides: slide.styleOverrides || {},
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
      } else {
        await this.initDefaultCarouselSlides(id, template?.slug || "editorial-v1");
      }
      // Outputs added to a video content start with its frames instead of empty image slots.
      // Older video contents have no frames yet: the worker extracts them, then fills the slots.
      const filled = await this.fillImageSlotsFromFrames(id).catch((error) => { console.warn("[ContentEngine] Frame fill skipped:", error?.message || error); return -1; });
      if (filled === 0) {
        const media = await db.select({ role: schema.mediaAssets.role, type: schema.mediaAssets.type }).from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, input.contentId));
        if (media.some((asset) => asset.role === "source" && asset.type === "video") && !media.some((asset) => asset.role === "frame")) {
          await this.enqueueJob(JobType.MEDIA_FRAMES, { contentId: input.contentId }).catch(() => undefined);
        }
      }
    }

    return output;
  }

  // 5. Carousel Slide Operations (Section 21)
  async initDefaultCarouselSlides(outputId: string, templateSlug: string = "editorial-v1") {
    const imageDesign = imageDesignForTemplate(templateRegistry.get(templateSlug)?.id);
    // Bincang: a carousel starts as its five slides (bincangCarouselSlides), a post as one page.
    const bincang = imageDesign === "bincang" ? bincangCarouselSlides(bincangLayoutFor(templateRegistry.get(templateSlug)?.id))
      // The Stiker kit's KYC carousel: cover, four isi pages, the CTA page.
      : imageDesign === "stiker" ? stikerCarouselSlides(stikerLayoutFor(templateRegistry.get(templateSlug)?.id)) : null;
    // Cahaya and Arcade: the pages with their arrangement (glass below, a number, glass above).
    const family = familyTemplate(templateRegistry.get(templateSlug)?.id);
    const familyPages = family ? familyStartPages(family) : null;
    const slideTypes: ("cover" | "textImage" | "quote" | "closing")[] = familyPages ? familyPages.map((page) => page.type) : bincang ? [...bincang] : imageDesign === "news-new" || imageDesign === "fact-card" || imageDesign === "news-poster" || imageDesign === "single-image" || imageDesign === "quote-card" || imageDesign === "tweet-card" || imageDesign === "ranking-list" || imageDesign === "layers" ? ["cover"] : imageDesign ? ["cover", "textImage"] : [
      "cover",
      "textImage",
      "quote",
      "closing",
    ];

    for (let i = 0; i < slideTypes.length; i++) {
      const type = slideTypes[i];
      const partial = templateRegistry.createDefaultSlide(templateSlug, type, i + 1);
      const slideId = `sld_${Date.now()}_${i + 1}_${Math.random().toString(36).slice(2, 5)}`;

      await db.insert(schema.carouselSlides).values({
        id: slideId,
        outputId,
        position: partial.position || i + 1,
        templateSlideType: partial.templateSlideType || type,
        content: partial.content || {},
        styleOverrides: { ...(partial.styleOverrides || {}), ...familyPages?.[i]?.style },
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  /** Opens a place at `index` among an output's pages: those from there on move up one, the last one first. */
  private async makeRoom(pages: Array<{ id: string; position: number }>, index: number) {
    for (const page of pages.slice(index).reverse()) {
      await db.update(schema.carouselSlides).set({ position: page.position + 1, updatedAt: new Date() }).where(eq(schema.carouselSlides.id, page.id));
    }
  }

  /** The pages of an output changed: its rendered files show the old ones, so it is to be rendered again. */
  private async pagesChanged(outputId: string) {
    await db.update(schema.contentOutputs).set({ status: "ready", updatedAt: new Date() }).where(eq(schema.contentOutputs.id, outputId));
  }

  async addSlide(
    outputId: string,
    slideType: string,
    content: Record<string, unknown> = {},
    insertAfterSlideId?: string,
    /** The page's own look; `restore` puts a removed page back as it was: its content only, first when no page is named. */
    options: { styleOverrides?: Record<string, unknown>; restore?: boolean } = {}
  ) {
    const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId)).limit(1);
    if (!output) throw new Error(`Output ${outputId} not found`);
    const existing = await db
      .select()
      .from(schema.carouselSlides)
      .where(eq(schema.carouselSlides.outputId, outputId))
      .orderBy(asc(schema.carouselSlides.position));

    const insertionIndex = insertAfterSlideId ? existing.findIndex((slide) => slide.id === insertAfterSlideId) + 1 : options.restore ? 0 : existing.length;
    if (insertAfterSlideId && insertionIndex === 0) throw new Error("Slide tujuan tidak ditemukan.");
    const nextPosition = insertionIndex + 1;
    const template = templateRegistry.get(output.templateId || "editorial-v1");
    if (!template?.slideTypes?.[slideType]) throw new Error("Tipe slide tidak didukung oleh template ini.");
    const defaultData = templateRegistry.createDefaultSlide(template.slug, slideType, nextPosition);

    await this.makeRoom(existing, insertionIndex);

    const slideId = `sld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const slide = {
      id: slideId,
      outputId,
      position: nextPosition,
      templateSlideType: slideType,
      content: options.restore ? content : { ...defaultData.content, ...content },
      styleOverrides: options.styleOverrides ?? {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await db.insert(schema.carouselSlides).values(slide);

    await this.logAudit("carousel.slide.created", "carousel_slide", slideId, "system", {
      outputId,
      position: nextPosition,
      slideType,
    });
    await this.pagesChanged(outputId);

    return slide;
  }

  /** A copy of a page, right after it (or after `insertAfterSlideId`: several pages copied together stay together). */
  async duplicateSlide(slideId: string, insertAfterSlideId: string = slideId) {
    const [source] = await db
      .select()
      .from(schema.carouselSlides)
      .where(eq(schema.carouselSlides.id, slideId))
      .limit(1);

    if (!source) throw new Error(`Slide ${slideId} not found`);

    const existing = await db
      .select()
      .from(schema.carouselSlides)
      .where(eq(schema.carouselSlides.outputId, source.outputId))
      .orderBy(asc(schema.carouselSlides.position));

    const index = existing.findIndex((slide) => slide.id === insertAfterSlideId) + 1;
    if (index === 0) throw new Error("Slide tujuan tidak ditemukan.");
    await this.makeRoom(existing, index);

    const newSlideId = `sld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const duplicated = {
      id: newSlideId,
      outputId: source.outputId,
      position: index + 1,
      templateSlideType: source.templateSlideType,
      content: source.content,
      styleOverrides: source.styleOverrides,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await db.insert(schema.carouselSlides).values(duplicated);
    await this.pagesChanged(source.outputId);

    return duplicated;
  }

  async deleteSlide(slideId: string) {
    const [slide] = await db
      .select()
      .from(schema.carouselSlides)
      .where(eq(schema.carouselSlides.id, slideId))
      .limit(1);

    if (!slide) return;

    await db.delete(schema.carouselSlides).where(eq(schema.carouselSlides.id, slideId));

    // Reorder remaining slides
    const remaining = await db
      .select()
      .from(schema.carouselSlides)
      .where(eq(schema.carouselSlides.outputId, slide.outputId))
      .orderBy(asc(schema.carouselSlides.position));

    for (let i = 0; i < remaining.length; i++) {
      await db
        .update(schema.carouselSlides)
        .set({ position: i + 1, updatedAt: new Date() })
        .where(eq(schema.carouselSlides.id, remaining[i].id));
    }
    await this.pagesChanged(slide.outputId);
  }

  async reorderSlides(outputId: string, orderedSlideIds: string[]) {
    for (let i = 0; i < orderedSlideIds.length; i++) {
      await db
        .update(schema.carouselSlides)
        .set({ position: i + 1, updatedAt: new Date() })
        .where(
          and(
            eq(schema.carouselSlides.id, orderedSlideIds[i]),
            eq(schema.carouselSlides.outputId, outputId)
          )
        );
    }
    await this.pagesChanged(outputId);
  }

  // 6. Approval Operation (Section 57)
  async approveContent(input: {
    contentId: string;
    outputId?: string;
    captionId?: string;
    approvedBy: string;
  }) {
    const id = `appr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const approval = {
      id,
      contentId: input.contentId,
      outputId: input.outputId || null,
      captionId: input.captionId || null,
      approvedBy: input.approvedBy,
      approvedAt: new Date(),
      createdAt: new Date(),
    };

    await db.insert(schema.approvals).values(approval);

    // Update content status to APPROVED
    await db
      .update(schema.contents)
      .set({ contentStatus: ContentStatus.APPROVED, updatedAt: new Date() })
      .where(eq(schema.contents.id, input.contentId));

    await this.logAudit("content.approved", "approval", id, input.approvedBy, {
      contentId: input.contentId,
      outputId: input.outputId,
      captionId: input.captionId,
    });

    return approval;
  }

  // 7. Delete Single Content & All Related Data and Media Files
  async deleteContent(contentId: string) {
    // 1. Find outputs to clean up carousel slides
    const outputs = await db
      .select({ id: schema.contentOutputs.id })
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.contentId, contentId));

    for (const output of outputs) {
      await db
        .delete(schema.carouselSlides)
        .where(eq(schema.carouselSlides.outputId, output.id));
    }

    // 2. Delete related tables
    await db.delete(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));
    await db.delete(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, contentId));
    await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId));
    await db.delete(schema.captions).where(eq(schema.captions.contentId, contentId));
    await db.delete(schema.publications).where(eq(schema.publications.contentId, contentId));
    await db.delete(schema.approvals).where(eq(schema.approvals.contentId, contentId));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, contentId));

    // 3. Delete content itself
    await db.delete(schema.contents).where(eq(schema.contents.id, contentId));

    // 4. Remove physical files in storage
    // (the bucket and the server's disk alike: getStorageProvider decides which).
    await getStorageProvider().deletePrefix(`content/${contentId}`).catch((error) => console.warn(`[content] files of ${contentId} not removed:`, error));

    return { success: true };
  }

  // 8. Delete All Content & All Related Data and Media Files
  /**
   * "Hapus Semua Konten" for ONE workspace: its contents with their outputs, slides, assets,
   * captions, publications and files, plus that workspace's jobs. Other workspaces and system
   * jobs (the source monitor poll) are untouched.
   */
  async deleteAllContent(workspaceId: string, actorId = "admin") {
    if (!workspaceId) throw new Error("workspaceId is required to delete content");
    const contentIds = (await db.select({ id: schema.contents.id }).from(schema.contents).where(eq(schema.contents.workspaceId, workspaceId))).map((row) => row.id);
    const count = contentIds.length;

    // Bounded batches keep each IN (...) list small.
    for (let start = 0; start < contentIds.length; start += 200) {
      const ids = contentIds.slice(start, start + 200);
      const outputIds = (await db.select({ id: schema.contentOutputs.id }).from(schema.contentOutputs).where(inArray(schema.contentOutputs.contentId, ids))).map((row) => row.id);
      if (outputIds.length) await db.delete(schema.carouselSlides).where(inArray(schema.carouselSlides.outputId, outputIds));
      await db.delete(schema.publications).where(inArray(schema.publications.contentId, ids));
      await db.delete(schema.contentOutputs).where(inArray(schema.contentOutputs.contentId, ids));
      await db.delete(schema.contentMetadata).where(inArray(schema.contentMetadata.contentId, ids));
      await db.delete(schema.mediaAssets).where(inArray(schema.mediaAssets.contentId, ids));
      await db.delete(schema.captions).where(inArray(schema.captions.contentId, ids));
      await db.delete(schema.approvals).where(inArray(schema.approvals.contentId, ids));
      await db.delete(schema.contents).where(inArray(schema.contents.id, ids));
      // Physical files live under content/<id>/ (renders of client-side renders under renders/<outputId>/).
      const storage = getStorageProvider();
      for (const contentId of ids) await storage.deletePrefix(`content/${contentId}`).catch(() => undefined);
      for (const outputId of outputIds) await storage.deletePrefix(`renders/${outputId}`).catch(() => undefined);
    }

    // Pending and finished jobs of this workspace only.
    await db.delete(schema.jobs).where(eq(schema.jobs.workspaceId, workspaceId)).catch(() => undefined);

    await this.logAudit("content.deleted_all", "workspace", workspaceId, actorId, { count });

    return { count };
  }
}

export const contentEngine = new ContentEngine();
