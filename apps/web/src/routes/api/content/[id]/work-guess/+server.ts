import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { desc, eq } from "drizzle-orm";
import { db, schema, getAiConfig } from "@mokusocial/database";
import { metadataResolver } from "@mokusocial/caption-engine";
import { chatJson, type LyricsAiConfig } from "@mokusocial/lyrics";
import { sourcePostFromMetadata } from "@mokusocial/shared/src/source-post";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { guessWork, type WorkLookup } from "$lib/server/work-guess";

/** MyAnimeList by title (strict about franchise names, like Identitas karya); 6 seconds at most. */
const lookup: WorkLookup = async (title) => {
  const facts = await metadataResolver.resolveFacts(title, { strict: true, timeoutMs: 6000 });
  if (!facts?.title?.value) return null;
  return {
    title: facts.title.value, studio: facts.studio?.value ?? "", release: facts.release?.value ?? "", url: facts.title.sourceUrl ?? "",
    source: facts.title.source === "jikan" ? "MyAnimeList" : "Basis data internal",
  };
};

/**
 * POST — "Cari karyanya": the work this content is about, as a suggestion for Identitas karya
 * (one short AI call, then MyAnimeList). Read-only: nothing is saved until the person takes it.
 */
export const POST: RequestHandler = async ({ params, locals, request, url }) => {
  const { user, workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const content = await contentInWorkspace(params.id, workspace.id);
  const limited = aiAssistLimited("work-guess", user.id);
  if (limited) return json({ guess: null, message: limited }, { status: 429 });

  const [caption] = await db.select({ structuredContent: schema.captions.structuredContent }).from(schema.captions).where(eq(schema.captions.contentId, params.id)).orderBy(desc(schema.captions.createdAt)).limit(1);
  const structured = (caption?.structuredContent || {}) as Record<string, any>;
  const post = sourcePostFromMetadata(await db.select().from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, params.id)));

  const settings = await getAiConfig();
  const ai: LyricsAiConfig | null = settings.apiKey ? { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens } : null;
  try {
    return json(await guessWork({
      title: content.title, context: content.context, sourceText: post?.text || content.sourceText,
      account: post?.publisher?.handle || post?.author.handle || null,
      caption: { headline: structured.headline, hashtags: Array.isArray(structured.hashtags) ? structured.hashtags.map(String) : [] },
    }, ai ? (messages) => chatJson(ai, messages, { maxTokens: 1024, timeoutMs: 30_000 }) : null, lookup));
  } catch (error) {
    console.error("[work-guess] failed:", error instanceof Error ? error.message : error);
    return json({ guess: null, message: "Karyanya belum bisa dicari. Coba lagi, atau isi Identitas karya sendiri." }, { status: 502 });
  }
};
