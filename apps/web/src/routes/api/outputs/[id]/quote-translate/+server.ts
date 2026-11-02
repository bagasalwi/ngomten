import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { db, schema, getAiConfig } from "@mokusocial/database";
import { chatJson, type LyricsAiConfig } from "@mokusocial/lyrics";
import { isReelsQuote } from "@mokusocial/template-engine";
import { eq } from "drizzle-orm";
import { QUOTE_TRANSLATE_MAX, translateQuote } from "$lib/server/reels-ai";

/**
 * POST { text, language? } — "Saran terjemahan" for Reels Quote: one short dialogue line into
 * Indonesian with the global AI config. Read-only: the editor shows the result with "Pakai".
 */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  const { workspace, user } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const limited = aiAssistLimited("quote-translate", user.id);
  if (limited) return json({ error: limited }, { status: 429 });
  if (!(locals as any).user?.id) throw error(401, "Unauthorized");
  const [output] = await db.select({ templateId: schema.contentOutputs.templateId, config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (!output) throw error(404, "Output not found");
  if (!isReelsQuote(output.templateId) && !isReelsQuote((output.config as any)?.layoutStyle)) return json({ error: "Output ini tidak memakai template Kutipan." }, { status: 400 });
  const body = await request.json().catch(() => ({}));
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  if (!text) return json({ error: "Pilih atau ketik baris asli dulu." }, { status: 400 });
  if (text.length > QUOTE_TRANSLATE_MAX) return json({ error: `Saran terjemahan hanya untuk satu baris pendek (maksimal ${QUOTE_TRANSLATE_MAX} karakter).` }, { status: 400 });
  const language = typeof body.language === "string" && /^[a-z]{2,3}$/i.test(body.language) ? body.language.toLowerCase() : undefined;

  const settings = await getAiConfig();
  const ai: LyricsAiConfig | null = settings.apiKey ? { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens } : null;
  const result = await translateQuote(text, language, ai ? (messages) => chatJson(ai, messages, { maxTokens: 1024, timeoutMs: 45_000 }) : null);
  return json(result);
};
