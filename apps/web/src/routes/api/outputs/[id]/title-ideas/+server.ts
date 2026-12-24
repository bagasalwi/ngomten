import { json, error } from "@sveltejs/kit";
import { and } from "drizzle-orm";
import { activeEditorialRules, contentTypeFromMetadata, examplesKeepingRules, findEditorialViolations, pickExamples } from "@ngomten/caption-engine";
import { workspaceCaptionRules, workspaceLearnedStyle } from "@ngomten/content-engine";
import { cleanHeadline } from "@ngomten/shared/src/content-title";
import { contentOriginFromMetadata, sourcePostFromMetadata } from "@ngomten/shared/src/source-post";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { db, schema, getAiConfig } from "@ngomten/database";
import { chatJson, type LyricsAiConfig } from "@ngomten/lyrics";
import { desc, eq } from "drizzle-orm";
import { loadContentBrief } from "$lib/server/content-brief";
import { suggestTitles } from "$lib/server/title-ai";
import { workspaceBrand } from "@ngomten/content-engine";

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
  const [output] = await db.select({ contentId: schema.contentOutputs.contentId, config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (!output) throw error(404, "Output not found");
  const [content] = await db.select({ title: schema.contents.title, sourceText: schema.contents.sourceText, context: schema.contents.context }).from(schema.contents).where(eq(schema.contents.id, output.contentId)).limit(1);
  const [caption] = await db.select({ structuredContent: schema.captions.structuredContent }).from(schema.captions).where(eq(schema.captions.contentId, output.contentId)).orderBy(desc(schema.captions.createdAt)).limit(1);
  const structured = (caption?.structuredContent || {}) as Record<string, any>;
  const brief = await loadContentBrief(output.contentId).catch(() => null);
  const briefData = brief?.status === "ready" ? (brief.data as Record<string, any> | null) : null;
  // The clip's speech (a ready transcript of the output's video), the content's type and origin,
  // the imported post, and the headlines the workspace approved: the forms the editor writes in.
  const metadataRows = await db.select().from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, output.contentId));
  const contentType = contentTypeFromMetadata(metadataRows);
  const { presets, rules } = await workspaceCaptionRules(workspace.id);
  const post = sourcePostFromMetadata(metadataRows);
  const mediaAssetId = typeof (output.config as any)?.mediaAssetId === "string" ? (output.config as any).mediaAssetId : null;
  const [speech] = await db.select({ lines: schema.transcripts.lines, status: schema.transcripts.status }).from(schema.transcripts)
    .where(and(eq(schema.transcripts.contentId, output.contentId), eq(schema.transcripts.kind, "speech"), ...(mediaAssetId ? [eq(schema.transcripts.assetId, mediaAssetId)] : [])))
    .orderBy(desc(schema.transcripts.updatedAt)).limit(1);
  const transcript = speech?.status === "ready" && Array.isArray(speech.lines) ? speech.lines.map((line: any) => String(line?.text ?? "").trim()).filter(Boolean).join(" ") : "";

  const settings = await getAiConfig();
  const ai: LyricsAiConfig | null = settings.apiKey ? { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens } : null;
  const maxLength = Math.min(Math.max(Number(body?.maxLength) || 120, 30), 200);
  // Aturan redaksi: a suggested title never names the @akun, the upload, the replies or the post's date.
  const editorial = { rules: activeEditorialRules(rules.editorial, contentType), postCreatedAt: post?.createdAt ?? null };
  const keepsRules = (title: string) => !findEditorialViolations({ headline: title, hook: "", body: "", engagement: "", metadata: {}, copyright: [] }, editorial).length;
  // Headlines marked good first, then the desk's own finished titles, the same Tipe konten before the rest.
  const learned = (await workspaceLearnedStyle(workspace.id, output.contentId).catch(() => null))?.titles.filter((item) => keepsRules(cleanHeadline(item.title))) ?? [];
  const finished = [...learned.filter((item) => item.type === contentType), ...learned.filter((item) => item.type !== contentType)];
  const ideas = await suggestTitles({
    topic: (await workspaceBrand(workspace.id)).topic,
    title: content?.title, context: content?.context,
    caption: { headline: structured.headline, hook: structured.hook, body: structured.body },
    brief: briefData ? { headline: briefData.headline, summary: briefData.summary, points: Array.isArray(briefData.points) ? briefData.points : [] } : null,
    transcript,
    sourceText: post ? `Post X dari @${post.author.handle}${post.publisher ? ` (video dari @${post.publisher.handle})` : ""}: ${post.text}` : content?.sourceText,
    type: contentType ? { id: contentType, label: presets[contentType].label, headline: presets[contentType].headline } : null,
    origin: contentOriginFromMetadata(metadataRows)?.origin ?? null,
    examples: [...new Set([...pickExamples(examplesKeepingRules(rules.examples, editorial), contentType).map((example) => example.headline), ...finished.map((item) => item.title)])].filter(Boolean),
    current: typeof body?.current === "string" ? body.current : "",
  }, { maxLength, emphasis: body?.emphasis !== false }, ai ? (messages) => chatJson(ai, messages, { maxTokens: 1024, timeoutMs: 45_000 }) : null);
  if (!ideas.titles.length) return json(ideas);
  const titles = ideas.titles.filter(keepsRules);
  return json(titles.length ? { ...ideas, titles } : { titles: [], message: "Saran AI melanggar aturan redaksi (mis. menyebut @akun atau tanggal post). Coba lagi." });
};
