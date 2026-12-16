import { postChatCompletion } from "@ngomten/shared/src/ai-chat";
/**
 * "Tulis ulang bagian ini": one short chat call for one part of a caption (no web search, well
 * inside Cloudflare's request limit). The workspace's caption profile is sent as a guide to its
 * voice; the rest of the caption is the context. Nothing is saved: the editor shows the new text
 * in the part's field with "Kembalikan", and the person saves.
 */
import type { StoredAiConfig } from "@ngomten/database";
import {
  activeEditorialRules,
  assembleCaptionSystemPrompt,
  examplesKeepingRules,
  formatEditorialRulesForPrompt,
  formatStyleRulesForPrompt,
  rewriteCaptionPart,
  rewriteInstruction,
  type CaptionChatFn,
  type CaptionProfileInput,
  type CaptionStyleRules,
  type ContentTypeId,
  type RewritablePart,
} from "@ngomten/caption-engine";
import type { StructuredCaption } from "@ngomten/shared";
import { aiReady } from "@ngomten/shared";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** The provider's chat for a rewrite, or null when no AI is set up. A little warmth so "Versi lain" differs. */
export function captionChatFor(settings: Pick<StoredAiConfig, "apiBaseUrl" | "apiKey" | "model" | "temperature" | "maxTokens"> & Partial<Pick<StoredAiConfig, "provider" | "fallbackModel">>, fetchImpl: FetchLike = globalThis.fetch as FetchLike): CaptionChatFn | null {
  if (!aiReady(settings.apiKey, settings.apiBaseUrl) || !settings.apiBaseUrl || !settings.model) return null;
  return async (messages) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const { response } = await postChatCompletion({
        provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel,
        fetchImpl, signal: controller.signal,
        body: {
          messages,
          temperature: Math.min(Math.max(typeof settings.temperature === "number" ? settings.temperature : 0.7, 0.3), 1),
          // Thinking models spend part of the budget on reasoning; one part needs little more.
          max_tokens: Math.min(Math.max(settings.maxTokens || 0, 1024), 4096),
        },
      });
      if (!response.ok) {
        console.warn(`[caption-rewrite] AI provider response ${response.status}`);
        return null;
      }
      const data = (await response.json()) as any;
      const content = data?.choices?.[0]?.message?.content;
      return typeof content === "string" ? content : null;
    } catch (error) {
      console.warn("[caption-rewrite] AI request failed:", error instanceof Error ? error.message : error);
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * With the workspace's caption rules, the rewrite gets what a generation gets: the banned phrases,
 * the approved examples of the content's type (the voice) and the editorial bans for that type,
 * and its text is held to those bans (rewriteCaptionPart).
 */
export async function rewritePartWithProfile(input: {
  caption: StructuredCaption;
  part: RewritablePart;
  preset?: unknown;
  instruction?: unknown;
  profile: CaptionProfileInput;
  rules?: CaptionStyleRules | null;
  type?: ContentTypeId | null;
  /** The imported post's time (x_post), so its date is never written. */
  postCreatedAt?: string | null;
  /** The workspace's topic (Brand → Topik konten). */
  topic?: string | null;
}, chat: CaptionChatFn | null): Promise<string> {
  const editorial = input.rules ? { rules: activeEditorialRules(input.rules.editorial, input.type ?? null), postCreatedAt: input.postCreatedAt ?? null } : undefined;
  const rules = input.rules && editorial
    ? [formatStyleRulesForPrompt({ ...input.rules, examples: examplesKeepingRules(input.rules.examples, editorial) }, input.type ?? null), formatEditorialRulesForPrompt(editorial)].filter(Boolean).join("\n\n")
    : undefined;
  return rewriteCaptionPart({
    caption: input.caption,
    part: input.part,
    instruction: rewriteInstruction(input.preset, input.instruction),
    styleGuide: assembleCaptionSystemPrompt(input.profile),
    language: input.profile.language,
    rules,
    editorial,
    topic: input.topic || undefined,
  }, chat);
}
