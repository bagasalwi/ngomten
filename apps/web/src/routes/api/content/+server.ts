import { error, json } from "@sveltejs/kit";
import { PIECED_UPLOAD_LIMITS, uploadLimitError } from "$lib/upload-limits";
import { ChunkedUploadError, finishChunkedUploads } from "$lib/server/chunked-uploads";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { restoreContent, buildImageSourceKey, buildSourceKey, ContentInputError, contentEngine, inferMediaType, isSupportedImageBytes, isTemplateEnabledInWorkspace, setContentType, validateImageDraftIntent, workspaceBrand } from "@ngomten/content-engine";
import { isContentTypeId, type ContentTypeId } from "@ngomten/caption-engine";
import { isContentOrigin } from "@ngomten/shared/src/source-post";
import { setContentOrigin } from "$lib/server/agent-api";
import { getStorageProvider, StoragePath } from "@ngomten/storage";
import { JobType, WorkIdentitySchema, appTimeZone, articleLink, siteNameFromUrl } from "@ngomten/shared";
import { createHash } from "node:crypto";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { IMAGE_DESIGNS, LAYERS_TEMPLATE_ID, upgradeTemplateKey, upgradeTemplateKeys, easyCoverContent, layerDocPages, easyImageTemplate, resolveTemplateConfig, templateRegistry } from "@ngomten/template-engine";
import { decodeCursor, listContents, parseListFilters, parsePipelineStage } from "$lib/server/content-list";
import { sourceKeysFromQuery } from "$lib/server/source-keys";
import { actorDetails, actorOf } from "$lib/server/actor";
import { PIPELINE_STAGES } from "$lib/pipeline";
import { isLayerChoice, parseOutputRequests, type OutputRequest } from "$lib/output-formats";
import { requireAppAdmin, requireWorkspace } from "$lib/server/workspace";
import { getLayerTemplate, layerOutputConfig } from "$lib/server/layer-templates";
import { buildImageOutputInput, buildRequestedOutputInputs, createRequestedOutputs, sourceIdsForRequest, withSourceCredit, type LayerTemplateSource } from "$lib/server/output-plan";

/** The builder designs a plan names, for buildRequestedOutputInputs. */
async function layerTemplatesFor(requests: OutputRequest[] | null, workspaceId: string): Promise<Map<string, LayerTemplateSource>> {
  const map = new Map<string, LayerTemplateSource>();
  for (const request of requests || []) {
    if (!isLayerChoice(request.templateId) || map.has(request.templateId)) continue;
    const template = await getLayerTemplate(workspaceId, request.templateId.slice(6));
    if (template) map.set(request.templateId, template);
  }
  return map;
}

/** Optional "Buat juga" plan; absent means the default single output, exactly as before. */
async function readOutputRequests(raw: unknown, workspaceId: string): Promise<OutputRequest[] | null> {
  if (raw === undefined || raw === null || raw === "") return null;
  const parsed = parseOutputRequests(raw, { allowLayers: true });
  if (parsed.error !== undefined) throw error(400, parsed.error);
  // Builder designs must be this workspace's own.
  for (const request of parsed.requests.filter((item) => isLayerChoice(item.templateId))) {
    const template = await getLayerTemplate(workspaceId, request.templateId.slice(6));
    if (!template) throw error(400, "Template buatan tidak ditemukan.");
    if (request.format === "video" && template.doc.format !== "9:16") throw error(400, "Template buatan untuk reels harus berukuran 9:16.");
  }
  // Only templates the workspace took from the bank (enabled there) and the bank still has active.
  const ids = parsed.requests.map((request) => request.templateId).filter((id) => !isLayerChoice(id));
  if (!ids.length) return parsed.requests;
  const rows = await db.select({ id: schema.templates.id, isActive: schema.templates.isActive, isEnabled: schema.workspaceTemplates.isEnabled })
    .from(schema.templates)
    .innerJoin(schema.workspaceTemplates, and(eq(schema.workspaceTemplates.templateId, schema.templates.id), eq(schema.workspaceTemplates.workspaceId, workspaceId)))
    .where(inArray(schema.templates.id, ids));
  const usable = new Set(rows.filter((row) => row.isActive && row.isEnabled).map((row) => row.id));
  if (ids.some((id) => !usable.has(id))) throw error(400, "Template yang dipilih sedang tidak aktif.");
  return parsed.requests;
}

