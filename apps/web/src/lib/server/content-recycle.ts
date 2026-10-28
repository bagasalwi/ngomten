import { db, schema } from "@mokusocial/database";
import { copyStoredFile, getStorageProvider } from "@mokusocial/storage";
import { contentEngine } from "@mokusocial/content-engine";
import { and, eq, inArray, isNull } from "drizzle-orm";

/**
 * Daur ulang: a new draft from an older content, to post an evergreen piece again with a fresh
 * caption. Copied: the content's texts, its work identity and facts, every output with its pages,
 * and the media with subtitles. Each media file gets the new content's own storage key (a hard
 * link on local storage: no extra space), because deleting a content removes its whole folder.
 * Not copied: renders, captions, publications, approvals and history.
 */

const rid = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** The copy's key: the same path under the new content's folder (content/<id>/…), else under recycled/. */
export function recycledKey(key: string, fromContentId: string, toContentId: string): string {
  const prefix = `content/${fromContentId}/`;
  if (key.startsWith(prefix)) return `content/${toContentId}/${key.slice(prefix.length)}`;
  // Outside the folder: a short hash of the whole key keeps two files of the same name apart.
  let hash = 5381;
  for (const ch of key) hash = ((hash * 33) ^ ch.charCodeAt(0)) >>> 0;
  return `content/${toContentId}/recycled/${hash.toString(36)}-${key.split("/").pop() || "file"}`;
}

/** Every old id inside a JSON value replaced by its new id (asset and output ids are unique strings). */
export function remapIds<T>(value: T, ids: Map<string, string>): T {
  if (value === null || value === undefined || !ids.size) return value;
  let text = JSON.stringify(value);
  // Longest first, so an id that is the start of another id cannot cut it in half.
  for (const [from, to] of [...ids].sort((a, b) => b[0].length - a[0].length)) text = text.split(from).join(to);
  return JSON.parse(text);
}

export async function recycleContent(contentId: string, workspaceId: string, actorId: string): Promise<{ contentId: string; outputId: string | null }> {
  const [content] = await db.select().from(schema.contents)
    .where(and(eq(schema.contents.id, contentId), eq(schema.contents.workspaceId, workspaceId))).limit(1);
  if (!content) throw new Error("Konten tidak ditemukan.");
  const outputs = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));
  // The content's own media and each output's slot images; rendered files stay with the old content.
  const assets = await db.select().from(schema.mediaAssets)
    .where(and(eq(schema.mediaAssets.contentId, contentId), isNull(schema.mediaAssets.renderId)));
  const slides = outputs.length
    ? await db.select().from(schema.carouselSlides).where(inArray(schema.carouselSlides.outputId, outputs.map((output) => output.id)))
    : [];
  const facts = await db.select().from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, contentId));
  const transcripts = assets.length
    ? await db.select().from(schema.transcripts).where(and(eq(schema.transcripts.contentId, contentId), inArray(schema.transcripts.assetId, assets.map((asset) => asset.id))))
    : [];

  const now = new Date();
  const newContentId = rid("cnt");
  const ids = new Map<string, string>();
  outputs.forEach((output) => ids.set(output.id, rid("out")));
  assets.forEach((asset) => ids.set(asset.id, rid("ast")));
  // Storage keys too (a key can appear in metadata, e.g. an HEVC source's browser preview copy).
  const keys = new Map<string, string>();
  for (const asset of assets) {
    keys.set(asset.storageKey, recycledKey(asset.storageKey, contentId, newContentId));
    const preview = (asset.metadata as any)?.browserPreview?.storageKey;
    if (typeof preview === "string" && preview) keys.set(preview, recycledKey(preview, contentId, newContentId));
  }
  const storage = getStorageProvider();
  const copied: string[] = [];
  try {
    for (const [from, to] of keys) {
      if (!(await storage.exists(from))) continue;
      await copyStoredFile(storage, from, to);
      copied.push(to);
    }
  } catch (error) {
    await Promise.all(copied.map((key) => storage.delete(key).catch(() => {})));
    throw error;
  }
  const remap = new Map([...ids, ...keys]);

  try {
    await db.transaction(async (tx) => {
      await tx.insert(schema.contents).values({
        id: newContentId,
        workspaceId,
        // Unique per workspace: the copy is not the same import as its original.
        sourceKey: `recycle:${newContentId}`,
        title: content.title,
        sourceType: content.sourceType,
        sourceUrl: content.sourceUrl,
        sourceExternalId: content.sourceExternalId,
        sourceText: content.sourceText,
        context: content.context,
        contentStatus: "draft",
        createdBy: actorId,
        createdAt: now,
        updatedAt: now,
      } as typeof schema.contents.$inferInsert);
      if (assets.length) {
        await tx.insert(schema.mediaAssets).values(assets.map((asset) => ({
          ...asset,
          id: ids.get(asset.id)!,
          contentId: newContentId,
          outputId: asset.outputId ? ids.get(asset.outputId) ?? null : null,
          storageKey: keys.get(asset.storageKey) ?? asset.storageKey,
          metadata: remapIds(asset.metadata, remap),
          createdAt: now,
        })));
      }
      for (const output of outputs) {
        await tx.insert(schema.contentOutputs).values({
          id: ids.get(output.id)!,
          contentId: newContentId,
          type: output.type,
          name: output.name,
          status: "draft",
          templateId: output.templateId,
          templateVersion: output.templateVersion,
          config: { ...remapIds((output.config || {}) as Record<string, any>, remap), aiSynced: false },
          activeRenderId: null,
          createdAt: now,
          updatedAt: now,
        } as typeof schema.contentOutputs.$inferInsert);
      }
      if (slides.length) {
        await tx.insert(schema.carouselSlides).values(slides.map((slide) => ({
          ...slide,
          id: rid("sld"),
          outputId: ids.get(slide.outputId)!,
          content: remapIds(slide.content, remap),
          styleOverrides: remapIds(slide.styleOverrides, remap),
          createdAt: now,
          updatedAt: now,
        })));
      }
      if (facts.length) {
        await tx.insert(schema.contentMetadata).values(facts.map((fact) => ({ ...fact, id: rid("cmd"), contentId: newContentId, createdAt: now })));
      }
      if (transcripts.length) {
        await tx.insert(schema.transcripts).values(transcripts.map((transcript) => ({
          ...transcript,
          id: rid("trn"),
          contentId: newContentId,
          assetId: ids.get(transcript.assetId as string) ?? transcript.assetId,
          createdAt: now,
          updatedAt: now,
        })));
      }
    });
  } catch (error) {
    await Promise.all(copied.map((key) => storage.delete(key).catch(() => {})));
    throw error;
  }
  await contentEngine.logAudit("content.recycled", "content", newContentId, actorId, { from: contentId, outputs: outputs.length, assets: assets.length });
  const first = outputs[0] ? ids.get(outputs[0].id)! : null;
  return { contentId: newContentId, outputId: first };
}
