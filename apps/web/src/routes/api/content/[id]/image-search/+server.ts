import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { searchWebImages, suggestImageQuery, WebImageError, type ImageChatFn } from "$lib/server/image-search";
import { db, schema, getAiConfig } from "@ngomten/database";
import { captionFromStored } from "@ngomten/caption-engine";
import { chatJson, type LyricsAiConfig } from "@ngomten/lyrics";
import { desc, eq } from "drizzle-orm";
import { workspaceBrand } from "@ngomten/content-engine";

/**
 * POST { query?, title?, subtitle? } — "Cari gambar": pictures from the web for a page of this
 * content. Without `query` the AI writes the search words from the page (`title`, `subtitle`: its
 * title and the small line under it) and the content (name, Referensi, caption). Answers
 * { query, byAI, images: [{ id, url, description, pageUrl, pageTitle, site }] }. Read-only: a
 * picture joins the content through POST /api/content/:id/assets/web.
 */
export const POST: RequestHandler = async ({ params, request, locals, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const content = await contentInWorkspace(params.id, workspace.id);
  if (rateLimited(`image-search:${user.id}`, LIMITS.imageSearch)) return json({ error: "Terlalu banyak pencarian gambar dalam satu jam. Coba lagi nanti." }, { status: 429 });
  const body = await request.json().catch(() => ({}));
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const settings = await getAiConfig();

  let query = text(body?.query, 200);
  let byAI = false;
  if (!query) {
    const [caption] = await db.select({ structuredContent: schema.captions.structuredContent, renderedContent: schema.captions.renderedContent })
      .from(schema.captions).where(eq(schema.captions.contentId, content.id)).orderBy(desc(schema.captions.createdAt)).limit(1);
    const parts = caption ? captionFromStored(caption.structuredContent, caption.renderedContent) : null;
    const ai: LyricsAiConfig | null = settings.apiKey
      ? { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens }
      : null;
    // One short answer: the search does not wait long for it (the title and Via line are used instead).
    const chat: ImageChatFn | null = ai ? (messages) => chatJson(ai, messages, { timeoutMs: 20_000, maxTokens: 300 }) : null;
    const suggested = await suggestImageQuery({
    topic: (await workspaceBrand(workspace.id)).topic,
      title: text(body?.title, 300), subtitle: text(body?.subtitle, 200),
      contentTitle: content.title, context: content.context || content.sourceText,
      caption: parts ? [parts.hook, parts.body].filter(Boolean).join(" ") : "",
    }, chat);
    query = suggested.query;
    byAI = suggested.byAI;
  }
  if (!query) return json({ query: "", byAI: false, images: [], message: "Tulis kata kunci gambar yang dicari." });

  try {
    const images = await searchWebImages(query, settings.searchApiKey);
    return json({ query, byAI, images, ...(images.length ? {} : { message: "Tidak ada gambar untuk kata kunci ini. Coba kata lain, misalnya nama karya dan nomor edisinya." }) });
  } catch (cause) {
    if (cause instanceof WebImageError) return json({ query, byAI, images: [], error: cause.message }, { status: cause.status });
    console.error("[image-search] search failed:", cause instanceof Error ? cause.message : cause);
    return json({ query, byAI, images: [], error: "Pencarian gambar sedang tidak bisa dipakai. Coba lagi sebentar lagi." }, { status: 502 });
  }
};