/** Page size: 24 by default, at most CONTENT_PAGE_MAX (a larger ?limit is lowered to it). */
const CONTENT_PAGE_DEFAULT = 24;
const CONTENT_PAGE_MAX = 50;

/**
 * Konten, one page at a time.
 * - Paging: ?limit (1–50, default 24; larger is lowered to 50) with ?offset (works without limit) →
 *   nextOffset / hasMore; or ?cursor=<nextCursor> for a stable keyset page (offset ignored).
 * - Filters: ?stage (draft|generated|rendered), ?pipelineStage (ingesting … published, failed),
 *   ?kind, ?sort (newest|oldest|updated), ?q (title, context, source key / post id / link),
 *   ?downloaded=true|false|ready|stale, ?sourceKey=x:<id> (repeatable or comma-separated),
 *   ?source=<url>, ?trash=1 (Tempat sampah only).
 * - Tanggal (WIB days): ?date=today|yesterday|7d|30d|YYYY-MM-DD or ?from=&to= (YYYY-MM-DD, either
 *   end open), by ?dateBy=created|rendered|downloaded (default created). `filters` echoes the days.
 */
export const GET: RequestHandler = async ({ url, locals }) => {
  const { workspace } = requireWorkspace(locals);
  const params = url.searchParams;
  const requestedLimit = Number(params.get("limit"));
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.min(Math.floor(requestedLimit), CONTENT_PAGE_MAX) : CONTENT_PAGE_DEFAULT;
  const offset = Math.max(Math.floor(Number(params.get("offset")) || 0), 0);
  const rawCursor = params.get("cursor");
  const cursor = decodeCursor(rawCursor);
  if (rawCursor && !cursor) throw error(400, "cursor tidak valid. Pakai nilai nextCursor dari halaman sebelumnya.");
  const rawPipeline = params.get("pipelineStage");
  const pipelineStage = parsePipelineStage(rawPipeline);
  if (rawPipeline && !pipelineStage) throw error(400, `pipelineStage harus salah satu dari: ${PIPELINE_STAGES.join(", ")}.`);
  const filters = parseListFilters(params, workspace.id);
  if (filters.error) throw error(400, filters.error);
  const { query } = filters;
  return json({
    ...(await listContents({ ...query, pipelineStage, sourceKeys: sourceKeysFromQuery(params), cursor, offset, limit })),
    limit,
    maxLimit: CONTENT_PAGE_MAX,
    filters: {
      date: query.date ? { from: query.date.from, to: query.date.to, by: query.dateBy, timeZone: appTimeZone() } : null,
      downloaded: query.downloaded ?? null,
    },
  });
};

