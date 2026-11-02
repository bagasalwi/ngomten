import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { db, schema, getAiConfig } from "@mokusocial/database";
import { chatJson, type LyricsAiConfig } from "@mokusocial/lyrics";
import { desc, eq } from "drizzle-orm";
import { loadContentBrief } from "$lib/server/content-brief";
import { suggestTitles } from "$lib/server/title-ai";

/**
 * POST { current?, maxLength?, emphasis? } — "Saran AI" for Judul: three alternative titles from the
 * content's material (source text, context, caption, Bedah brief). Read-only: nothing is saved.
 */
export const POST: RequestHandler = async ({ params, locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await outputInWorkspace(params.id, workspace.id);
  if (rateLimited(`title-ideas:${user.id}`, LIMITS.titleIdeas)) return json({ titles: [], message: "Terlalu banyak saran judul dalam satu jam. Coba lagi nanti." }, { status: 429 });
  const body = await request.json().catch(() => ({}));
  const [output] = await db.select({ contentId: schema.contentOutputs.contentId }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (!output) throw error(404, "Output not found");
  const [content] = await db.select({ title: schema.contents.title, sourceText: schema.contents.sourceText, context: schema.contents.context }).from(schema.contents).where(eq(schema.contents.id, output.contentId)).limit(1);
  const [caption] = await db.select({ structuredContent: schema.captions.structuredContent }).from(schema.captions).where(eq(schema.captions.contentId, output.contentId)).orderBy(desc(schema.captions.createdAt)).limit(1);
  const structured = (caption?.structuredContent || {}) as Record<string, any>;
  const brief = await loadContentBrief(output.contentId).catch(() => null);
  const briefData = brief?.status === "ready" ? (brief.data as Record<string, any> | null) : null;

  const settings = await getAiConfig();
  const ai: LyricsAiConfig | null = settings.apiKey ? { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens } : null;
  const maxLength = Math.min(Math.max(Number(body?.maxLength) || 120, 30), 200);
  return json(await suggestTitles({
    title: content?.title, sourceText: content?.sourceText, context: content?.context,
    caption: { headline: structured.headline, hook: structured.hook, body: structured.body },
    brief: briefData ? { headline: briefData.headline, summary: briefData.summary, points: Array.isArray(briefData.points) ? briefData.points : [] } : null,
    current: typeof body?.current === "string" ? body.current : "",
  }, { maxLength, emphasis: body?.emphasis !== false }, ai ? (messages) => chatJson(ai, messages, { maxTokens: 1024, timeoutMs: 45_000 }) : null));
};
