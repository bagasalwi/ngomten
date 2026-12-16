import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema, getAiConfig } from "@ngomten/database";
import { chatJson, type LyricsAiConfig } from "@ngomten/lyrics";
import type { TimedLine } from "@ngomten/shared";
import { and, desc, eq } from "drizzle-orm";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { translateSubtitleLines } from "$lib/server/subtitle-translate";
import { aiReady } from "@ngomten/shared";

/**
 * POST { assetId?, lines? } — "Buat CC Indonesia": the subtitle lines (sent, else the ready speech
 * transcript of the asset) translated to Indonesian, timings kept. Nothing is saved: the editor
 * puts the lines in the output's subtitles (its edited copy).
 */
export const POST: RequestHandler = async ({ params, request, locals, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await contentInWorkspace(params.id, workspace.id);
  if (rateLimited(`subtitle-translate:${user.id}`, LIMITS.titleIdeas)) return json({ error: "Terlalu banyak terjemahan dalam satu jam. Coba lagi nanti." }, { status: 429 });
  const body = await request.json().catch(() => ({}));
  let lines: TimedLine[] = Array.isArray(body?.lines) ? body.lines.filter((line: any) => line && typeof line.text === "string" && Number.isFinite(Number(line.start))).slice(0, 600) : [];
  let language: string | null = null;
  if (!lines.length) {
    const assetId = typeof body?.assetId === "string" ? body.assetId : null;
    const [row] = await db.select({ lines: schema.transcripts.lines, status: schema.transcripts.status, language: schema.transcripts.language }).from(schema.transcripts)
      .where(and(eq(schema.transcripts.contentId, params.id), eq(schema.transcripts.kind, "speech"), ...(assetId ? [eq(schema.transcripts.assetId, assetId)] : [])))
      .orderBy(desc(schema.transcripts.updatedAt)).limit(1);
    if (row?.status === "ready" && Array.isArray(row.lines)) { lines = row.lines as TimedLine[]; language = row.language; }
  }
  if (!lines.length) return json({ error: "Belum ada subtitle untuk diterjemahkan. Buat transkripnya dulu." }, { status: 400 });
  const settings = await getAiConfig();
  if (!aiReady(settings.apiKey, settings.apiBaseUrl)) return json({ error: "AI belum diatur. Terjemahkan sendiri di baris subtitle." }, { status: 503 });
  const ai: LyricsAiConfig = { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens };
  const result = await translateSubtitleLines(lines, (messages) => chatJson(ai, messages, { maxTokens: 4096, timeoutMs: 90_000 }), language);
  if (!result.translated) return json({ error: "AI belum memberi terjemahan. Coba lagi." }, { status: 502 });
  return json({ lines: result.lines, translated: result.translated, total: lines.length });
};
