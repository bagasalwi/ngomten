import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { db, schema, getAiConfig } from "@ngomten/database";
import { chatJson, type LyricsAiConfig } from "@ngomten/lyrics";
import { factsFromMetadataRows, usableFact } from "@ngomten/caption-engine";
import { isReelsFacts } from "@ngomten/template-engine";
import { and, desc, eq } from "drizzle-orm";
import { suggestFacts } from "$lib/server/reels-ai";
import { workspaceBrand } from "@ngomten/content-engine";

/**
 * POST — "Saran AI" for Reels Facts: up to three draft facts from the content's own material
 * (source text, editorial context, the latest caption, verified metadata, the speech transcript).
 * Read-only: drafts come back marked `draft` with an empty source for the editor to review.
 */
export const POST: RequestHandler = async ({ params, locals }) => {
  const { workspace, user } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const limited = aiAssistLimited("facts", user.id);
  if (limited) return json({ error: limited }, { status: 429 });
  if (!(locals as any).user?.id) throw error(401, "Unauthorized");
  const [output] = await db.select({ contentId: schema.contentOutputs.contentId, templateId: schema.contentOutputs.templateId, config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (!output) throw error(404, "Output not found");
  const config = (output.config || {}) as Record<string, any>;
  if (!isReelsFacts(output.templateId) && !isReelsFacts(config.layoutStyle)) return json({ error: "Output ini tidak memakai template Fakta." }, { status: 400 });
  const contentId = output.contentId;

  const [content] = await db.select({ title: schema.contents.title, sourceText: schema.contents.sourceText, context: schema.contents.context }).from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
  const [caption] = await db.select({ structuredContent: schema.captions.structuredContent }).from(schema.captions).where(eq(schema.captions.contentId, contentId)).orderBy(desc(schema.captions.createdAt)).limit(1);
  const rows = await db.select().from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, contentId)).catch(() => []);
  const facts = factsFromMetadataRows(rows as any);
  const metadata = ([["Judul", facts.title], ["Studio", facts.studio], ["Genre/Status", facts.genreStatus], ["Rilis", facts.release], ["Format", facts.format]] as const)
    .map(([label, fact]) => { const value = usableFact(fact); return value ? `${label}: ${value}` : ""; }).filter(Boolean);
  const speech = await db.select({ lines: schema.transcripts.lines, assetId: schema.transcripts.assetId }).from(schema.transcripts)
    .where(and(eq(schema.transcripts.contentId, contentId), eq(schema.transcripts.kind, "speech"), eq(schema.transcripts.status, "ready")))
    .orderBy(desc(schema.transcripts.updatedAt)).limit(5).catch(() => []);
  const heard = (speech.find((row) => row.assetId === config.mediaAssetId) ?? speech[0])?.lines;
  const structured = (caption?.structuredContent || {}) as Record<string, any>;

  const settings = await getAiConfig();
  const ai: LyricsAiConfig | null = settings.apiKey ? { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens } : null;
  const result = await suggestFacts({
    topic: (await workspaceBrand(workspace.id)).topic,
    title: content?.title,
    sourceText: content?.sourceText,
    context: content?.context,
    caption: { headline: structured.headline, hook: structured.hook, body: structured.body },
    metadata,
    transcript: Array.isArray(heard) ? heard.map((line: any) => line?.text).filter(Boolean).join(" ") : null,
  }, ai ? (messages) => chatJson(ai, messages, { maxTokens: 2048, timeoutMs: 60_000 }) : null);
  return json(result);
};
