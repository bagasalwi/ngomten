import { and, asc, desc, eq, exists, inArray, isNull, ne } from "drizzle-orm";
import { db, schema, readWorkspacePrefs } from "@ngomten/database";
import { contentTypeFromMetadata, isWorkKindId, learnFrom, type FinishedWork, type LearnedStyle } from "@ngomten/caption-engine";

/**
 * A workspace's finished work: the contents it rendered, with the title and the caption they ended
 * with beside what the AI proposed. The next draft learns from it (caption-engine/learning.ts).
 * Files may be gone since (Hapus file, Setelah tayang): the record of the render stays.
 */
const LOOK_BACK = 60;

type OutputRow = { id: string; contentId: string; type: string; config: unknown; createdAt: Date };
type SlideRow = { outputId: string; position: number; content: unknown };
type CaptionRow = { id: string; contentId: string; structured: unknown; rendered: string | null; createdBy: string | null };
type MetadataRow = { contentId: string; key: string; value: string; createdAt: Date };

const object = (value: unknown): Record<string, any> => {
  if (typeof value === "string") { try { return object(JSON.parse(value)); } catch { return {}; } }
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
};
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The rows of finished contents as one work each: the reel's title (else the first page's), the last caption, the AI's first title. */
export function finishedWorks(rows: { outputs: OutputRow[]; slides: SlideRow[]; captions: CaptionRow[]; metadata: MetadataRow[] }): FinishedWork[] {
  const byContent = <T extends { contentId: string }>(items: T[]) => items.reduce((map, item) => map.set(item.contentId, [...(map.get(item.contentId) ?? []), item]), new Map<string, T[]>());
  const captions = byContent(rows.captions), metadata = byContent(rows.metadata);
  return [...byContent(rows.outputs)].map(([contentId, outputs]) => {
    const titles = [...outputs].sort((a, b) => Number(b.type === "video") - Number(a.type === "video")).map((output) => {
      if (output.type === "video") return text(object(output.config).headline);
      const page = object(rows.slides.filter((slide) => slide.outputId === output.id).sort((a, b) => a.position - b.position)[0]?.content);
      return text(page.title) || text(page.heading);
    });
    const written = captions.get(contentId) ?? [], own = metadata.get(contentId) ?? [];
    const first = written[0], last = written.at(-1), prose = object(last?.structured);
    const words = [prose.hook, prose.body].map(text).join(" ").split(/\s+/).filter(Boolean).length;
    const kind = [...own].filter((row) => row.key === "entity_type").sort((a, b) => +b.createdAt - +a.createdAt)[0]?.value;
    return {
      contentId, type: contentTypeFromMetadata(own), ...(isWorkKindId(kind) ? { kind } : {}),
      // Only the AI's own first caption is a proposal; a caption a person wrote is not.
      proposed: first?.createdBy === "usr_auto" ? text(object(first.structured).headline) : "",
      title: titles.find(Boolean) ?? "",
      caption: text(last?.rendered), ...(last ? { captionId: last.id } : {}), ...(words ? { words } : {}),
      chosen: Boolean(last) && last!.createdBy !== "usr_auto",
      at: outputs[0].createdAt.toISOString(),
    };
  });
}

/** What the next draft of a workspace learns from; null when "Belajar dari hasil editan" is off. The content itself is left out. */
export async function workspaceLearnedStyle(workspaceId: string | null | undefined, exceptContentId = "", database = db): Promise<LearnedStyle | null> {
  if (!workspaceId) return null;
  const prefs = object(await readWorkspacePrefs(workspaceId).catch(() => null));
  if (prefs.learnFromEdits === false) return null;
  const { contents, contentOutputs, renders, carouselSlides, captions, contentMetadata } = schema;
  const outputs = await database.select({ id: contentOutputs.id, contentId: contentOutputs.contentId, type: contentOutputs.type, config: contentOutputs.config, createdAt: contents.createdAt })
    .from(contentOutputs).innerJoin(contents, eq(contents.id, contentOutputs.contentId))
    .where(and(eq(contents.workspaceId, workspaceId), isNull(contents.deletedAt), ne(contents.id, exceptContentId),
      exists(database.select({ id: renders.id }).from(renders).where(and(eq(renders.outputId, contentOutputs.id), eq(renders.status, "completed"))))))
    .orderBy(desc(contents.createdAt)).limit(LOOK_BACK);
  if (!outputs.length) return { titles: [], captions: [] };
  const ids = [...new Set(outputs.map((output) => output.contentId))], pages = outputs.filter((output) => output.type !== "video").map((output) => output.id);
  const [slides, written, metadata] = await Promise.all([
    pages.length ? database.select({ outputId: carouselSlides.outputId, position: carouselSlides.position, content: carouselSlides.content }).from(carouselSlides).where(inArray(carouselSlides.outputId, pages)) : [],
    database.select({ id: captions.id, contentId: captions.contentId, structured: captions.structuredContent, rendered: captions.renderedContent, createdBy: captions.createdBy })
      .from(captions).where(inArray(captions.contentId, ids)).orderBy(asc(captions.createdAt)),
    database.select({ contentId: contentMetadata.contentId, key: contentMetadata.key, value: contentMetadata.value, createdAt: contentMetadata.createdAt })
      .from(contentMetadata).where(and(inArray(contentMetadata.contentId, ids), inArray(contentMetadata.key, ["content_type", "entity_type"]))),
  ]);
  return learnFrom(finishedWorks({ outputs, slides: slides as SlideRow[], captions: written, metadata }));
}
