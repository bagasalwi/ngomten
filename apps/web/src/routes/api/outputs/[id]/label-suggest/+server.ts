import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { db, schema, getAiConfig } from "@mokusocial/database";
import { identifySong, type LyricsAiConfig } from "@mokusocial/lyrics";
import { searchWebForCaption, formatSearchResultsForPrompt } from "@mokusocial/caption-engine";
import { isHighlight, isMusicTemplate } from "@mokusocial/template-engine";
import { and, desc, eq } from "drizzle-orm";
import { suggestHighlightLabel, type KnownSong } from "$lib/server/label-suggest";

/**
 * Suggests the Highlight label (artist / song). Read-only: the editor shows the result with
 * "Pakai" and never overwrites what the editor typed.
 */
export const POST: RequestHandler = async ({ params, locals }) => {
  const { workspace, user } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const limited = aiAssistLimited("label", user.id);
  if (limited) return json({ error: limited }, { status: 429 });
  const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (!output) throw error(404, "Output not found");
  const config = (output.config || {}) as Record<string, any>;
  if (!isHighlight(output.templateId) && !isHighlight(config.layoutStyle)) return json({ error: "Output ini tidak memakai template Highlight." }, { status: 400 });
  const contentId = output.contentId;

  const suggestion = await suggestHighlightLabel({
    async knownSongs() {
      const songs: KnownSong[] = [];
      const siblings = await db.select({ templateId: schema.contentOutputs.templateId, config: schema.contentOutputs.config })
        .from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId)).orderBy(desc(schema.contentOutputs.updatedAt));
      for (const sibling of siblings) {
        const c = (sibling.config || {}) as Record<string, any>;
        if (isMusicTemplate(sibling.templateId) || isMusicTemplate(c.layoutStyle)) songs.push({ title: c.songTitle, artist: c.songArtist, source: "music" });
      }
      // Before migration 0011 there is no transcripts table; the AI path still works.
      const lyrics = await db.select({ details: schema.transcripts.details }).from(schema.transcripts)
        .where(and(eq(schema.transcripts.contentId, contentId), eq(schema.transcripts.kind, "lyrics")))
        .orderBy(desc(schema.transcripts.updatedAt)).limit(3).catch(() => []);
      for (const row of lyrics) songs.push({ title: row.details?.title, artist: row.details?.artist, source: "lyrics" });
      return songs;
    },
    async context() {
      const [content] = await db.select({ title: schema.contents.title, sourceText: schema.contents.sourceText, sourceUrl: schema.contents.sourceUrl, context: schema.contents.context })
        .from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
      const [caption] = await db.select({ structuredContent: schema.captions.structuredContent }).from(schema.captions)
        .where(eq(schema.captions.contentId, contentId)).orderBy(desc(schema.captions.createdAt)).limit(1);
      const assets = await db.select({ id: schema.mediaAssets.id, type: schema.mediaAssets.type, role: schema.mediaAssets.role, originalFilename: schema.mediaAssets.originalFilename })
        .from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId)).orderBy(desc(schema.mediaAssets.createdAt));
      const sources = assets.filter(asset => asset.role !== "render" && asset.role !== "frame");
      const asset = sources.find(item => item.id === config.mediaAssetId) ?? sources.find(item => item.type === "video") ?? sources[0];
      const speech = await db.select({ lines: schema.transcripts.lines, assetId: schema.transcripts.assetId }).from(schema.transcripts)
        .where(and(eq(schema.transcripts.contentId, contentId), eq(schema.transcripts.kind, "speech"), eq(schema.transcripts.status, "ready")))
        .orderBy(desc(schema.transcripts.updatedAt)).limit(5).catch(() => []);
      const heard = (speech.find(row => row.assetId === asset?.id) ?? speech.find(row => !row.assetId))?.lines;
      const headline = caption?.structuredContent?.headline;
      return {
        ...(content ?? {}),
        caption: typeof headline === "string" ? headline : null,
        filename: asset?.originalFilename ?? null,
        heardLyrics: Array.isArray(heard) ? heard.map(line => line?.text).filter(Boolean).join(" ").slice(0, 400) : null,
      };
    },
    async identify(context) {
      const settings = await getAiConfig();
      const ai: LyricsAiConfig | null = settings.apiKey ? { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens, webSearch: settings.webSearch, searchApiKey: settings.searchApiKey } : null;
      const search = ai && settings.webSearch !== false
        ? async (query: string) => { const web = await searchWebForCaption(ai.apiBase, ai.apiKey, query, 8000, ai.searchApiKey); return web ? formatSearchResultsForPrompt(web) : undefined; }
        : undefined;
      return identifySong(context, { ai, search });
    },
  });
  if (!suggestion) return json({ suggestion: null, message: "Lagu belum dikenali. Ketik nama artis dan judul lagu secara manual." });
  return json({ suggestion });
};
