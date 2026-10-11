import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { buildImageSourceKey, buildSourceKey, contentEngine, inferMediaType, isSupportedImageBytes, validateImageDraftIntent } from "@mokusocial/content-engine";
import { getStorageProvider, StoragePath } from "@mokusocial/storage";
import { JobType, parseVideoLink, WorkIdentitySchema } from "@mokusocial/shared";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { IMAGE_DESIGNS, easyCoverContent, easyImageTemplate, resolveTemplateConfig, templateRegistry } from "@mokusocial/template-engine";
import { listContents, parseStage } from "$lib/server/content-list";
import { parseOutputRequests, type OutputRequest } from "$lib/output-formats";
import { buildImageOutputInput, buildRequestedOutputInputs, createRequestedOutputs, sourceIdsForRequest } from "$lib/server/output-plan";

/** Optional "Buat juga" plan; absent means the default single output, exactly as before. */
async function readOutputRequests(raw: unknown): Promise<OutputRequest[] | null> {
  if (raw === undefined || raw === null || raw === "") return null;
  const parsed = parseOutputRequests(raw);
  if (parsed.error !== undefined) throw error(400, parsed.error);
  const inactive = await db.select({ id: schema.templates.id }).from(schema.templates)
    .where(and(inArray(schema.templates.id, parsed.requests.map((request) => request.templateId)), eq(schema.templates.isActive, false)));
  if (inactive.length) throw error(400, "Template yang dipilih sedang tidak aktif.");
  return parsed.requests;
}

export const GET: RequestHandler = async ({ url }) => {
  const requestedLimit = Number(url.searchParams.get("limit"));
  const isPaginated = Number.isFinite(requestedLimit) && requestedLimit > 0;
  const stage = parseStage(url.searchParams.get("stage"));
  const q = url.searchParams.get("q") || "";
  if (isPaginated) {
    const offset = Math.max(Math.floor(Number(url.searchParams.get("offset")) || 0), 0);
    return json(await listContents({ stage, q, offset, limit: Math.min(Math.floor(requestedLimit), 50) }));
  }
  // Default to a bounded page; clients can continue using nextOffset/hasMore.
  return json(await listContents({ stage, q, offset: 0, limit: 24 }));
};