export const POST: RequestHandler = async ({ request, locals }) => {
  const { user: currentUser, workspace } = requireWorkspace(locals);
  const requestContentType = request.headers.get("content-type") || "";

  if (requestContentType.includes("multipart/form-data")) {
    const form = await request.formData();
    // Large files arrive beforehand in pieces (POST/PUT /api/uploads) and are named here by id;
    // they are used once, and the same request again (its answer was lost) gets the same answer.
    const pieceIds = form.getAll("sourceUploads").map(String).filter(Boolean).slice(0, 10);
    if (!pieceIds.length) {
      const created = await createFromForm(form, []);
      return json(created.body, { status: created.status });
    }
    try {
      const created = await finishChunkedUploads(pieceIds, { userId: currentUser.id, workspaceId: workspace.id }, "content", (uploads) => createFromForm(form, uploads.map((upload) => upload.file)));
      return json(created.body, { status: created.status });
    } catch (failure) {
      if (failure instanceof ChunkedUploadError) throw error(failure.status === 422 ? 422 : 400, failure.status === 422 ? failure.message : "Unggahan file tidak lengkap. Pilih file lagi.");
      throw failure;
    }
  }

  async function createFromForm(form: FormData, pieced: File[]) {
    let workIdentity;
    if (form.has("workIdentity")) {
      try { workIdentity = WorkIdentitySchema.parse(JSON.parse(String(form.get("workIdentity")))); }
      catch { throw error(400, "Identitas anime / film tidak valid."); }
    }
    const repeatedFiles = form.getAll("sourceFiles").filter((value): value is File => value instanceof File && value.size > 0);
    const legacyFile = form.get("sourceFile");
    const sourceFiles = [...(repeatedFiles.length > 0 ? repeatedFiles : legacyFile instanceof File && legacyFile.size > 0 ? [legacyFile] : []), ...pieced];
    const context = String(form.get("context") || "").trim();
    const sourceText = String(form.get("sourceText") || "").trim();
    const contentType = readContentType(form.get("contentType"));
    const outputRequests = await readOutputRequests(form.get("outputs"), workspace.id);
    const imageRequest = outputRequests?.find((request) => request.format !== "video");
    const imageMode = imageRequest?.format || String(form.get("imageMode") || "");
    const variantId = String(form.get("variantId") || "classic");
    // A builder design only comes through the plan; the legacy single draft keeps a bank template.
    const requestedTemplateId = (imageRequest && !isLayerChoice(imageRequest.templateId) ? imageRequest.templateId : "") || upgradeTemplateKey(String(form.get("imageTemplateId") || ""));
    const imageTemplateId = requestedTemplateId && !isLayerChoice(requestedTemplateId) ? requestedTemplateId : "tmpl_classic_white_images";
    const isImageBatch = sourceFiles.length > 0 && sourceFiles.every((file) => inferMediaType(file.type, file.name) === "image");
    if (sourceFiles.length > 1 && !isImageBatch) throw error(400, "Beberapa file harus semuanya berupa gambar.");
    const effectiveImageMode = imageMode || (sourceFiles.length > 1 ? "carousel" : "single");
    if (sourceFiles.length === 0) {
      throw error(400, "Source file is required");
    }
    const limitError = uploadLimitError(sourceFiles, pieced.length ? PIECED_UPLOAD_LIMITS : undefined);
    if (limitError) throw error(400, limitError);
    if (isImageBatch) {
      const fileIds = sourceFiles.map((_, index) => String(index));
      const intents = outputRequests
        ? outputRequests.filter((request) => request.format !== "video").map((request) => ({ imageMode: request.format as "single" | "carousel", imageTemplateId: request.templateId, sourceAssetIds: sourceIdsForRequest(request, fileIds) }))
        : [{ imageMode: effectiveImageMode as any, imageTemplateId, sourceAssetIds: fileIds }];
      const intentError = intents.map((intent) => validateImageDraftIntent({ ...intent, variantId: variantId as any })).find(Boolean);
      if (intentError) throw error(400, intentError);
    }
    // Context is optional: an upload started without it gets its caption later, from the editor.

    const uploadBytesList = await Promise.all(sourceFiles.map(async (file) => new Uint8Array(await file.arrayBuffer())));
    if (isImageBatch && uploadBytesList.some((bytes) => !isSupportedImageBytes(bytes))) throw error(400, "Salah satu file gambar tidak valid atau rusak.");
    const uploadBytes = uploadBytesList[0];
    const sourceKey = isImageBatch ? buildImageSourceKey(uploadBytesList) : buildSourceKey({ sourceType: "upload", uploadBytes });
    const result = await contentEngine.createContent({
      workspaceId: workspace.id,
      sourceType: "upload",
      workIdentity,
      sourceKey,
      uploadBytes,
      originalFilename: sourceFiles[0].name,
      sourceText: sourceText || undefined,
      context: context || undefined,
      createdBy: currentUser.id,
      enqueueProcessing: false,
    }).then((created) => restoreIfTrashed(created, locals));

    if (result.created && contentType) await setContentType(result.content.id, contentType);

    const currentAssets = await db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.contentId, result.content.id));
    const hasSourceAsset = currentAssets.some((asset) => asset.role === "source");
    let shouldProcess = result.created;
    if (!hasSourceAsset || (isImageBatch && currentAssets.filter((asset) => asset.role === "source").length < sourceFiles.length)) {
      for (let index = 0; index < sourceFiles.length; index++) {
        const sourceFile = sourceFiles[index];
        const bytes = uploadBytesList[index];
        const digest = sourceKey.split(":").at(-1)!;
        const fileDigest = buildSourceKey({ sourceType: "upload", uploadBytes: bytes }).split(":").at(-1)!;
        const extension = sourceFile.name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || "bin";
        const storageKey = StoragePath.sourceMedia(result.content.id, `${fileDigest.slice(0, 32)}-${index}.${extension}`);
        await getStorageProvider().put(storageKey, bytes, sourceFile.type);
        await db.insert(schema.mediaAssets).values({
          id: isImageBatch ? `ast_upload_${result.content.id}_${fileDigest.slice(0, 16)}_${index}` : `ast_upload_${result.content.id}_${digest.slice(0, 24)}`,
          contentId: result.content.id,
          role: "source",
          type: inferMediaType(sourceFile.type, sourceFile.name),
          mimeType: sourceFile.type || "application/octet-stream",
          storageKey,
          originalFilename: sourceFile.name,
          metadata: isImageBatch ? { sourceOrder: index, imageMode: effectiveImageMode, variantId } : undefined,
        }).catch((insertError: any) => {
          if (insertError?.code !== "ER_DUP_ENTRY" && insertError?.cause?.code !== "ER_DUP_ENTRY") throw insertError;
        });
      }
      shouldProcess = true;
    }
    let requestedOutputs: Array<{ id: string; type: string }> = [];
    const brand = await workspaceBrand(workspace.id, db);
    const layerTemplates = await layerTemplatesFor(outputRequests, workspace.id);
    const planFor = (sourceAssetIds: string[], videoAssetId?: string) => buildRequestedOutputInputs({
      contentId: result.content.id, requests: outputRequests!, title: result.content.title ?? "", summary: context || sourceText || "",
      author: currentUser?.name || currentUser?.username || "", sourceAssetIds, videoAssetId, brand, layerTemplates,
    });
    if (isImageBatch) {
      const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, result.content.id));
      const sourceAssetIds = assets.filter((asset) => asset.role === "source").sort((a, b) => Number(a.metadata?.sourceOrder ?? 0) - Number(b.metadata?.sourceOrder ?? 0)).map((asset) => asset.id);
      const imageTemplateIds = IMAGE_DESIGNS.map((template) => template.id as string);
      const existingImageOutput = (await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, result.content.id))).find((output) => imageTemplateIds.includes(output.templateId || ""));
      if (outputRequests && result.created) {
        requestedOutputs = await createRequestedOutputs(planFor(sourceAssetIds), (input) => contentEngine.createOutput(input));
      } else if (!existingImageOutput) {
        const [imageTemplate] = await db.select().from(schema.templates).where(eq(schema.templates.id, imageTemplateId)).limit(1);
        if (!imageTemplate) {
          const definition = templateRegistry.get(imageTemplateId);
          if (!definition) throw error(400, "Template gambar tidak valid.");
          await db.insert(schema.templates).values({
            id: imageTemplateId,
            name: definition.name,
            slug: definition.slug,
            type: definition.type,
            version: 1,
            renderer: definition.renderer,
            defaultConfig: resolveTemplateConfig(definition.slug, definition.dimensions),
            schema: { slideTypes: Object.keys(definition.slideTypes || {}) },
            isActive: true,
          }).catch(() => {});
        }
        await contentEngine.createOutput(buildImageOutputInput({
          contentId: result.content.id, imageMode: effectiveImageMode as "single" | "carousel", imageTemplateId, variantId, sourceAssetIds,
          title: result.content.title ?? "", summary: context || sourceText || "", author: currentUser?.name || currentUser?.username || "", brand,
        }));
      }
    } else if (outputRequests && result.created) {
      const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, result.content.id));
      const videoAsset = assets.find((asset) => asset.role === "source" && asset.type === "video");
      requestedOutputs = await createRequestedOutputs(planFor([], videoAsset?.id), (input) => contentEngine.createOutput(input));
    }
    if (shouldProcess) {
      await contentEngine.enqueueJob(JobType.CONTENT_PROCESS, { contentId: result.content.id });
    }

    return { status: result.created ? 201 : 200, body: { ...result, outputs: requestedOutputs.map(({ id, type }) => ({ id, type })) } };
  }

  const body = upgradeTemplateKeys(await request.json().catch(() => ({})));

  // "Mulai dari template": an image template with no source (single image, or a carousel with
  // placeholder pages); the editor fills the rest.
  if (body.sourceType === "template" && body.imageTemplateId === LAYERS_TEMPLATE_ID) {
    // A template builder design of this workspace: the output keeps its own copy of the design.
    const layerTemplate = await getLayerTemplate(workspace.id, String(body.layerTemplateId || ""));
    if (!layerTemplate) throw error(400, "Template buatan tidak ditemukan.");
    const { content } = await contentEngine.createContent({
      workspaceId: workspace.id,
      sourceType: "manual",
      sourceKey: `manual:${crypto.randomUUID()}`,
      title: layerTemplate.name,
      createdBy: currentUser.id,
      enqueueProcessing: false,
    });
    // A carousel starts with one slide per page design of the template.
    const carousel = body.imageMode === "carousel" && (layerTemplate.doc.pages?.length ?? 0) > 0;
    const cover = easyCoverContent("layers", currentUser.name || currentUser.username || "");
    const output = await contentEngine.createOutput({
      contentId: content.id,
      type: "carousel",
      name: `${carousel ? "Carousel" : "Gambar Tunggal"}: ${layerTemplate.name}`,
      templateId: LAYERS_TEMPLATE_ID,
      config: {
        imageMode: carousel ? "carousel" : "single", imageTemplateId: LAYERS_TEMPLATE_ID, variantId: "classic",
        autoGenerated: false, aiSynced: false, ...layerOutputConfig(layerTemplate),
      },
      initialSlides: carousel
        ? layerDocPages(layerTemplate.doc).map((page) => ({ templateSlideType: "cover", content: { ...cover, layerPage: page.id } }))
        : [{ templateSlideType: "cover", content: cover }],
    });
    return json({ content, created: true, outputs: [{ id: output.id, type: output.type }] }, { status: 201 });
  }

  if (body.sourceType === "template") {
    const carouselDesign = body.imageMode === "carousel"
      ? IMAGE_DESIGNS.find((design) => design.id === body.imageTemplateId && (design.allowedModes as readonly string[]).includes("carousel"))
      : undefined;
    const template = carouselDesign ? undefined : easyImageTemplate(body.imageTemplateId);
    const templateId = carouselDesign?.id || template?.id;
    if (!templateId) throw error(400, "Template gambar tidak tersedia.");
    if (!(await isTemplateEnabledInWorkspace(workspace.id, templateId))) throw error(400, "Template yang dipilih sedang tidak aktif.");
    const { content } = await contentEngine.createContent({
      workspaceId: workspace.id,
      sourceType: "manual",
      sourceKey: `manual:${crypto.randomUUID()}`,
      title: carouselDesign?.name || template!.name,
      createdBy: currentUser.id,
      enqueueProcessing: false,
    });
    if (carouselDesign) {
      const input = buildImageOutputInput({ contentId: content.id, imageMode: "carousel", imageTemplateId: carouselDesign.id, sourceAssetIds: [], title: "", summary: "", author: currentUser.name || currentUser.username || "" });
      const output = await contentEngine.createOutput({ ...input, config: { ...input.config, autoGenerated: false } });
      return json({ content, created: true, outputs: [{ id: output.id, type: output.type }] }, { status: 201 });
    }
    const output = await contentEngine.createOutput({
      contentId: content.id,
      type: "carousel",
      name: `Gambar Tunggal: ${template!.name}`,
      templateId: template!.id,
      // createOutput layers built-in defaults and the saved template default; only add the start keys.
      config: {
        imageMode: "single", imageTemplateId: template!.id, variantId: "classic",
        autoGenerated: false, aiSynced: false, aspectRatio: "4:5",
      },
      initialSlides: [{ templateSlideType: "cover", content: easyCoverContent(template!.design, currentUser.name || currentUser.username || "") }],
    });
    return json({ content, created: true, outputs: [{ id: output.id, type: output.type }] }, { status: 201 });
  }

  const identity = body.workIdentity === undefined ? undefined : WorkIdentitySchema.safeParse(body.workIdentity);
  if (identity && !identity.success) throw error(400, "Identitas anime / film tidak valid.");
  // Agents send { sourceUrl } alone: any supported post or video link (X, TikTok, Facebook).
  if (body.sourceType === undefined && typeof body.sourceUrl === "string" && body.sourceUrl.trim()) body.sourceType = "url";
  // "Asal konten" (origin) may come with the link: resmi, fan made, AI, tidak jelas.
  const origin = body.origin ?? body.contentOrigin;
  if (origin !== undefined && !isContentOrigin(origin)) throw error(400, "origin (Asal konten) harus resmi, fan_made, ai_generated, atau tidak_jelas.");
  // The app's pages send only known types (an unknown one is ignored); an agent's typo is an error.
  if (locals.apiToken && body.contentType !== undefined && !isContentTypeId(body.contentType)) throw error(400, "contentType harus news, reupload, atau fan.");
  // A source that already has a content: 409 with its id for agents (API tokens) and callers that
  // ask for it (onDuplicate "error"); the app's own pages get it back (200, created: false).
  const duplicateIsError = body.onDuplicate === "error" || (Boolean(locals.apiToken) && body.onDuplicate !== "open");
  const duplicateConflict = (found: { content: { id: string; deletedAt?: Date | null } }) => json({
    error: "Duplicate", message: found.content.deletedAt ? "Sumber ini sudah punya konten (di Tempat sampah)." : "Sumber ini sudah punya konten.",
    contentId: found.content.id, inTrash: Boolean(found.content.deletedAt), content: found.content,
  }, { status: 409 });
  // Tipe konten (Berita / Reupload adegan / Fan–AI): kept with the content; the worker's first caption follows it.
  const contentType = readContentType(body.contentType);
  const outputRequests = await readOutputRequests(body.outputs, workspace.id);
  // A web article (not a post or video link): the chosen image templates start right away and
  // Bedah reads the article (text, pictures, web check) before the caption is written.
  const article = body.sourceType === "url" ? articleLink(body.sourceUrl) : null;
  if (article) {
    const imageRequests = (outputRequests || []).filter((request) => request.format !== "video");
    if (!imageRequests.length) throw error(400, "Pilih template carousel atau gambar tunggal untuk artikel ini.");
    const created = await contentEngine.createFromSource({
      workspaceId: workspace.id, sourceType: "text", sourceText: `${article}\n\nSumber: ${article}`, title: article,
      sourceKey: `article:${createHash("sha256").update(article).digest("hex")}`,
      workIdentity: identity?.success ? identity.data : undefined, context: body.context, createdBy: currentUser.id, enqueueProcessing: false,
    }).then((result) => duplicateIsError ? result : restoreIfTrashed(result, locals)).catch((cause) => { if (cause instanceof ContentInputError) throw error(400, cause.message); throw cause; });
    if (!created.created && duplicateIsError) return duplicateConflict(created);
    let outputs: Array<{ id: string; type: string }> = [];
    if (created.created) {
      if (contentType) await setContentType(created.content.id, contentType);
      if (origin !== undefined) await setContentOrigin(created.content.id, origin);
      const siteName = siteNameFromUrl(article) || undefined;
      outputs = await createRequestedOutputs(buildRequestedOutputInputs({
        contentId: created.content.id, requests: imageRequests, title: "", summary: String(body.context || "").trim(),
        author: currentUser?.name || currentUser?.username || "", brand: await workspaceBrand(workspace.id, db), layerTemplates: await layerTemplatesFor(imageRequests, workspace.id),
      }).map((input) => withSourceCredit(input, siteName)), (input) => contentEngine.createOutput(input));
      await contentEngine.enqueueJob(JobType.CONTENT_BEDAH, { contentId: created.content.id });
    }
    return json({ ...created, outputs: outputs.map(({ id, type }) => ({ id, type })) }, { status: created.created ? 201 : 200 });
  }
  const result = await contentEngine.createFromSource({
    workspaceId: workspace.id,
    sourceType: body.sourceType,
    workIdentity: identity?.success ? identity.data : undefined,
    sourceUrl: body.sourceUrl,
    sourceText: body.sourceText,
    context: body.context,
    createdBy: currentUser.id,
    // With a plan, outputs exist before the worker looks for them.
    enqueueProcessing: !outputRequests,
  }).then((created) => duplicateIsError ? created : restoreIfTrashed(created, locals)).catch((cause) => {
    if (cause instanceof ContentInputError) throw error(400, cause.message);
    throw cause;
  });
  if (!result.created && duplicateIsError) return duplicateConflict(result);
  if (result.created && contentType) await setContentType(result.content.id, contentType);
  if (result.created && origin !== undefined) await setContentOrigin(result.content.id, origin);
  let requestedOutputs: Array<{ id: string; type: string }> = [];
  if (outputRequests && result.created) {
    requestedOutputs = await createRequestedOutputs(buildRequestedOutputInputs({
      contentId: result.content.id, requests: outputRequests, title: result.content.title ?? "",
      summary: String(body.context || body.sourceText || "").trim(), author: currentUser?.name || currentUser?.username || "",
      brand: await workspaceBrand(workspace.id, db), layerTemplates: await layerTemplatesFor(outputRequests, workspace.id),
    }), (input) => contentEngine.createOutput(input));
    await contentEngine.enqueueJob(JobType.CONTENT_PROCESS, { contentId: result.content.id });
  }

  return json({ ...result, outputs: requestedOutputs.map(({ id, type }) => ({ id, type })) }, { status: result.created ? 201 : 200 });
};

