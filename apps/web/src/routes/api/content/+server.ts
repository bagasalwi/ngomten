import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { buildImageSourceKey, buildSourceKey, contentEngine, inferMediaType, isSupportedImageBytes, validateImageDraftIntent } from "@mokusocial/content-engine";
import { getStorageProvider, StoragePath } from "@mokusocial/storage";
import { JobType, parseVideoLink, WorkIdentitySchema } from "@mokusocial/shared";
import { count, desc, eq } from "drizzle-orm";
import { IMAGE_DESIGNS, easyCoverContent, easyImageTemplate, resolveTemplateConfig, templateRegistry } from "@mokusocial/template-engine";
import { listContents, parseStage } from "$lib/server/content-list";

export const GET: RequestHandler = async ({ url }) => {
  const requestedLimit = Number(url.searchParams.get("limit"));
  const isPaginated = Number.isFinite(requestedLimit) && requestedLimit > 0;
  const stage = parseStage(url.searchParams.get("stage"));
  const q = url.searchParams.get("q") || "";
  if (isPaginated) {
    const offset = Math.max(Math.floor(Number(url.searchParams.get("offset")) || 0), 0);
    return json(await listContents({ stage, q, offset, limit: Math.min(Math.floor(requestedLimit), 50) }));
  }
  // Unpaginated callers get the whole filtered library.
  const all = await listContents({ stage, q, offset: 0, limit: Number.MAX_SAFE_INTEGER });
  return json({ ...all, hasMore: false });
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
    const imageMode = String(form.get("imageMode") || "");
    const variantId = String(form.get("variantId") || "classic");
    const imageTemplateId = String(form.get("imageTemplateId") || "tmpl_mokultur_white_images");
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
      const intentError = validateImageDraftIntent({ imageMode: effectiveImageMode as any, variantId, imageTemplateId, sourceAssetIds: sourceFiles.map((_, index) => String(index)) });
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
    if (isImageBatch) {
      const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, result.content.id));
      const sourceAssetIds = assets.filter((asset) => asset.role === "source").sort((a, b) => Number(a.metadata?.sourceOrder ?? 0) - Number(b.metadata?.sourceOrder ?? 0)).map((asset) => asset.id);
      const imageTemplateIds = IMAGE_DESIGNS.map((template) => template.id as string);
      const existingImageOutput = (await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, result.content.id))).find((output) => imageTemplateIds.includes(output.templateId || ""));
      if (!existingImageOutput) {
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
        const isNewsNew = imageTemplateId === "tmpl_mokultur_news_new_images";
        const initialNewsContent = {
          badge: "MOKULTUR NEWS",
          title: result.content.title,
          subtitle: context || sourceText || "",
          source: "",
          image: sourceAssetIds[0],
          secondaryImage: sourceAssetIds[1] || "",
          tertiaryImage: sourceAssetIds[2] || "",
          cropX: 50, cropY: 50, secondaryCropX: 50, secondaryCropY: 50, tertiaryCropX: 50, tertiaryCropY: 50,
        };
        const slides = isNewsNew
          ? [{ templateSlideType: "cover" as const, content: initialNewsContent, styleOverrides: { variantId } }]
          : sourceAssetIds.map((assetId, index) => ({
              templateSlideType: index === 0 ? "cover" as const : "textImage" as const,
              content: index === 0
                ? { badge: "KULTUR", title: result.content.title, image: assetId, source: "", ...(imageTemplateId === "tmpl_mokultur_single_image" ? { author: currentUser?.name || currentUser?.username || "", bylinePrefix: "Oleh" } : {}) }
                : { badge: "KULTUR", heading: result.content.title, body: context || sourceText || "", image: assetId, source: "" },
              styleOverrides: { variantId },
            }));
        await contentEngine.createOutput({
          contentId: result.content.id,
          type: "carousel",
          name: `${effectiveImageMode === "single" ? "Gambar Tunggal" : "Carousel"}: ${IMAGE_DESIGNS.find((template) => template.id === imageTemplateId)?.name || "Template Gambar"}`,
          templateId: imageTemplateId,
          config: {
            imageMode: effectiveImageMode, imageTemplateId, variantId, sourceAssetIds,
            autoGenerated: true, aiSynced: false, aspectRatio: "4:5",
            ...(isNewsNew ? { autoSeed: initialNewsContent } : {}),
          },
          initialSlides: slides,
        });
      }
    }
    if (shouldProcess) {
      await contentEngine.enqueueJob(JobType.CONTENT_PROCESS, { contentId: result.content.id });
    }

    return json(result, { status: result.created ? 201 : 200 });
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
  const result = await contentEngine.createContent({
    sourceType: videoLink?.platform || sourceType,
    workIdentity: identity?.success ? identity.data : undefined,
    sourceUrl: videoLink?.url,
    sourceText: body.sourceText,
    context: body.context,
    createdBy: currentUser.id,
  });

  return json(result, { status: result.created ? 201 : 200 });
};

export const DELETE: RequestHandler = async () => {
  const result = await contentEngine.deleteAllContent();
  return json({
    success: true,
    count: result.count,
    message: `Berhasil menghapus seluruh konten (${result.count} item).`,
  });
};