export const POST: RequestHandler = async ({ request, locals }) => {
  const currentUser = (locals as any).user;
  if (!currentUser?.id) throw error(401, "Unauthorized");
  const requestContentType = request.headers.get("content-type") || "";

  if (requestContentType.includes("multipart/form-data")) {
    const form = await request.formData();
    let workIdentity;
    if (form.has("workIdentity")) {
      try { workIdentity = WorkIdentitySchema.parse(JSON.parse(String(form.get("workIdentity")))); }
      catch { throw error(400, "Identitas anime / film tidak valid."); }
    }
    const repeatedFiles = form.getAll("sourceFiles").filter((value): value is File => value instanceof File && value.size > 0);
    const legacyFile = form.get("sourceFile");
    const sourceFiles = repeatedFiles.length > 0 ? repeatedFiles : legacyFile instanceof File && legacyFile.size > 0 ? [legacyFile] : [];
    const context = String(form.get("context") || "").trim();
    const sourceText = String(form.get("sourceText") || "").trim();
    const outputRequests = await readOutputRequests(form.get("outputs"));
    const imageRequest = outputRequests?.find((request) => request.format !== "video");
    const imageMode = imageRequest?.format || String(form.get("imageMode") || "");
    const variantId = String(form.get("variantId") || "classic");
    const imageTemplateId = imageRequest?.templateId || String(form.get("imageTemplateId") || "tmpl_mokultur_white_images");
    const isImageBatch = sourceFiles.length > 0 && sourceFiles.every((file) => inferMediaType(file.type, file.name) === "image");
    if (sourceFiles.length > 1 && !isImageBatch) throw error(400, "Beberapa file harus semuanya berupa gambar.");
    const effectiveImageMode = imageMode || (sourceFiles.length > 1 ? "carousel" : "single");
    if (sourceFiles.length === 0) {
      throw error(400, "Source file is required");
    }
    if (sourceFiles.length > 10 || sourceFiles.some((file) => file.size > 20 * 1024 * 1024) || sourceFiles.reduce((total, file) => total + file.size, 0) > 100 * 1024 * 1024) {
      throw error(400, "Maksimal 10 gambar, 20 MB per gambar, dan 100 MB total.");
    }
    if (isImageBatch) {
      const fileIds = sourceFiles.map((_, index) => String(index));
      const intents = outputRequests
        ? outputRequests.filter((request) => request.format !== "video").map((request) => ({ imageMode: request.format as "single" | "carousel", imageTemplateId: request.templateId, sourceAssetIds: sourceIdsForRequest(request, fileIds) }))
        : [{ imageMode: effectiveImageMode as any, imageTemplateId, sourceAssetIds: fileIds }];
      const intentError = intents.map((intent) => validateImageDraftIntent({ ...intent, variantId: variantId as any })).find(Boolean);
      if (intentError) throw error(400, intentError);
    }
    if (!context && !sourceText) {
      throw error(400, "Editorial Context is required for uploaded media without source text");
    }

    const uploadBytesList = await Promise.all(sourceFiles.map(async (file) => new Uint8Array(await file.arrayBuffer())));
    if (isImageBatch && uploadBytesList.some((bytes) => !isSupportedImageBytes(bytes))) throw error(400, "Salah satu file gambar tidak valid atau rusak.");
    const uploadBytes = uploadBytesList[0];
    const sourceKey = isImageBatch ? buildImageSourceKey(uploadBytesList) : buildSourceKey({ sourceType: "upload", uploadBytes });
    const result = await contentEngine.createContent({
      sourceType: "upload",
      workIdentity,
      sourceKey,
      uploadBytes,
      originalFilename: sourceFiles[0].name,
      sourceText: sourceText || undefined,
      context: context || undefined,
      createdBy: currentUser.id,
      enqueueProcessing: false,
    });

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
          id: isImageBatch ? `ast_upload_${result.content.id}_${fileDigest.slice(0, 16)}_${index}` : `ast_upload_${digest.slice(0, 24)}`,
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
    const planFor = (sourceAssetIds: string[], videoAssetId?: string) => buildRequestedOutputInputs({
      contentId: result.content.id, requests: outputRequests!, title: result.content.title, summary: context || sourceText || "",
      author: currentUser?.name || currentUser?.username || "", sourceAssetIds, videoAssetId,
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
          title: result.content.title, summary: context || sourceText || "", author: currentUser?.name || currentUser?.username || "",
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

    return json({ ...result, outputs: requestedOutputs.map(({ id, type }) => ({ id, type })) }, { status: result.created ? 201 : 200 });
  }

  const body = await request.json().catch(() => ({}));

  // Easy mode: start from an image template with no source; the editor fills the rest.
  if (body.sourceType === "template") {
    const template = easyImageTemplate(body.imageTemplateId);
    if (!template) throw error(400, "Template gambar tidak tersedia untuk mode mudah.");
    const { content } = await contentEngine.createContent({
      sourceType: "manual",
      sourceKey: `manual:${crypto.randomUUID()}`,
      title: template.name,
      createdBy: currentUser.id,
      enqueueProcessing: false,
    });
    await contentEngine.createOutput({
      contentId: content.id,
      type: "carousel",
      name: `Gambar Tunggal: ${template.name}`,
      templateId: template.id,
      // createOutput layers built-in defaults and the saved template default; only add easy-mode keys.
      config: {
        imageMode: "single", imageTemplateId: template.id, variantId: "classic",
        editorMode: "easy", autoGenerated: false, aiSynced: false, aspectRatio: "4:5",
      },
      initialSlides: [{ templateSlideType: "cover", content: easyCoverContent(template.design, currentUser.name || currentUser.username || "") }],
    });
    return json({ content, created: true }, { status: 201 });
  }

  const identity = body.workIdentity === undefined ? undefined : WorkIdentitySchema.safeParse(body.workIdentity);
  if (identity && !identity.success) throw error(400, "Identitas anime / film tidak valid.");
  const sourceType = body.sourceType === "manual" ? "text" : body.sourceType || "x";
  if (!["x", "url", "text"].includes(sourceType)) {
    throw error(400, "sourceType must be url, x, text, or a multipart upload");
  }
  const videoLink = sourceType === "url" || sourceType === "x" ? parseVideoLink(body.sourceUrl) : null;
  if ((sourceType === "url" || sourceType === "x") && (!videoLink || (sourceType === "x" && videoLink.platform !== "x"))) {
    throw error(400, "Masukkan link post atau video publik dari X, YouTube, TikTok, atau Facebook.");
  }
  if (sourceType === "text" && !body.sourceText?.trim()) {
    throw error(400, "Source text is required");
  }
  const outputRequests = await readOutputRequests(body.outputs);
  const result = await contentEngine.createContent({
    sourceType: videoLink?.platform || sourceType,
    workIdentity: identity?.success ? identity.data : undefined,
    sourceUrl: videoLink?.url,
    sourceText: body.sourceText,
    context: body.context,
    createdBy: currentUser.id,
    // With a plan, outputs exist before the worker looks for them.
    enqueueProcessing: !outputRequests,
  });
  let requestedOutputs: Array<{ id: string; type: string }> = [];
  if (outputRequests && result.created) {
    requestedOutputs = await createRequestedOutputs(buildRequestedOutputInputs({
      contentId: result.content.id, requests: outputRequests, title: result.content.title,
      summary: String(body.context || body.sourceText || "").trim(), author: currentUser?.name || currentUser?.username || "",
    }), (input) => contentEngine.createOutput(input));
    await contentEngine.enqueueJob(JobType.CONTENT_PROCESS, { contentId: result.content.id });
  }

  return json({ ...result, outputs: requestedOutputs.map(({ id, type }) => ({ id, type })) }, { status: result.created ? 201 : 200 });
};

export const DELETE: RequestHandler = async () => {
  const result = await contentEngine.deleteAllContent();
  return json({
    success: true,
    count: result.count,
    message: `Berhasil menghapus seluruh konten (${result.count} item).`,
  });
};