/**
 * The same source again while its content sits in Tempat sampah: a person asking for it gets it
 * back (restored) instead of a new copy; `restored: true` says so.
 */
async function restoreIfTrashed<T extends { content: { id: string; deletedAt?: Date | null; deletedBy?: string | null }; created: boolean }>(result: T, locals: App.Locals): Promise<T & { restored?: boolean }> {
  if (result.created || !result.content.deletedAt) return result;
  const actor = actorOf(locals);
  await restoreContent(result.content.id, actor.userId, { reason: "recreated", deletedAt: result.content.deletedAt, ...actorDetails(actor) });
  return { ...result, content: { ...result.content, deletedAt: null, deletedBy: null }, restored: true };
}

/** The Tipe konten sent with a new content, or null (unknown values are ignored, never an error). */
function readContentType(value: unknown): ContentTypeId | null {
  return isContentTypeId(value) ? value : null;
}

/** "Hapus Semua Konten": App Admin only, and only the active workspace's content. */
export const DELETE: RequestHandler = async ({ locals }) => {
  const admin = requireAppAdmin(locals);
  const { workspace } = requireWorkspace(locals);
  const result = await contentEngine.deleteAllContent(workspace.id, admin.id);
  return json({
    success: true,
    count: result.count,
    message: `Berhasil menghapus seluruh konten ${workspace.name} (${result.count} item).`,
  });
};
