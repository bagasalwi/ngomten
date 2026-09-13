import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { buildSourceKey, contentEngine, inferMediaType } from "@mokusocial/content-engine";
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
    const sourceFile = form.get("sourceFile");
    const context = String(form.get("context") || "").trim();
    const sourceText = String(form.get("sourceText") || "").trim();
    if (!(sourceFile instanceof File) || sourceFile.size === 0) {
      throw error(400, "Source file is required");
    }
    if (!context && !sourceText) {
      throw error(400, "Editorial Context is required for uploaded media without source text");
    }

    const uploadBytes = new Uint8Array(await sourceFile.arrayBuffer());
    const sourceKey = buildSourceKey({ sourceType: "upload", uploadBytes });
    const result = await contentEngine.createContent({
      sourceType: "upload",
      sourceKey,
      uploadBytes,
      originalFilename: sourceFile.name,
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
    if (!hasSourceAsset) {
      const digest = sourceKey.split(":").at(-1)!;
      const extension = sourceFile.name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || "bin";
      const storageKey = StoragePath.sourceMedia(result.content.id, `${digest.slice(0, 32)}.${extension}`);
      await getStorageProvider().put(storageKey, uploadBytes, sourceFile.type);
      await db.insert(schema.mediaAssets).values({
        id: `ast_upload_${digest.slice(0, 24)}`,
        contentId: result.content.id,
        role: "source",
        type: inferMediaType(sourceFile.type, sourceFile.name),
        mimeType: sourceFile.type || "application/octet-stream",
        storageKey,
        originalFilename: sourceFile.name,
      }).catch((insertError: any) => {
        if (insertError?.code !== "ER_DUP_ENTRY" && insertError?.cause?.code !== "ER_DUP_ENTRY") {
          throw insertError;
        }
      });
      shouldProcess = true;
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
