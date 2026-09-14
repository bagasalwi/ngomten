import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { buildImageSourceKey, buildSourceKey, contentEngine, inferMediaType, isSupportedImageBytes, validateImageDraftIntent } from "@mokusocial/content-engine";
import { getStorageProvider, StoragePath } from "@mokusocial/storage";
import { JobType } from "@mokusocial/shared";
import { desc, eq } from "drizzle-orm";

export const GET: RequestHandler = async () => {
  const contents = await db
    .select()
    .from(schema.contents)
    .orderBy(desc(schema.contents.createdAt));
  const outputs = await db.select().from(schema.contentOutputs);
  const outputCountMap = new Map<string, number>();
  for (const output of outputs) {
    outputCountMap.set(output.contentId, (outputCountMap.get(output.contentId) || 0) + 1);
  }

  return json({
    contents: contents.map((content) => ({
      ...content,
      outputCount: outputCountMap.get(content.id) || 0,
    })),
  });
};

export const POST: RequestHandler = async ({ request }) => {
  const requestContentType = request.headers.get("content-type") || "";

  if (requestContentType.includes("multipart/form-data")) {
    const form = await request.formData();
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
      if (sourceFiles.length > 1 && effectiveImageMode !== "carousel") throw error(400, "Beberapa gambar hanya dapat dibuat sebagai carousel.");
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
      sourceKey,
      uploadBytes,
      originalFilename: sourceFiles[0].name,
      sourceText: sourceText || undefined,
      context: context || undefined,
      createdBy: "usr_admin",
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
      const existingImageOutput = (await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, result.content.id))).find((output) => ["tmpl_mokultur_white_images", "tmpl_mokultur_spotlight_images"].includes(output.templateId || ""));
      if (!existingImageOutput) {
        const [imageTemplate] = await db.select().from(schema.templates).where(eq(schema.templates.id, imageTemplateId)).limit(1);
        if (!imageTemplate) {
          await db.insert(schema.templates).values({
            id: imageTemplateId,
            name: imageTemplateId === "tmpl_mokultur_white_images" ? "Mokultur Classic White Images" : "Pop Culture Spotlight Images",
            slug: imageTemplateId === "tmpl_mokultur_white_images" ? "mokultur-white-images" : "mokultur-spotlight-images",
            type: "carousel",
            version: 1,
            renderer: "html",
            defaultConfig: { width: 1080, height: 1350 },
            schema: { slideTypes: ["cover", "textImage"] },
            isActive: true,
          }).catch(() => {});
        }
        const slides = sourceAssetIds.map((assetId, index) => ({
          templateSlideType: index === 0 ? "cover" as const : "textImage" as const,
          content: index === 0
            ? { badge: "KULTUR", title: result.content.title, image: assetId, source: "" }
            : { badge: "KULTUR", heading: result.content.title, body: context || sourceText || "", image: assetId, source: "" },
          styleOverrides: { variantId },
        }));
        if (effectiveImageMode === "carousel" && slides.length === 1) {
          slides.push({ templateSlideType: "textImage", content: { badge: "KULTUR", heading: result.content.title, body: context || sourceText || "", image: sourceAssetIds[0], source: "" }, styleOverrides: { variantId } });
        }
        await contentEngine.createOutput({
          contentId: result.content.id,
          type: "carousel",
          name: `${effectiveImageMode === "single" ? "Gambar Tunggal" : "Carousel"} — ${imageTemplateId === "tmpl_mokultur_white_images" ? "Classic White" : "Pop Culture Spotlight"}`,
          templateId: imageTemplateId,
          config: { imageMode: effectiveImageMode, imageTemplateId, variantId, sourceAssetIds, autoGenerated: true, aiSynced: false, aspectRatio: "4:5" },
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
  const sourceType = body.sourceType === "manual" ? "text" : body.sourceType || "x";
  if (!['x', 'text'].includes(sourceType)) {
    throw error(400, "sourceType must be x, text, or a multipart upload");
  }
  if (sourceType === "x" && !/(?:x\.com|twitter\.com)\/[^/]+\/status\/\d+/i.test(body.sourceUrl || "")) {
    throw error(400, "A valid X status URL is required");
  }
  if (sourceType === "text" && !body.sourceText?.trim()) {
    throw error(400, "Source text is required");
  }
  const result = await contentEngine.createContent({
    sourceType,
    sourceUrl: body.sourceUrl,
    sourceText: body.sourceText,
    context: body.context,
    createdBy: body.createdBy || "usr_admin",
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
