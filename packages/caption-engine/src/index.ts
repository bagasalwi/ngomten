import { sliceText, wellFormedJson } from "@ngomten/shared/src/well-formed";
import { aiReady, postChatCompletion } from "@ngomten/shared/src/ai-chat";
import { editorRole } from "@ngomten/shared/src/editor-role";
import { formatSourcePostForPrompt, originInstruction } from "@ngomten/shared/src/source-post";
import type {
  StructuredCaption,
  CaptionGenerationInput,
  CaptionAiConfig,
  ValidationResult,
} from "@ngomten/shared";
import type { VerifiedFact, VerifiedFacts } from "./facts";
import {
  usableFact,
  isGrounded,
  isPlaceholder,
  mergeFacts,
  formatFactsForPrompt,
  normalizeTitle,
  pickJikanCandidates,
  validateCaptionFactsRaw,
  WORK_ENTITY_TYPES,
  buildEditorialFallback,
  sanitizeInputTitle,
  isEditorialFallbackValue,
  type FactWarning,
  type EditorialFallback,
  type FieldProvenance,
  type MetadataProvenance,
  type MetadataField,
} from "./facts";
import {
  GoogleCustomSearchProvider,
  researchMetadata,
  resultMatchesTitle,
  type WebSearchProvider,
  type ResearchResult,
} from "./research";

import { buildCaptionTags, formatCaptionCategory, type CaptionTag } from "./tags";
import { designHeadline, markedHeadline } from "./headline-marks";
import { normalizeCaptionText, renderStructuredCaption } from "./render";
import { buildVariantsInstruction, splitCaptionVariants, VARIANT_ANGLES } from "./variants";
import { formatStyleForPrompt, type CaptionStyle } from "./style";
import { unverifiedClaimList, withoutClaims, withoutNoteEcho, type UnverifiedClaim } from "./note-echo";
import { buildClaimCheckMessages, parseClaimCheck } from "./claim-check";
import { contentTypeInstruction, type ContentTypeId, type ContentTypePreset } from "./content-types";
import { EDITORIAL_PRIMARY_INSTRUCTION } from "./generation";
import { captionLengthInstruction, formatLearnedTitlesForPrompt, learnedExamples, questionOpeners, type LearnedStyle } from "./learning";
import { buildResearchPlanMessages, factsFirstInstruction, missingNumbers, parseResearchPlan, RESEARCH_SOURCES, RESEARCH_TEXT_MAX, ResearchCache, researchKey, type ResearchPlan } from "./research-plan";
import { formatStyleRulesForPrompt, normalizeStyleRules, stripEnglishDisclaimer, type CaptionStyleRules } from "./style-rules";
import {
  activeEditorialRules,
  contextForPrompt,
  examplesKeepingRules,
  findEditorialViolations,
  formatEditorialRetryNote,
  formatEditorialRulesForPrompt,
  reviseForEditorialRules,
  type EditorialCheck,
  type EditorialReport,
  type EditorialRetryRequest,
  type EditorialVariantRecord,
} from "./editorial-rules";
import { matchFranchiseCopyright, type FranchiseCopyright } from "./franchise-copyright";
import { isAnthropicHost, supportsWebSearch, webSearchRoute } from "./web-search";
import { DEFAULT_WORK_KINDS, kindHasDataBlock, resolveWorkKind, workKindInstruction, workKindPreset, type WorkKindId } from "./work-kinds";
import { withReferenceTitle, writtenWorkKind } from "./reference";

export type { CaptionAiConfig };

/** The context a caption is written from when the content has none (neutral: not every content is an anime). */
const DEFAULT_CONTEXT = "Kabar terbaru";
/** Hashtags per caption: five is the house rule; up to eight when a kind asks for more (an artist's Japanese name, a campaign tag). */
export const HASHTAG_MIN = 5;
export const HASHTAG_MAX = 8;
/** A "#word" in the model's text. One that goes on with a hyphen ("#C-56") is an issue code, not a tag. */
const HASHTAG_IN_TEXT = /(?:^|\s)#[\p{L}\p{N}_]+(?![\p{L}\p{N}_-])/gu;
/**
 * A hashtag has a letter and at least two characters: "#36", "#0" and "#c" are a comic's issue
 * numbers the body mentions ("The Amazing Spider-Man #36"), which used to lead the tags (12 Nov 2026).
 */
export const isHashtag = (tag: string): boolean => /^#[\p{L}\p{N}_]{2,}$/u.test(tag) && /\p{L}/u.test(tag);
export * from "./facts";
export * from "./web-search";
export * from "./research";
export * from "./tags";
export * from "./headline-marks";
export * from "./render";
export * from "./style";
export * from "./variants";
export * from "./parts";
export * from "./generation";
export * from "./note-echo";
export * from "./claim-check";
export * from "./content-types";
export * from "./style-rules";
export * from "./learning";
export * from "./research-plan";
export * from "./editorial-rules";
export * from "./franchise-copyright";
export * from "./work-kinds";
export * from "./modes";
export * from "./reference";


function kb(value: string, sourceUrl?: string): VerifiedFact {
  return { value, source: "knowledge_base", confidence: 0.99, ...(sourceUrl ? { sourceUrl } : {}) };
}

/**
 * Curated, manually verified entries. `aliases` entries may be detected inside free-form text.
 * Entries whose title is a common word (e.g. "Another") use `exactTitles` instead: they match only
 * when the normalized lookup query IS the title, never from free text or a longer title.
 */
interface KnowledgeBaseEntry { aliases?: RegExp; exactTitles?: string[]; facts: VerifiedFacts }

const MAL_ANOTHER = "https://myanimelist.net/anime/11111/Another";

const KNOWLEDGE_BASE: KnowledgeBaseEntry[] = [
  { aliases: /\bperfect blue\b/i, facts: { entityType: "film",
      title: kb("Perfect Blue"), studio: kb("Madhouse"),
      genreStatus: kb("Psychological Thriller / Classic Film"), release: kb("1997-02-28"),
      copyright: [kb("© 1997 Satoshi Kon / Madhouse / Rex Entertainment"), kb("© Yoshikazu Takeuchi / Tokuma Shoten")] } },
  { aliases: /\b(neon genesis )?evangelion\b|\beva\b/i, facts: { entityType: "anime",
      title: kb("Neon Genesis Evangelion"), studio: kb("Gainax / Tatsunoko Production"),
      genreStatus: kb("Mecha / Psychological / Completed"), release: kb("1995-10-04"),
      copyright: [kb("© khara, inc."), kb("© GAINAX / Project Eva.")] } },
  { aliases: /\bcowboy bebop\b/i, facts: { entityType: "anime",
      title: kb("Cowboy Bebop"), studio: kb("Sunrise"),
      genreStatus: kb("Space Western / Sci-Fi / Completed"), release: kb("1998-04-03"),
      copyright: [kb("© Hajime Yatate / Sunrise / Bandai Visual")] } },
  // Another (2012 TV). Verified against MyAnimeList: TV, P.A. Works, Horror/Mystery, aired
  // 2012-01-10, Finished Airing. Copyright is intentionally omitted (not verified).
  { exactTitles: ["Another"], facts: { entityType: "anime",
      title: kb("Another", MAL_ANOTHER), studio: kb("P.A. Works", MAL_ANOTHER),
      genreStatus: kb("Horror / Mystery / Completed", MAL_ANOTHER), release: kb("2012-01-10", MAL_ANOTHER) } },
];

/** Words that may stand beside a known title without naming another work ("Perfect Blue film"). */
const KB_FILLER_WORDS = new Set(["anime", "film", "the", "series", "serial", "tv"]);

/** The alias is all the query names: nothing but filler words is left beside it. */
function aliasCoversQuery(alias: RegExp, query: string): boolean {
  if (!alias.test(query)) return false;
  return normalizeTitle(query.replace(alias, " ")).split(" ").every((word) => !word || KB_FILLER_WORDS.has(word));
}

/**
 * Lookup by explicit query. Exact-title entries require normalized equality.
 * `strict` is for a title a person typed (Identitas karya): an alias answers only when it is the
 * whole title, so "Evangelion: 3.0+1.0 Thrice Upon a Time" (the 2021 film) is looked up on
 * MyAnimeList instead of getting the 1995 series' studio and date.
 */
export function findKnowledgeBaseEntry(query: string, opts: { strict?: boolean } = {}): KnowledgeBaseEntry | undefined {
  const nq = normalizeTitle(query ?? "");
  if (!nq) return undefined;
  return KNOWLEDGE_BASE.find((e) =>
    (e.exactTitles ?? []).some((t) => normalizeTitle(t) === nq)
    || (e.aliases ? (opts.strict ? aliasCoversQuery(e.aliases, query) : e.aliases.test(query)) : false));
}

/** Detection inside free-form text: alias entries only (exact-title entries never fire here). */
function detectKnowledgeBaseAlias(text: string): KnowledgeBaseEntry | undefined {
  return KNOWLEDGE_BASE.find((e) => e.aliases?.test(text));
}

/**
 * Metadata Research Layer (Section 40)
 * Resolves factual anime/film metadata without LLM hallucination.
 * Never fabricates placeholder values: a miss returns null, not a guess.
 */
export class MetadataResolver {
  /** Web research fallback provider. Defaults to Google CSE, which reports "not_configured"
   *  (no network) unless GOOGLE_CUSTOM_SEARCH_API_KEY and GOOGLE_CUSTOM_SEARCH_CX are set. */
  webSearch: WebSearchProvider = new GoogleCustomSearchProvider();

  setWebSearchProvider(p: WebSearchProvider) { this.webSearch = p; }

  /** Tier 3: low-confidence web research. Only for anime/film titles; never returns verified facts. */
  async researchWeb(title: string, entityType?: VerifiedFacts["entityType"], timeoutMs = 3000): Promise<ResearchResult> {
    try {
      return await researchMetadata(this.webSearch, title, { entityType, timeoutMs });
    } catch {
      return { provider: this.webSearch.name, status: "error", queries: [], reason: "research failed" };
    }
  }

  async resolveFacts(query: string, opts: { timeoutMs?: number; strict?: boolean } = {}): Promise<VerifiedFacts | null> {
    const q = query?.trim() ?? "";
    if (!q) return null;
    const hit = findKnowledgeBaseEntry(q, { strict: opts.strict });
    if (hit) return structuredClone(hit.facts);
    if (q.length > 120) return null;
    return (await this.searchJikan(q, opts.timeoutMs))[0]?.facts ?? null;
  }

  /** Returns up to 3 scored candidates (score >= JIKAN_MIN_SCORE); used for UI suggestions too. */
  async searchJikan(q: string, timeoutMs = 3000) {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=5&sfw=true`, { signal: controller.signal });
      if (!res.ok) return [];
      const json = (await res.json()) as any;
      const items: any[] = json?.data ?? [];
      // Rejects ambiguous result sets and non-exact matches for common-word titles.
      return pickJikanCandidates(q, items);
    } catch { return []; } finally { clearTimeout(t); }
  }

  /** @deprecated Legacy shape kept for existing callers; returns null on miss instead of fabricating a fallback. */
  async resolve(q: string): Promise<{
    title: string; studio: string; genreStatus: string; release: string;
    copyright: string[]; confidence: number;
    /** Provenance of the resolved title (knowledge_base / jikan) for persisted metadata rows. */
    source: string; sourceUrl?: string;
  } | null> {
    const f = await this.resolveFacts(q);
    if (!f?.title) return null;
    return {
      title: f.title.value, studio: f.studio?.value ?? "", genreStatus: f.genreStatus?.value ?? "",
      release: f.release?.value ?? "", copyright: (f.copyright ?? []).map((c) => c.value),
      confidence: f.title.confidence,
      source: f.title.source, sourceUrl: f.studio?.sourceUrl ?? f.title.sourceUrl,
    };
  }
}

export const metadataResolver = new MetadataResolver();

/** Whether a request mentions a profile's trigger (e.g. "CAPTION"), case-insensitively, spaces flexible. */
export function isCaptionTrigger(text: string | null | undefined, trigger: string | null | undefined): boolean {
  const words = String(trigger || "").trim().split(/\s+/).filter(Boolean).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!text || !words.length) return false;
  return new RegExp(words.join("\\s+"), "i").test(text);
}

/** Web sources returned by Google Search grounding (Gemini via an OpenAI-compatible proxy). */
export interface WebGrounding {
  /** Text segments of the answer that the search results support. */
  supportedText: string[];
  /** Search results the model used, in grounding-chunk order. */
  sources: { title: string; uri: string }[];
  /** Per supported segment, the indices into `sources`. */
  supports: { text: string; sourceIndices: number[] }[];
  queries: string[];
}

export const TAVILY_SEARCH_URL = "https://api.tavily.com/search";

/** Why a search gave nothing: the settings page's "Tes pencarian" says it, a caption only carries on. */
export interface WebSearchAttempt {
  web?: WebGrounding;
  /** Which service was asked; absent when none was. */
  via?: "tavily" | "proxy";
  /** "no_route": nothing to ask (no query or key, or Anthropic without a Tavily key). */
  reason?: "no_route" | "http" | "empty" | "failed";
  /** The HTTP status of a refused search ("http"). */
  status?: number;
}

/**
 * Web search run before the AI call so every model gets sourced results, not only Gemini.
 * With a Tavily key it calls Tavily directly; otherwise it goes through the AI proxy's
 * `/v1/search` endpoint (OmniRoute: Tavily, Serper, …). Both return `results[]` with url/title/content.
 */
export async function attemptWebSearch(apiBase: string, apiKey: string, query: string, timeoutMs = 12000, searchApiKey?: string): Promise<WebSearchAttempt> {
  const q = sliceText(query.replace(/\s+/g, " ").trim(), 200);
  const tavilyKey = searchApiKey?.trim();
  const key = tavilyKey || apiKey;
  if (!q || !key) return { reason: "no_route" };
  // Anthropic has no search endpoint of its own: without a Tavily key there is nothing to ask.
  if (!tavilyKey && isAnthropicHost(apiBase)) return { reason: "no_route" };
  const via = tavilyKey ? "tavily" : "proxy";
  const url = tavilyKey ? TAVILY_SEARCH_URL : `${apiBase.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1/search`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: wellFormedJson({ query: q, max_results: 6 }),
      signal: controller.signal,
    });
    if (!res.ok) return { via, reason: "http", status: res.status };
    const body = (await res.json()) as any;
    const results: any[] = Array.isArray(body?.results) ? body.results : [];
    const sources: WebGrounding["sources"] = [];
    const supports: WebGrounding["supports"] = [];
    for (const r of results) {
      const uri = String(r?.url ?? "").trim();
      if (!/^https?:\/\//.test(uri) || sources.some((s) => s.uri === uri)) continue;
      // Cut on whole characters: half an emoji makes the AI request invalid JSON (well-formed.ts).
      const text = sliceText(String(r?.snippet ?? r?.content ?? "").replace(/\s+/g, " ").trim(), 700);
      sources.push({ title: sliceText(String(r?.title ?? "Sumber web"), 200), uri });
      if (text) supports.push({ text, sourceIndices: [sources.length - 1] });
    }
    if (!sources.length) return { via, reason: "empty" };
    return { via, web: { supportedText: supports.map((s) => s.text), sources, supports, queries: [q] } };
  } catch {
    return { via, reason: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

/** The caption's search. Fail-soft: any error or empty result returns undefined and the caption carries on. */
export async function searchWebForCaption(apiBase: string, apiKey: string, query: string, timeoutMs = 12000, searchApiKey?: string): Promise<WebGrounding | undefined> {
  return (await attemptWebSearch(apiBase, apiKey, query, timeoutMs, searchApiKey)).web;
}

/** Prompt block listing pre-searched results, numbered so the model can lean on them. */
export function formatSearchResultsForPrompt(web: WebGrounding): string {
  const lines = web.sources.map((source, i) => {
    const snippet = web.supports.find((s) => s.sourceIndices.includes(i))?.text ?? "";
    return `[${i + 1}] ${source.title} (${source.uri})${snippet ? `\n${snippet}` : ""}`;
  });
  return ["HASIL PENCARIAN WEB (sumber fakta; pakai hanya yang relevan dengan konteks, jangan menyebut nomor sumber di caption):", ...lines].join("\n\n");
}

/** Several searches as one: a result of each in turn, so the last query counts as much as the first; at most `max`, each page once. */
export function interleaveResults(found: WebGrounding[], max: number): WebGrounding {
  const all: WebGrounding = { supportedText: [], sources: [], supports: [], queries: found.flatMap((web) => web.queries) };
  for (let place = 0; all.sources.length < max && found.some((web) => place < web.sources.length); place++) {
    for (const web of found) {
      const source = web.sources[place];
      if (!source || all.sources.length >= max || all.sources.some((known) => known.uri === source.uri)) continue;
      all.sources.push(source);
      const text = web.supports.find((support) => support.sourceIndices.includes(place))?.text;
      if (text) { all.supports.push({ text, sourceIndices: [all.sources.length - 1] }); all.supportedText.push(text); }
    }
  }
  return all;
}

/** Combines native grounding (Gemini) with pre-searched results; native sources stay first. */
export function mergeWebGrounding(a?: WebGrounding, b?: WebGrounding): WebGrounding | undefined {
  if (!a) return b;
  if (!b) return a;
  const sources = [...a.sources];
  const supports = [...a.supports];
  for (const [i, source] of b.sources.entries()) {
    let index = sources.findIndex((s) => s.uri === source.uri);
    if (index === -1) { sources.push(source); index = sources.length - 1; }
    for (const support of b.supports.filter((s) => s.sourceIndices.includes(i))) supports.push({ text: support.text, sourceIndices: [index] });
  }
  return { supportedText: supports.map((s) => s.text), sources, supports, queries: [...a.queries, ...b.queries] };
}

/** Reads Gemini grounding metadata as forwarded by LiteLLM-style proxies (Sumopod). */
export function parseWebGrounding(data: any): WebGrounding | undefined {
  const raw = data?.vertex_ai_grounding_metadata;
  const items: any[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const sources: WebGrounding["sources"] = [];
  const supports: WebGrounding["supports"] = [];
  const queries: string[] = [];
  for (const item of items) {
    const offset = sources.length;
    for (const chunk of item?.groundingChunks ?? []) {
      sources.push({ title: String(chunk?.web?.title ?? chunk?.retrievedContext?.title ?? "Sumber web"), uri: String(chunk?.web?.uri ?? chunk?.retrievedContext?.uri ?? "") });
    }
    for (const support of item?.groundingSupports ?? []) {
      const text = String(support?.segment?.text ?? "").trim();
      if (text) supports.push({ text, sourceIndices: (support?.groundingChunkIndices ?? []).map((i: number) => i + offset) });
    }
    for (const q of item?.webSearchQueries ?? []) queries.push(String(q));
  }
  // Some proxies only forward OpenAI-style url citations.
  for (const a of data?.choices?.[0]?.message?.annotations ?? []) {
    const c = a?.url_citation;
    if (c?.url && !sources.some((s) => s.uri === c.url)) sources.push({ title: String(c.title ?? "Sumber web"), uri: String(c.url) });
  }
  if (!sources.length && !supports.length) return undefined;
  return { supportedText: supports.map((s) => s.text), sources, supports, queries };
}

/**
 * Strict validator for a structured caption. `disclaimer` is the profile's closing line; when
 * given, the caption must carry exactly that line.
 */
export function validateStructuredCaption(caption: StructuredCaption, options: { disclaimer?: string | null; kind?: WorkKindId | null } = {}): ValidationResult {
  const errors: string[] = [];

  // 1. Headline
  if (!caption.headline || caption.headline.trim().length < 3) {
    errors.push("Headline is missing or too short");
  }

  // 2. Hook
  if (!caption.hook || caption.hook.trim().length < 10) {
    errors.push("Hook opening paragraph is missing");
  }

  // 3. Body
  if (!caption.body || caption.body.trim().length < 10) {
    errors.push("Main body paragraph is missing");
  }
  if (/secara\s+analitis/i.test(caption.body)) {
    errors.push("Body must not contain forbidden phrase 'Secara Analitis'");
  }

  // 4. Metadata (the data block belongs to anime and film; the other kinds have none)
  if (!caption.metadata.title && kindHasDataBlock(options.kind)) {
    errors.push("Metadata title is required");
  }

  // Check forbidden headings
  const combined = JSON.stringify(caption);
  if (/data\s+teknis:/i.test(combined)) {
    errors.push("Must not use 'Data Teknis:' heading");
  }
  if (/engagement:/i.test(combined)) {
    errors.push("Must not use 'Engagement:' heading");
  }

  // 5. Disclaimer exact match (the profile's line)
  const expectedDisclaimer = (options.disclaimer ?? caption.disclaimer ?? "").trim();
  if ((caption.disclaimer ?? "").trim() !== expectedDisclaimer) {
    errors.push(
      `Disclaimer must exactly match: "${expectedDisclaimer}"`
    );
  }

  // 6. Hashtags: 5 to 8 (five is the house rule; a music or game caption may add the artist's
  // Japanese name or a campaign tag), all lowercase, no spaces. Japanese and Korean letters are fine.
  if (!Array.isArray(caption.hashtags) || caption.hashtags.length < HASHTAG_MIN || caption.hashtags.length > HASHTAG_MAX) {
    errors.push(`Must have ${HASHTAG_MIN} to ${HASHTAG_MAX} hashtags (found ${caption.hashtags?.length || 0})`);
  }
  if (Array.isArray(caption.hashtags)) {
    for (const tag of caption.hashtags) {
      if (!tag.startsWith("#")) {
        errors.push(`Hashtag "${tag}" must start with #`);
      }
      if (tag !== tag.toLowerCase()) {
        errors.push(`Hashtag "${tag}" must be all lowercase`);
      }
      if (/\s/.test(tag)) {
        errors.push(`Hashtag "${tag}" must not contain spaces`);
      }
    }
  }

  // 7. No em dash
  if (combined.includes("—")) {
    errors.push("Em dash character '—' is strictly forbidden in captions");
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * A workspace's caption style (caption_profiles). Generation sends one system prompt: the
 * profile's system prompt, then its format, style and footer instructions, each separated by a
 * blank line, with `{{disclaimer}}` replaced by the profile's disclaimer and, for a language other
 * than Indonesian, one line asking for that language. Empty parts add nothing, so a profile that
 * holds its whole prompt in systemPrompt (the original workspace's, migration 0017) is sent byte for byte.
 */
export interface CaptionProfileInput {
  systemPrompt: string;
  formatInstruction?: string | null;
  styleInstruction?: string | null;
  footerInstruction?: string | null;
  /** Closing line kept on every parsed caption (before the hashtags); empty = none. */
  disclaimer?: string | null;
  trigger?: string | null;
  language?: string | null;
}

const LANGUAGE_NAMES: Record<string, string> = { en: "Inggris", ja: "Jepang", ko: "Korea", zh: "Mandarin", ms: "Melayu" };

/**
 * Starter profile for a workspace that has not written its own (new workspaces get a copy as
 * their first caption profile). Neutral Indonesian; keeps the output contract the parser reads.
 */
export const STARTER_CAPTION_PROFILE: Required<{ [K in keyof CaptionProfileInput]: string }> & { name: string; slug: string; description: string } = {
  name: "Caption standar",
  slug: "caption-standar",
  description: "Profil awal. Sesuaikan gaya bahasa, format dan penutup dengan media Anda.",
  trigger: "CAPTION",
  language: "id",
  systemPrompt: `Kamu editor media sosial. Tulis caption Instagram dari konteks yang diberikan.

Susunan output (wajib, dipisahkan satu baris kosong):
## [Judul yang menarik dan jelas]

[Paragraf pembuka yang langsung ke inti kabar]

[Satu sampai dua paragraf penjelasan singkat]

(Hanya bila konten membahas satu karya: film, serial, anime, game, musik, atau buku)
Anime/Film: [Judul resmi]
Studio: [Studio]
Genre/Status: [Genre / Status]
Release: [Tanggal atau periode rilis]

[Satu pertanyaan singkat untuk pembaca]

© [Pemegang hak cipta lengkap, satu baris per pemegang]

{{disclaimer}}

#hashtag1 #hashtag2 #hashtag3 #hashtag4 #hashtag5

Jangan menulis teks lain di luar susunan ini, dan jangan tulis keterangan dalam tanda kurung di atas. Jangan mengarang fakta: kalau studio, rilis, atau hak cipta tidak bisa dipastikan, tulis "Belum diumumkan" dan jangan tulis baris ©.`,
  formatInstruction: "Hashtag: tepat 5, huruf kecil semua, tanpa spasi. Jangan tulis label seperti \"Hook:\" atau \"Engagement:\".",
  styleInstruction: "Gaya bahasa: santai, jelas, informatif, tidak terlalu formal. Jangan gunakan tanda pisah panjang (—).",
  footerInstruction: "",
  disclaimer: "Konten ini dibuat untuk informasi dan hiburan.",
};

/** The system prompt sent for a profile (see CaptionProfileInput). */
export function assembleCaptionSystemPrompt(profile: CaptionProfileInput = STARTER_CAPTION_PROFILE): string {
  const disclaimer = profile.disclaimer ?? "";
  const fill = (text: string | null | undefined) => (text ?? "").split("{{disclaimer}}").join(disclaimer);
  const parts = [profile.systemPrompt, profile.formatInstruction, profile.styleInstruction, profile.footerInstruction]
    .map(fill).filter((part) => part.trim().length > 0);
  const language = (profile.language || "id").trim().toLowerCase();
  if (language && language !== "id") parts.push(`Tulis seluruh caption dalam bahasa ${LANGUAGE_NAMES[language] || language}.`);
  return parts.join("\n\n");
}

/** "#slug" for a workspace (its slug without separators), the fifth fallback hashtag. */
export function workspaceHashtag(slug: string | null | undefined): string {
  const tag = String(slug || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return tag ? `#${tag}` : "";
}

export interface ResearchSummary {
  provider: string;
  status: ResearchResult["status"];
  queries: string[];
  reason?: string;
  evidence?: { field: string; value: string; sourceUrl: string; resultTitle: string }[];
  conflicts?: string[];
}

export interface CaptionGenerationReport {
  caption: StructuredCaption;
  /** Verified facts only (confidence >= MIN_FACT_CONFIDENCE). Never contains fallbacks. */
  facts: VerifiedFacts;
  warnings: FactWarning[];
  usedAI: boolean;
  /** Where each rendered metadata value came from. */
  provenance: MetadataProvenance;
  /** Low-confidence web research candidate used for empty fields (if any). */
  researchFacts?: VerifiedFacts;
  research?: ResearchSummary;
  editorialFallback?: EditorialFallback;
  /** Google Search sources used by the model (Gemini grounding), when web search ran. */
  webGrounding?: WebGrounding;
  /** Copyright lines the model wrote that no source backs; shown in the UI as suggestions. */
  copyrightSuggestions: string[];
  /** Deterministic main tags from entityType (never from AI output). */
  tags: CaptionTag[];
  /** `tags` joined in template category format, e.g. "Info Kultur, Anime". */
  category: string;
  /** The kind the caption was written as (work-kinds.ts): from Identitas, or guessed from the texts. */
  workKind?: { id: WorkKindId; source: "identity" | "detected" } | null;
  /** The editorial bans in force, the retries they caused and what was taken out (editorial-rules.ts). */
  editorial?: EditorialReport;
  /** Why no AI caption came back ("unconfigured": no key and no local AI server). */
  aiFailure?: AiFailure;
}

export type CaptionVariantStage = "facts" | "writing" | "checking";

export interface CaptionVariantsOptions {
  /** How many options (1 to 5, default 3). */
  count?: number;
  /** Tones and length for this generation (notes go in `customNotes`). */
  style?: CaptionStyle;
  onStage?: (stage: CaptionVariantStage) => void | Promise<void>;
}

/** One option: a checked caption and the angle it took. */
export interface CaptionVariant {
  angle: string;
  caption: StructuredCaption;
  warnings: FactWarning[];
  provenance: MetadataProvenance;
  copyrightSuggestions: string[];
  /** Retries and removals for the editorial bans (kept with the stored option). */
  editorial?: EditorialVariantRecord;
}

export interface CaptionVariantsReport extends Omit<CaptionGenerationReport, "caption" | "warnings" | "provenance" | "copyrightSuggestions"> {
  variants: CaptionVariant[];
  /** The model that wrote the options (the fallback model when the main one was busy). */
  model?: string;
  /** Why there is no AI answer: the service busy (429/503/529), an error, a timeout or an empty answer. */
  aiFailure?: AiFailure;
  /** The provider's HTTP status when it refused ("busy" or "error"). */
  aiStatus?: number;
}

export type AiFailure = "busy" | "error" | "timeout" | "empty" | "unconfigured";
/** What a completion attempt reports back (requestAIText's `outcome`). */
interface AiOutcome { model?: string; failure?: AiFailure; status?: number }

export interface MetadataFillOptions {
  /** Low-confidence research candidates (e.g. Google). Used only when no verified/grounded value. */
  research?: VerifiedFacts;
  /** Explicit editorial fallback. When omitted, empty fields render as "TBA" (legacy behaviour). */
  fallback?: EditorialFallback;
  /** Google Search grounding of the AI answer. Values backed by it count as sourced. */
  webGrounding?: WebGrounding;
  /** The workspace's copyright presets per franchise (Profil caption), matched on the work's titles. */
  franchises?: readonly FranchiseCopyright[];
  /** Other names of the work (Identitas, the title hint) a preset or a web result may match. */
  workTitles?: Array<string | null | undefined>;
  /** The kind the caption is written as; kinds without a data block get no metadata lines at all. */
  kind?: WorkKindId | null;
}

/** First source URL of a grounded segment containing `value`, or undefined when no segment backs it.
 *  A studio written as "Studio MAPPA" is found as "MAPPA" too. */
function webSourceFor(value: string, web: WebGrounding | undefined): string | undefined {
  if (!web) return undefined;
  const needles = [...new Set([normalizeTitle(value), normalizeTitle(value.replace(/^studios?\s+/i, ""))])].filter((needle) => needle.length >= 2);
  if (!needles.length) return undefined;
  const support = web.supports.find((s) => { const hay = normalizeTitle(s.text); return needles.some((needle) => hay.includes(needle)); });
  if (!support) return undefined;
  return web.sources[support.sourceIndices[0]]?.uri ?? "";
}

/** The rights holders of a line: "© 2024 A / B, C Production Committee" → ["A", "B", "C"]. */
function copyrightHolders(line: string): string[] {
  return line.replace(/^©\s*/, "").replace(/^\(?\d{4}(?:\s*[-–]\s*\d{4})?\)?\s*/, "")
    .split(/\s*[\/,|]\s*/)
    .map((part) => normalizeTitle(part.replace(/production committee|製作委員会|\bproject\b|\binc\b\.?|\bco\b\.?,?\s*ltd\.?|\bltd\b\.?|\ball rights reserved\b/gi, " ")))
    .filter((part) => part.length >= 2);
}

/**
 * A copyright line counts as sourced only from a web result about the work itself: a result whose
 * title names one of the work's titles, and whose text holds the whole line or every rights holder
 * in it. A holder that merely appears somewhere in the results (Pokémon in a Hatsune Miku search)
 * is not enough. Returns the result's URL, or undefined.
 */
function webCopyrightSource(line: string, web: WebGrounding | undefined, titles: string[]): string | undefined {
  if (!web || !titles.length) return undefined;
  const whole = normalizeTitle(line.replace(/^©\s*/, ""));
  const holders = copyrightHolders(line);
  for (const [index, source] of web.sources.entries()) {
    if (!titles.some((title) => resultMatchesTitle(title, { title: source.title, snippet: "", link: source.uri }))) continue;
    const text = ` ${normalizeTitle([source.title, ...web.supports.filter((support) => support.sourceIndices.includes(index)).map((support) => support.text)].join(" "))} `;
    if ((whole && text.includes(whole)) || (holders.length && holders.every((holder) => text.includes(` ${holder} `)))) return source.uri;
  }
  return undefined;
}

/** The names of the work a copyright may be matched on: verified facts, the input's titles, and the
 *  title the caption writes when a source backs it (never one the model alone came up with). */
function workTitlesFor(facts: VerifiedFacts, metadataTitle: string, titleProvenance: FieldProvenance | undefined, groundingText: string, extra: Array<string | null | undefined> = []): string[] {
  const titles: string[] = [];
  const add = (value: string | null | undefined) => { const text = String(value ?? "").trim(); if (text && !isPlaceholder(text) && !isEditorialFallbackValue(text) && !titles.includes(text)) titles.push(text); };
  add(usableFact(facts.title));
  extra.forEach(add);
  const trusted = titleProvenance && (titleProvenance.status === "verified" || titleProvenance.status === "grounded_source" || (titleProvenance.status === "web_grounded" && titleProvenance.source === "google_search"));
  if (metadataTitle && trusted) add(metadataTitle);
  // "Judul (Judul Jepang)": each name on its own, when the source text names it.
  for (const part of metadataTitle.split(/\s*[()]\s*/).map((item) => item.trim()).filter((item) => item.length >= 3)) {
    if (part !== metadataTitle && isGrounded(part, groundingText)) add(part);
  }
  return titles;
}

/** Deterministically overwrites metadata/copyright in a generated caption.
 *  Priority per field: verified fact > value grounded in source text > research candidate
 *  (unverified) > explicit editorial fallback > "TBA". Verified facts can never be changed by
 *  the model. renderStructuredCaption/the output format is never altered, only the values. */
export function enforceVerifiedMetadata(
  caption: StructuredCaption, facts: VerifiedFacts, groundingText: string,
  fill: MetadataFillOptions = {},
): { caption: StructuredCaption; warnings: FactWarning[]; provenance: MetadataProvenance; copyrightSuggestions: string[] } {
  const warnings: FactWarning[] = [];
  const web = fill.webGrounding;
  const nonWork = facts.entityType && !WORK_ENTITY_TYPES.includes(facts.entityType) && facts.entityType !== "general";
  // Music, game, series, a person, an event, a general topic: the caption has no data block, so
  // every metadata line stays empty whatever the model wrote (Identitas' title is the subject, not "Anime/Film").
  const noBlock = fill.kind !== undefined && !kindHasDataBlock(fill.kind);
  const provenance = {} as MetadataProvenance;
  const pick = (field: MetadataField, modelValue?: string): string => {
    if (noBlock) {
      provenance[field] = { status: "editorial_fallback", value: "", source: "omitted" };
      return "";
    }
    const verified = usableFact(facts[field]);
    const mv = modelValue?.trim();
    if (verified) {
      if (mv && normalizeTitle(mv) !== normalizeTitle(verified)) warnings.push({ field, code: `${field}_overridden`, modelValue: mv });
      const f = facts[field]!;
      provenance[field] = { status: "verified", value: verified, source: f.source, sourceUrl: f.sourceUrl, confidence: f.confidence };
      return verified;
    }
    const allowGrounding = !(field === "title" && nonWork);
    if (mv && allowGrounding && !isEditorialFallbackValue(mv) && isGrounded(mv, groundingText)) {
      provenance[field] = { status: "grounded_source", value: mv, source: "source_text" };
      return mv;
    }
    // Values the model found with Google Search: kept when a search result backs them.
    if (mv && web && allowGrounding && !isPlaceholder(mv) && mv !== "TBA" && !isEditorialFallbackValue(mv)) {
      const sourceUrl = webSourceFor(mv, web);
      if (sourceUrl !== undefined) {
        provenance[field] = { status: "web_grounded", value: mv, source: "google_search", sourceUrl: sourceUrl || undefined };
        return mv;
      }
      // Title and genre are naming/classification of what was searched, not standalone claims.
      if (field === "title" || field === "genreStatus") {
        provenance[field] = { status: "web_grounded", value: mv, source: "google_search_answer", sourceUrl: web.sources[0]?.uri };
        warnings.push({ field, code: `${field}_search_unmatched`, modelValue: mv });
        return mv;
      }
    }
    const fb = fill.fallback?.[field];
    // The model is expected to echo research/fallback values; that is not an "unverified" invention.
    const researched = field !== "title" ? fill.research?.[field] : undefined;
    const echoesFill = mv && ((researched && normalizeTitle(mv) === normalizeTitle(researched.value))
      || (fb && normalizeTitle(mv) === normalizeTitle(fb)));
    if (mv && !isPlaceholder(mv) && mv !== "TBA" && !echoesFill) warnings.push({ field, code: `${field}_unverified`, modelValue: mv });
    if (researched?.value && !isPlaceholder(researched.value)) {
      provenance[field] = { status: "research_unverified", value: researched.value, source: researched.source, sourceUrl: researched.sourceUrl, confidence: researched.confidence };
      warnings.push({ field, code: `${field}_research_unverified`, modelValue: researched.value });
      return researched.value;
    }
    if (fb) {
      provenance[field] = { status: "editorial_fallback", value: fb, source: field === "title" && fill.fallback?.titleFromInput ? "input_title" : "editorial_policy" };
      warnings.push({ field, code: `${field}_editorial_fallback` });
      return fb;
    }
    // Unknown: left out of the caption (the renderer writes no line for it), never a label.
    provenance[field] = { status: "editorial_fallback", value: "", source: "omitted" };
    return "";
  };
  const m = caption.metadata;
  const metadata = {
    title: pick("title", m.title), studio: pick("studio", m.studio),
    genreStatus: pick("genreStatus", m.genreStatus), release: pick("release", m.release),
  };
  // Copyright (7 Nov 2026): verified facts, else the workspace's preset for the work's franchise,
  // else a web result about the work itself; otherwise none. Never a holder the model guessed.
  const factCopyright = (facts.copyright ?? []).map((c) => usableFact(c)).filter(Boolean) as string[];
  let copyright = factCopyright;
  const copyrightSuggestions: string[] = [];
  const titles = workTitlesFor(facts, metadata.title, provenance.title, groundingText, fill.workTitles);
  const franchise = factCopyright.length ? null : matchFranchiseCopyright(fill.franchises, titles);
  const unbacked = (lines: string[]) => {
    for (const c of caption.copyright) {
      if (lines.some((line) => normalizeTitle(line) === normalizeTitle(c)) || (fill.fallback?.copyright ?? []).includes(c)) continue;
      warnings.push({ field: "copyright", code: "copyright_unverified", modelValue: c });
      if (!isPlaceholder(c)) copyrightSuggestions.push(normalizeCaptionText(c));
    }
  };
  if (copyright.length) {
    provenance.copyright = { status: "verified", value: copyright.join(" | "), source: facts.copyright?.[0]?.source };
  } else if (franchise) {
    copyright = [franchise.copyright];
    provenance.copyright = { status: "verified", value: franchise.copyright, source: "franchise_preset" };
    unbacked(copyright);
  } else {
    const fbCopyright = fill.fallback?.copyright ?? [];
    const sources = caption.copyright.map((c) => (isPlaceholder(c) ? undefined : webCopyrightSource(c, web, titles)));
    copyright = caption.copyright.filter((_, index) => sources[index] !== undefined);
    unbacked(copyright);
    if (copyright.length) {
      provenance.copyright = { status: "web_grounded", value: copyright.join(" | "), source: "google_search", sourceUrl: sources.find(Boolean) };
    } else if (fbCopyright.length) {
      copyright = [...fbCopyright];
      provenance.copyright = { status: "editorial_fallback", value: copyright.join(" | "), source: "editorial_policy" };
      warnings.push({ field: "copyright", code: "copyright_editorial_fallback" });
    } else {
      provenance.copyright = { status: "editorial_fallback", value: "", source: "omitted" };
    }
  }
  const next = { ...caption, metadata, copyright: copyright.map(normalizeCaptionText) };
  next.renderedCaption = renderStructuredCaption(next);
  return { caption: next, warnings, provenance, copyrightSuggestions };
}

/** Prompt block listing research candidates and editorial fallback, clearly labelled as non-facts. */
export function formatFallbackForPrompt(research: VerifiedFacts | undefined, fb: EditorialFallback): string {
  const r = (k: "studio" | "genreStatus" | "release") => research?.[k]
    ? `${research[k]!.value} (riset web, belum terverifikasi, sumber: ${research[k]!.sourceUrl ?? "-"})` : undefined;
  const omit = "(tidak diketahui: jangan tulis baris ini)";
  return [
    "RESEARCH/EDITORIAL FALLBACK (BUKAN fakta terverifikasi; hanya untuk field VERIFIED FACTS yang TBA):",
    `Anime/Film: ${fb.title || omit}`,
    `Studio: ${r("studio") ?? (fb.studio || omit)}`,
    `Genre/Status: ${r("genreStatus") ?? (fb.genreStatus || omit)}`,
    `Release: ${r("release") ?? (fb.release || omit)}`,
    `Copyright: ${fb.copyright.length ? fb.copyright.join(" | ") : "(kosongkan, jangan tulis baris ©)"}`,
    "- Tulis nilai di metadata tanpa keterangan dalam kurung.",
    "- Field yang tidak diketahui tidak ditulis sama sekali (bukan TBA, Belum diumumkan, atau Tidak terverifikasi).",
    "- Jangan menyebut nilai fallback/riset ini sebagai fakta di hook atau body.",
  ].join("\n");
}

/**
 * The option's caption without what the claim check flagged ("belum terverifikasi"), re-rendered:
 * the sentence, or only the part of it no source backs; the same caption when nothing was flagged.
 */
export function withoutUnverifiedClaims(caption: StructuredCaption, warnings: Array<{ code: string; modelValue?: string; repaired?: string }> | null | undefined): StructuredCaption {
  const sentences = unverifiedClaimList(warnings);
  if (!sentences.length) return caption;
  const { caption: cleaned, changed } = withoutClaims(caption, sentences);
  return changed ? { ...cleaned, renderedCaption: renderStructuredCaption(cleaned) } : caption;
}

/** Warnings for placeholder-looking values that slipped past generation (not blocking). */
export function validateCaptionFacts(c: StructuredCaption): FactWarning[] {
  return validateCaptionFactsRaw(
    { title: c.metadata.title, studio: c.metadata.studio, genreStatus: c.metadata.genreStatus, release: c.metadata.release },
    c.copyright,
  );
}

/** The workspace's caption rules as the engine takes them; null when the caller passed none. */
function styleRulesFor(input: CaptionGenerationInput): CaptionStyleRules | null {
  return input.styleRules ? normalizeStyleRules(input.styleRules) : null;
}

/**
 * The editorial bans for a generation: the workspace's switches for the content's type (all on
 * when the caller passed no rules, or the content has no type yet), and the imported post's time
 * so its date is recognised in any form.
 */
export function editorialCheckFor(input: Pick<CaptionGenerationInput, "styleRules" | "typePreset" | "sourcePost">): EditorialCheck {
  const rules = input.styleRules ? normalizeStyleRules(input.styleRules) : null;
  return { rules: activeEditorialRules(rules?.editorial ?? null, input.typePreset?.id ?? null), postCreatedAt: input.sourcePost?.createdAt ?? null };
}

/** The rules without approved examples that break a ban in force (they would teach it back). */
function withoutBreakingExamples(rules: CaptionStyleRules, check: EditorialCheck): CaptionStyleRules {
  return { ...rules, examples: examplesKeepingRules(rules.examples, check) };
}

/** What the post itself says: the imported post's text, else the source text, else the reference. */
const postText = (input: Pick<CaptionGenerationInput, "sourcePost" | "sourceText" | "context">) => input.sourcePost?.text || input.sourceText || input.context || "";

/** The rules with the examples a prompt shows: the ones marked good, then finished captions of the workspace, none that breaks a ban. */
function withLearnedExamples(input: CaptionGenerationInput, check: EditorialCheck, type: ContentTypeId | null, kind: WorkKindId | null): CaptionStyleRules | null {
  const own = input.styleRules ? withoutBreakingExamples(normalizeStyleRules(input.styleRules), check) : null;
  const learned = input.learned as LearnedStyle | null | undefined;
  if (!learned?.captions.length) return own;
  const rules = own ?? normalizeStyleRules(null);
  return { ...rules, examples: learnedExamples(rules.examples, { ...learned, captions: examplesKeepingRules(learned.captions, check) }, type, kind) };
}

/** The prompt text of an option's angle (its label when the model named its own). */
function anglePrompt(label: string): string {
  return VARIANT_ANGLES.find((angle) => angle.label === label)?.prompt ?? label;
}

/**
 * Main Caption Engine implementation with provider-neutral AI integration
 */
/**
 * Jenis karya of a generation: Identitas first, then the kind the reference names outright
 * ("Game: …", Anime "…"), else the guess from the texts' words.
 */
function workOf(identity: VerifiedFacts["entityType"] | null | undefined, input: CaptionGenerationInput, context: string): ReturnType<typeof resolveWorkKind> {
  const written = identity ? null : writtenWorkKind(context);
  if (written) return { kind: written, source: "detected" };
  return resolveWorkKind((identity ?? null) as WorkKindId | null, input.titleHint, input.fallbackTitle, context, input.sourceText);
}

export class CaptionEngine {
  /** Finished research, for the next run on the same material (research-plan.ts). */
  private readonly researched = new ResearchCache<WebGrounding>();

  /** Returns only the alias that is explicitly recognized in the KB; never a loose guess from free text. */
  private detectKnownTitle(text: string): string | null {
    const hit = detectKnowledgeBaseAlias(text);
    if (!hit) return null;
    return usableFact(hit.facts.title) ?? null;
  }

  async generate(input: CaptionGenerationInput): Promise<StructuredCaption> {
    return (await this.generateDetailed(input)).caption;
  }

  /** Facts (KB, Jikan, web research) and the fill policy a generation works with; no AI call. */
  private async prepareGeneration(input: CaptionGenerationInput) {
    const context = input.context || input.sourceText || "";
    const grounding = [context, input.sourceText ?? ""].join("\n");
    // Jenis karya: Identitas first, then what the reference names, else the texts' guess (a concert is music, not an anime to look up on MyAnimeList).
    const work = workOf(input.verifiedFacts?.entityType ?? null, input, context);
    const dataBlock = kindHasDataBlock(work.kind);
    // Identitas naming another entry of a known franchise ("Evangelion: 3.0+1.0" beside the 1995
    // series): the series' data is not its data, wherever the series' name turns up.
    const hintAlias = input.titleHint ? detectKnowledgeBaseAlias(input.titleHint) : undefined;
    const otherEntry = hintAlias && !findKnowledgeBaseEntry(input.titleHint!, { strict: true }) ? hintAlias : undefined;
    const ownFacts = (found: VerifiedFacts | null) => (found && otherEntry && found.title?.value === otherEntry.facts.title?.value ? null : found);
    const kbHit = dataBlock ? ownFacts(await metadataResolver.resolveFacts(this.detectKnownTitle(grounding) ?? "")) : null;
    const hinted = dataBlock && input.titleHint ? await metadataResolver.resolveFacts(input.titleHint, { strict: true }) : null;
    // Tier 2b: KB/Jikan lookup on the input title (content title / query). Jikan is title-scored,
    // so a news-style headline simply misses instead of matching a random show.
    const inputTitle = sanitizeInputTitle(input.fallbackTitle);
    const missingAny = (f: VerifiedFacts) => !usableFact(f.title) || !usableFact(f.studio) || !usableFact(f.genreStatus) || !usableFact(f.release);
    let facts = mergeFacts(input.verifiedFacts, hinted, kbHit);
    if (dataBlock && inputTitle && missingAny(facts) && normalizeTitle(inputTitle) !== normalizeTitle(input.titleHint ?? "")) {
      facts = mergeFacts(facts, ownFacts(await metadataResolver.resolveFacts(inputTitle)));
    }

    // Tier 3: web research for still-empty fields (anime/film only, explicit titles only).
    const isWork = dataBlock && (!facts.entityType || WORK_ENTITY_TYPES.includes(facts.entityType));
    const researchTitle = usableFact(facts.title) ?? sanitizeInputTitle(input.titleHint) ?? inputTitle;
    const needsResearch = !usableFact(facts.studio) || !usableFact(facts.genreStatus) || !usableFact(facts.release);
    let research: ResearchSummary | undefined;
    let researchFacts: VerifiedFacts | undefined;
    if (isWork && researchTitle && needsResearch) {
      const r = await metadataResolver.researchWeb(researchTitle, facts.entityType);
      research = {
        provider: r.provider, status: r.status, queries: r.queries, reason: r.reason,
        evidence: r.candidate?.evidence, conflicts: r.candidate?.conflicts,
      };
      researchFacts = r.candidate?.facts;
    }

    // The workspace's copyright preset for the work's franchise counts as a fact (the AI gets it).
    const franchises = styleRulesFor(input)?.franchises ?? [];
    const hintTitle = sanitizeInputTitle(input.titleHint);
    if (!facts.copyright?.length) {
      const preset = matchFranchiseCopyright(franchises, [usableFact(facts.title), hintTitle]);
      if (preset) facts = { ...facts, copyright: [{ value: preset.copyright, source: "franchise_preset", confidence: 1 }] };
    }

    // The data block's title when no source knows the work: the one Identitas or the reference
    // names (the hint). The content's own name is not one: it is a headline, a template's or a
    // file's name (12 Nov 2026: 39 captions in three weeks, none named a work). It stays a query
    // for the lookups above, and is written when one of them or the source text confirms it.
    const editorialFallback = buildEditorialFallback(facts.entityType, usableFact(facts.title) ?? hintTitle);
    const fill: MetadataFillOptions = { research: researchFacts, fallback: editorialFallback, franchises, workTitles: [hintTitle], kind: work.kind };
    // The badge follows the kind (a detected music news gets "Music" too; Identitas can change it).
    const badgeKind = work.kind ?? facts.entityType;
    const extras = {
      research, researchFacts, editorialFallback,
      tags: buildCaptionTags(badgeKind, facts, input.brandCategory), category: formatCaptionCategory(badgeKind, facts, input.brandCategory),
      workKind: work.kind ? { id: work.kind, source: work.source! } : null,
    };
    const useAI = input.useAI !== false && (process.env.NODE_ENV !== "test" || input.useAI === true);
    return { grounding, facts, fill, extras, useAI, editorial: editorialCheckFor(input) };
  }

  /** One option from the AI's text: parsed, notes and English disclaimer out, metadata and copyright checked. */
  private checkedCaption(text: string, input: CaptionGenerationInput, facts: VerifiedFacts, grounding: string, fill: MetadataFillOptions, web: WebGrounding | undefined) {
    const profile = input.profile ?? STARTER_CAPTION_PROFILE;
    const context = input.context || input.sourceText || DEFAULT_CONTEXT;
    const kind = workKindPreset(fill.kind, input.kindPresets);
    const parsed = this.withoutNotes(this.parseAICaption(text, context, { disclaimer: profile.disclaimer ?? "", hashtag: input.brandHashtag, kindTags: kind?.hashtags, dataBlock: kindHasDataBlock(fill.kind) }), input);
    const checked = enforceVerifiedMetadata(parsed, facts, grounding, { ...fill, webGrounding: web });
    // A copyright suggestion that names an account ("© @akun") is never offered (Aturan redaksi).
    const editorial = editorialCheckFor(input);
    if (!editorial.rules.length || !checked.copyrightSuggestions.length) return checked;
    const keeps = (line: string) => !findEditorialViolations({ headline: "", hook: "", body: "", engagement: "", metadata: {}, copyright: [line] }, editorial).length;
    return { ...checked, copyrightSuggestions: checked.copyrightSuggestions.filter(keeps) };
  }

  /** The caption without sentences that repeat the style notes (note-echo.ts), re-rendered when changed. */
  private withoutNotes(caption: StructuredCaption, input: CaptionGenerationInput): StructuredCaption {
    const notes = withoutNoteEcho(caption, [input.customNotes, input.additionalInstruction]);
    if (notes.changed) console.warn("[CaptionEngine] The AI copied the style notes into the caption; those sentences were taken out.");
    // An English disclaimer never belongs in the caption (the profile's own closing line is kept).
    const disclaimer = stripEnglishDisclaimer(notes.caption);
    if (!notes.changed && !disclaimer.changed) return caption;
    return { ...disclaimer.caption, renderedCaption: renderStructuredCaption(disclaimer.caption) };
  }

  async generateDetailed(rawInput: CaptionGenerationInput): Promise<CaptionGenerationReport> {
    // A work named in the reference ("Anime: Frieren") is the title hint when Identitas gave none.
    const input = withReferenceTitle(rawInput);
    const { grounding, facts, fill, extras, useAI, editorial } = await this.prepareGeneration(input);
    const singleOutcome: AiOutcome = {};
    if (useAI) {
      const ai = await this.requestAIText(input, facts, fill, { editorial, outcome: singleOutcome });
      if (ai) {
        const first = { angle: "", ...this.checkedCaption(ai.content, input, facts, grounding, fill, ai.webGrounding) };
        // A caption that breaks an editorial ban is written again (the violations named), then cleaned.
        const revised = await reviseForEditorialRules([first], editorial, async (requests) => {
          const retry = await this.requestAIText(input, facts, fill, { editorial, searched: ai.searched, retry: { note: formatEditorialRetryNote(requests[0].violations), angles: [] } });
          return retry ? [{ angle: "", ...this.checkedCaption(retry.content, input, facts, grounding, fill, retry.webGrounding ?? ai.webGrounding) }] : null;
        });
        const { caption, warnings, provenance, copyrightSuggestions } = revised.variants[0];
        return { caption, facts, warnings, usedAI: true, provenance, webGrounding: ai.webGrounding, copyrightSuggestions, ...extras, editorial: revised.report };
      }
    }
    const fallback = this.generateDeterministic(input, facts);
    const { caption, warnings, provenance, copyrightSuggestions } = enforceVerifiedMetadata(fallback, facts, grounding, fill);
    return { caption, facts, warnings, usedAI: false, provenance, copyrightSuggestions, ...(singleOutcome.failure ? { aiFailure: singleOutcome.failure } : {}), ...extras };
  }

  /**
   * `count` caption options (default 3) from ONE AI call: different angles and hooks, the same
   * verified facts (every option goes through enforceVerifiedMetadata) and hashtag rules. One web
   * search as for a single caption. Without an AI answer: one template option, usedAI false.
   * `onStage` reports "facts" (lookups and search), "writing" (the AI call) and "checking".
   */
  async generateVariants(rawInput: CaptionGenerationInput, options: CaptionVariantsOptions = {}): Promise<CaptionVariantsReport> {
    const input = withReferenceTitle(rawInput);
    const count = Math.min(Math.max(Math.round(options.count ?? 3), 1), 5);
    const stage = async (value: CaptionVariantStage) => { try { await options.onStage?.(value); } catch { /* progress is best effort */ } };
    await stage("facts");
    const { grounding, facts, fill, extras, useAI, editorial } = await this.prepareGeneration(input);
    const outcome: AiOutcome = {};
    if (useAI) {
      const ai = await this.requestAIText(input, facts, fill, { variants: count, style: options.style, onBeforeCompletion: () => stage("writing"), outcome, editorial });
      if (ai) {
        await stage("checking");
        const seen = new Set<string>();
        const variants: CaptionVariant[] = [];
        for (const raw of splitCaptionVariants(ai.content, count)) {
          const checked = this.checkedCaption(raw.text, input, facts, grounding, fill, ai.webGrounding);
          if (seen.has(checked.caption.renderedCaption)) continue;
          seen.add(checked.caption.renderedCaption);
          variants.push({ angle: raw.angle, ...checked });
        }
        if (variants.length) {
          // Options that break an editorial ban are written again in one call (their angles kept,
          // the violations named), at most EDITORIAL_MAX_RETRIES times; what still breaks one is taken out.
          const revised = await reviseForEditorialRules(variants, editorial, async (requests: EditorialRetryRequest[]) => {
            const retry = await this.requestAIText(input, facts, fill, {
              variants: requests.length, style: options.style, editorial, searched: ai.searched,
              retry: { note: formatEditorialRetryNote(requests.flatMap((request) => request.violations)), angles: requests.map((request) => request.angle) },
            });
            if (!retry) return null;
            const parts = splitCaptionVariants(retry.content, requests.length);
            return requests.map((request, k) => (parts[k] ? { angle: request.angle, ...this.checkedCaption(parts[k].text, input, facts, grounding, fill, retry.webGrounding ?? ai.webGrounding) } : null));
          });
          const checked = revised.variants.map((variant, index) => ({ ...variant, editorial: revised.report.variants[index] }));
          return { variants: checked, facts, usedAI: true, webGrounding: ai.webGrounding, model: outcome.model, ...extras, editorial: revised.report };
        }
        outcome.failure = "empty";
      }
    }
    await stage("checking");
    const fallback = enforceVerifiedMetadata(this.generateDeterministic(input, facts), facts, grounding, fill);
    return { variants: [{ angle: VARIANT_ANGLES[0].label, ...fallback }], facts, usedAI: false, ...(outcome.failure ? { aiFailure: outcome.failure } : {}), ...(outcome.status ? { aiStatus: outcome.status } : {}), ...extras };
  }

  /**
   * Sentences of each option that state a fact the sources do not back (a date, a number, a studio,
   * staff or cast name, a release, what "fans" or "the community" think, praise for an adaptation):
   * the editorial context, the imported post with its replies, the verified facts and the web
   * results are the only sources. One short AI call for all options. Each sentence returned is
   * checked against its option's text (a model's paraphrase is dropped). Null without an answer.
   */
  async findUnsupportedClaims(
    input: CaptionGenerationInput,
    variants: Array<{ caption: StructuredCaption }>,
    extra: { facts?: VerifiedFacts; web?: WebGrounding } = {},
  ): Promise<UnverifiedClaim[][] | null> {
    if (!variants.length) return [];
    const cfg = input.aiConfig || {};
    const apiKey = cfg.apiKey || process.env.AI_API_KEY || "";
    const useAI = input.useAI !== false && (process.env.NODE_ENV !== "test" || input.useAI === true);
    const apiBase = cfg.apiBase || process.env.AI_API_BASE || "https://ai.sumopod.com/v1";
    if (!aiReady(apiKey, apiBase) || !useAI) return null;
    const model = cfg.model || process.env.AI_MODEL || "MiniMax-M2.7-highspeed";
    const sources = [
      input.context ? `Konteks editorial: ${input.context}` : "",
      input.sourcePost ? formatSourcePostForPrompt(input.sourcePost, input.contentOrigin) : input.sourceText ? `Teks sumber: ${input.sourceText}` : "",
      extra.facts ? formatFactsForPrompt(extra.facts) : "",
      extra.web?.supportedText?.length ? `Hasil pencarian web:\n${sliceText(extra.web.supportedText.join("\n"), RESEARCH_TEXT_MAX)}` : "",
    ].filter(Boolean).join("\n\n");
    const optionText = (caption: StructuredCaption) => [caption.headline, caption.hook, caption.body, caption.engagement].filter(Boolean).join("\n");
    const messages = buildClaimCheckMessages(sources, variants.map((variant) => optionText(variant.caption)), input.brandTopic);
    const norm = (value: string) => value.replace(/\s+/g, " ").trim();
    // An answer that cannot be read is asked for once more: without one nothing would be marked.
    for (let attempt = 1; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      try {
        const { response: res } = await postChatCompletion({
          provider: cfg.provider, apiBase, apiKey, model, fallbackModel: cfg.fallbackModel, signal: controller.signal,
          body: { messages, temperature: 0, max_tokens: 2500 },
        });
        if (!res.ok) return null;
        const data = (await res.json()) as any;
        const claims = parseClaimCheck(data?.choices?.[0]?.message?.content, variants.length);
        // Each sentence is checked against its option's text: a model's paraphrase is dropped.
        if (claims) return claims.map((list, index) => list.filter((claim) => norm(optionText(variants[index].caption)).includes(claim.sentence)).slice(0, 8));
        console.warn(`[CaptionEngine] Claim check: unreadable answer (${attempt}/2)`);
      } catch (error) {
        console.warn("[CaptionEngine] Claim check failed:", error instanceof Error ? error.message : error);
        return null;
      } finally {
        clearTimeout(timeout);
      }
    }
    return null;
  }

  /**
   * The option that fits the content best, for a caption no person picks (a content's first caption
   * is written as three options like "Buat 3 pilihan", then one is kept): one short AI call compares
   * the options with the source. Without an answer, the option with the fewest fact warnings (the
   * first on a tie). The reason is one Indonesian sentence for the caption panel.
   */
  async pickBestVariant(
    input: CaptionGenerationInput,
    variants: Array<{ caption: StructuredCaption; warnings: Array<{ field: string; code: string }>; angle?: string }>,
  ): Promise<{ index: number; reason: string; usedAI: boolean }> {
    if (variants.length <= 1) return { index: 0, reason: "", usedAI: false };
    const fewestWarnings = variants.reduce((best, variant, index) => (variant.warnings.length < variants[best].warnings.length ? index : best), 0);
    const fallback = { index: fewestWarnings, reason: "Pilihan dengan catatan fakta paling sedikit.", usedAI: false };
    const cfg = input.aiConfig || {};
    const apiKey = cfg.apiKey || process.env.AI_API_KEY || "";
    const useAI = input.useAI !== false && (process.env.NODE_ENV !== "test" || input.useAI === true);
    const apiBase = cfg.apiBase || process.env.AI_API_BASE || "https://ai.sumopod.com/v1";
    if (!aiReady(apiKey, apiBase) || !useAI) return fallback;
    const model = cfg.model || process.env.AI_MODEL || "MiniMax-M2.7-highspeed";
    const source = sliceText([input.context, input.sourceText && input.sourceText !== input.context ? input.sourceText : ""].filter(Boolean).join("\n\n"), 3000);
    const options = variants.map((variant, index) => [
      `### Pilihan ${index + 1}${variant.angle ? ` (${variant.angle})` : ""}`,
      // The design takes its title from the picked option, so the title counts too.
      variant.caption.headline ? `Judul: ${variant.caption.headline}` : "",
      sliceText(variant.caption.renderedCaption, 2400),
      // The post's own dates and counts this option leaves out.
      ...((lost) => (lost.length ? [`(Tidak menyebut angka atau tanggal dari post: ${lost.join(", ")})`] : []))(missingNumbers(postText(input), `${variant.caption.headline}\n${variant.caption.renderedCaption}`)),
      variant.warnings.length ? `(Catatan pemeriksa fakta: ${variant.warnings.slice(0, 3).map((warning) => `${warning.field} ${warning.code}`).join("; ")})` : "",
    ].filter(Boolean).join("\n")).join("\n\n");
    // What this desk ends up using, so the pick is the one it would make.
    const liked = learnedExamples([], input.learned as LearnedStyle | null | undefined, (input.typePreset?.id as ContentTypeId | undefined) ?? null)
      .map((item) => `- ${item.headline ? `Judul: ${item.headline}. ` : ""}${sliceText(item.caption.replace(/\s+/g, " "), 360)}`);
    // The examples may all open with a question by chance; the habit over many captions is the measure.
    const questions = questionOpeners(input.learned as LearnedStyle | null | undefined);
    const prompt = [
      `Konten sumber:\n${source || "(tidak ada teks sumber)"}`,
      liked.length ? `Judul dan caption yang akhirnya dipakai redaksi ini di konten lain (contoh seleranya saja):\n${liked.join("\n")}` : "",
      options,
      `Pilih SATU caption yang paling cocok untuk konten ini: fakta kuncinya paling lengkap (siapa atau karya apa, apa yang terjadi, kapan, di mana, siapa di baliknya), setia pada sumber, pembukanya kuat tanpa berlebihan, dan enak dibaca. Fakta dari pencarian web diperiksa terpisah, jadi pilihan yang memuatnya tidak kurang setia; yang ditandai unverified_claim di catatan memang belum terbukti${liked.length ? ". Di antara yang sama lengkapnya, pilih yang paling dekat dengan selera redaksi di atas" : ""}${questions !== null ? `. Kira-kira ${questions} dari 10 caption redaksi ini dibuka dengan pertanyaan, jadi pembuka pertanyaan bukan alasan memilih` : ""}. Jawab hanya JSON: {"pilihan": <nomor 1-${variants.length}>, "alasan": "<satu kalimat bahasa Indonesia, paling banyak 25 kata>"}`,
    ].filter(Boolean).join("\n\n");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const { response: res } = await postChatCompletion({
        provider: cfg.provider, apiBase, apiKey, model, fallbackModel: cfg.fallbackModel, signal: controller.signal,
        body: {
          messages: [
            { role: "system", content: `Kamu ${editorRole(input.brandTopic, "redaktur media sosial Indonesia")} yang teliti. Kamu memilih caption Instagram terbaik untuk sebuah berita.` },
            { role: "user", content: prompt },
          ],
          temperature: 0.2,
          // Thinking models spend part of the budget on reasoning before the short answer.
          max_tokens: 1024,
        },
      });
      if (!res.ok) return fallback;
      const data = (await res.json()) as any;
      const text = String(data?.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "");
      const json = text.match(/\{[\s\S]*\}/)?.[0];
      let choice = NaN;
      let reason = "";
      if (json) {
        try {
          const parsed = JSON.parse(json);
          choice = Number(parsed.pilihan ?? parsed.choice);
          reason = typeof (parsed.alasan ?? parsed.reason) === "string" ? String(parsed.alasan ?? parsed.reason).trim() : "";
        } catch { /* a number may still be in the text */ }
      }
      if (!Number.isInteger(choice)) choice = Number(text.match(/pilihan\D{0,12}(\d)/i)?.[1] ?? NaN);
      if (!Number.isInteger(choice) || choice < 1 || choice > variants.length) return fallback;
      // A long reason ends at a word, with an ellipsis, never mid-word.
      const words = reason.replace(/\s+/g, " ").trim();
      const short = words.length <= 220 ? words : `${words.slice(0, 220).replace(/\s+\S*$/, "").replace(/[,;:]$/, "")}…`;
      return { index: choice - 1, reason: short, usedAI: true };
    } catch {
      return fallback;
    } finally {
      clearTimeout(timeout);
    }
  }

  async generateWithAI(
    input: CaptionGenerationInput, facts: VerifiedFacts = {}, fill: MetadataFillOptions = {},
  ): Promise<StructuredCaption | null> {
    return (await this.requestAI(input, facts, fill))?.caption ?? null;
  }

  /** Calls the OpenAI-compatible provider. Gemini models also get the Google Search tool, and the
   *  returned grounding is kept so search-backed facts are not discarded as inventions. */
  async requestAI(
    input: CaptionGenerationInput, facts: VerifiedFacts = {}, fill: MetadataFillOptions = {},
  ): Promise<{ caption: StructuredCaption; webGrounding?: WebGrounding } | null> {
    const ai = await this.requestAIText(input, facts, fill, { editorial: editorialCheckFor(input) });
    if (!ai) return null;
    const profile = input.profile ?? STARTER_CAPTION_PROFILE;
    const context = input.context || input.sourceText || DEFAULT_CONTEXT;
    return { caption: this.parseAICaption(ai.content, context, { disclaimer: profile.disclaimer ?? "", hashtag: input.brandHashtag }), webGrounding: ai.webGrounding };
  }

  /** The model's plan of what to look up, or null without a usable one (no answer, no JSON). */
  private async planResearch(input: CaptionGenerationInput, ai: { apiBase: string; apiKey: string; model: string; title: string | null }): Promise<ResearchPlan | null> {
    const post = input.sourcePost ? formatSourcePostForPrompt(input.sourcePost, input.contentOrigin) : input.sourceText ?? "";
    const material = sliceText([post, input.context && input.context !== post && input.context !== input.sourceText ? `Catatan redaksi: ${input.context}` : ""].filter(Boolean).join("\n\n") || input.context || "", 2500);
    if (!material.trim()) return null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const { response } = await postChatCompletion({
        provider: input.aiConfig?.provider, apiBase: ai.apiBase, apiKey: ai.apiKey, model: ai.model, fallbackModel: input.aiConfig?.fallbackModel, signal: controller.signal,
        // Thinking models spend part of the budget on reasoning before the short answer.
        body: { messages: buildResearchPlanMessages(material, { title: ai.title, topic: input.brandTopic }), temperature: 0, max_tokens: 1024 },
      });
      if (!response.ok) return null;
      const data = (await response.json()) as any;
      return parseResearchPlan(data?.choices?.[0]?.message?.content);
    } catch (error) {
      console.warn("[CaptionEngine] Research plan failed:", error instanceof Error ? error.message : error);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * The web results a caption is written from. Planned: two or three queries about what the post is
   * about, asked together, and the post's own words too when it names nothing; without a plan the
   * one query, as before. The results stay for the next run on the same material.
   */
  private async lookUp(input: CaptionGenerationInput, query: string, ai: { apiBase: string; apiKey: string; model: string; title: string | null; planned: boolean }): Promise<WebGrounding | undefined> {
    const search = (asked: string) => searchWebForCaption(ai.apiBase, ai.apiKey, asked, undefined, input.aiConfig?.searchApiKey);
    if (!ai.planned || webSearchRoute({ apiBaseUrl: ai.apiBase, model: ai.model, hasSearchApiKey: Boolean(input.aiConfig?.searchApiKey?.trim()) }) === "none") return search(query);
    const key = researchKey({ context: input.context, sourceText: input.sourceText, post: input.sourcePost?.text, title: ai.title });
    const known = this.researched.get(key);
    if (known) return known;
    const plan = await this.planResearch(input, ai);
    if (!plan) return search(query);
    const found = (await Promise.all([...plan.queries, ...(plan.subject ? [] : [query])].map(search))).filter((web): web is WebGrounding => Boolean(web));
    if (!found.length) return undefined;
    const web = interleaveResults(found, RESEARCH_SOURCES);
    this.researched.set(key, web);
    return web;
  }

  /** The provider's raw answer. `variants` > 1 asks for that many options in one answer (more
   *  tokens and time); `style` adds the tone/length line. Without both, the prompt is unchanged.
   *  `editorial` adds the editorial bans; `retry` (a rewrite after a ban was broken) names what the
   *  last answer broke and keeps the options' angles; `searched` reuses an earlier web search. */
  private async requestAIText(
    input: CaptionGenerationInput, facts: VerifiedFacts = {}, fill: MetadataFillOptions = {},
    extra: {
      variants?: number; style?: CaptionStyle; onBeforeCompletion?: () => Promise<void> | void; outcome?: AiOutcome;
      editorial?: EditorialCheck; retry?: { note: string; angles: string[] }; searched?: WebGrounding | null;
    } = {},
  ): Promise<{ content: string; webGrounding?: WebGrounding; searched: WebGrounding | null } | null> {
    const cfg = input.aiConfig || {};
    const apiKey = cfg.apiKey || process.env.AI_API_KEY || "";
    const apiBase = cfg.apiBase || process.env.AI_API_BASE || "https://ai.sumopod.com/v1";
    const model = cfg.model || process.env.AI_MODEL || "MiniMax-M2.7-highspeed";
    const temperature = typeof cfg.temperature === "number" ? cfg.temperature : 0.7;
    const searchEnabled = cfg.webSearch !== false;
    // Native Google Search grounding (Gemini only); unchanged from before.
    const webSearch = searchEnabled && supportsWebSearch(model);
    const variants = Math.max(1, extra.variants ?? 1);
    // Thinking models (Gemini) spend part of max_tokens on reasoning; keep room for the caption.
    const configuredMax = typeof cfg.maxTokens === "number" ? cfg.maxTokens : 4096;
    const singleMax = webSearch ? Math.max(configuredMax, 4096) : configuredMax;
    // Several captions in one answer need room for each.
    const maxTokens = variants > 1 ? Math.max(singleMax, 2048 * variants) : singleMax;
    // The content's workspace caption profile; provider settings come from the global AI config.
    const profile = input.profile ?? STARTER_CAPTION_PROFILE;
    const systemPrompt = assembleCaptionSystemPrompt(profile);

    if (!aiReady(apiKey, apiBase)) { if (extra.outcome) extra.outcome.failure = "unconfigured"; return null; }

    const context = input.context || input.sourceText || DEFAULT_CONTEXT;
    const notes = [...new Set([input.additionalInstruction, input.customNotes].map((n) => n?.trim()).filter(Boolean))];
    // Jenis karya: how this kind's caption is written, and whether it carries the data block.
    const kind = fill.kind ?? facts.entityType ?? null;
    const kindPreset = workKindPreset(kind, input.kindPresets);
    const dataBlock = kindHasDataBlock(kind);

    // Every model: search first through the proxy, so facts come with sources.
    const searchQuery = [usableFact(facts.title) ?? sanitizeInputTitle(input.titleHint) ?? sliceText(context, 160), kind ? DEFAULT_WORK_KINDS[kind]?.searchHint ?? "" : ""].filter(Boolean).join(" ");
    // A retry reuses the first call's search (null: none ran or none found).
    const searched = extra.searched !== undefined ? extra.searched ?? undefined
      : searchEnabled ? await this.lookUp(input, searchQuery, { apiBase, apiKey, model, title: usableFact(facts.title) ?? sanitizeInputTitle(input.titleHint) ?? null, planned: variants > 1 && !webSearch }) : undefined;
    const hasWeb = webSearch || !!searched;
    const styleLine = formatStyleForPrompt(extra.style);
    const editorial = extra.editorial ?? editorialCheckFor(input);
    // Approved examples that break an editorial ban would teach it back: they are not sent.
    const typeId = (input.typePreset?.id as ContentTypeId | undefined) ?? null;
    const styleRules = withLearnedExamples(input, editorial, typeId, kind);
    const angleLine = extra.retry && variants === 1 && extra.retry.angles[0] ? `Sudut caption: ${anglePrompt(extra.retry.angles[0])}.` : "";

    const userPrompt = [
      `Konteks editorial (arah utama caption, pertahankan maknanya): ${contextForPrompt(context, editorial)}`,
      // The imported post: account, the video's source account, the uploader's answers, the origin.
      input.sourcePost ? formatSourcePostForPrompt(input.sourcePost, input.contentOrigin) : input.sourceText && input.sourceText !== context ? `Teks sumber: ${input.sourceText}` : "",
      input.sourcePost ? "" : originInstruction(input.contentOrigin),
      // Tipe konten: the headline pattern and caption rules of Berita / Reupload adegan / Fan–AI.
      contentTypeInstruction(input.typePreset as ContentTypePreset | null | undefined),
      // The desk's own finished titles: over the type's pattern, which is only where a desk starts.
      formatLearnedTitlesForPrompt(input.learned as LearnedStyle | null | undefined, typeId, kind,
        (title) => !findEditorialViolations({ headline: title, hook: "", body: "", engagement: "", metadata: {}, copyright: [] }, editorial).length),
      // Jenis karya: music, game, series, a person, an event or a topic are written their own way, without the data block.
      workKindInstruction(kindPreset),
      formatFactsForPrompt(facts, { withEditorialBlock: dataBlock && !hasWeb && !!fill.fallback, webSearch: hasWeb, searchResults: !webSearch && !!searched, dataBlock }),
      searched ? formatSearchResultsForPrompt(searched) : "",
      // Facts before mood, and the post's own dates and counts; a caption that follows a written reference adds nothing to it.
      variants > 1 && input.additionalInstruction !== EDITORIAL_PRIMARY_INSTRUCTION ? factsFirstInstruction(postText(input)) : "",
      // As long as this desk's captions, unless the person asked for a longer one.
      variants > 1 && input.additionalInstruction !== EDITORIAL_PRIMARY_INSTRUCTION && (!extra.style?.length || extra.style.length === "singkat") ? captionLengthInstruction(input.learned as LearnedStyle | null | undefined) : "",
      dataBlock && !hasWeb && fill.fallback ? formatFallbackForPrompt(fill.research, fill.fallback) : "",
      // Instructions, never caption text: withoutNoteEcho takes out any sentence that repeats them.
      notes.length ? `Instruksi gaya dari redaksi (ikuti saja; JANGAN disalin, dikutip, atau disebut di caption, dan bukan sumber fakta): ${notes.join(" ")}` : "",
      styleLine,
      // Banned phrases, emoji only for a jenaka tone, approved examples of this type as the voice.
      formatStyleRulesForPrompt(styleRules, typeId, { emojiAllowed: (extra.style?.tones ?? []).includes("jenaka"), kind }),
      // No @akun, "unggahan", replies or post date (per Tipe konten; above the context and the post).
      formatEditorialRulesForPrompt(editorial),
      variants > 1 ? buildVariantsInstruction(variants, extra.retry?.angles) : angleLine,
      extra.retry?.note ?? "",
    ].filter(Boolean).join("\n\n");

    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await extra.onBeforeCompletion?.();
      const controller = new AbortController();
      // Options are written in the worker (no request waits on them), so they may take longer.
      timeout = setTimeout(() => controller.abort(), (webSearch ? 90000 : 45000) + (variants > 1 ? 45000 : 0));

      // The main model, then the fallback model once when the main one is busy (429/503/529).
      const { response: res, model: usedModel, busy } = await postChatCompletion({
        provider: cfg.provider, apiBase, apiKey, model, fallbackModel: cfg.fallbackModel, signal: controller.signal,
        body: {
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature,
          max_tokens: maxTokens,
          ...(webSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });
      if (extra.outcome) extra.outcome.model = usedModel;

      if (!res.ok) {
        console.warn(`[CaptionEngine] AI provider response ${res.status}: ${res.statusText}`);
        if (extra.outcome) { extra.outcome.failure = busy ? "busy" : "error"; extra.outcome.status = res.status; }
        return null;
      }

      const data = (await res.json()) as any;
      const content = data?.choices?.[0]?.message?.content;
      if (!content || typeof content !== "string") { if (extra.outcome) extra.outcome.failure = "empty"; return null; }

      return { content, webGrounding: mergeWebGrounding(webSearch ? parseWebGrounding(data) : undefined, searched), searched: searched ?? null };
    } catch (err) {
      console.warn(`[CaptionEngine] AI generation failed, falling back:`, err);
      if (extra.outcome) extra.outcome.failure = err instanceof Error && err.name === "AbortError" ? "timeout" : "error";
      return null;
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  private parseAICaption(raw: string, fallbackContext: string, options: { disclaimer: string; hashtag?: string; kindTags?: string[]; dataBlock?: boolean }): StructuredCaption {
    const cleaned = normalizeCaptionText(raw.replace(/<think>[\s\S]*?<\/think>/gi, ""));

    // 1. Headline: the "## " line, else a short single-line first paragraph.
    const blocks = cleaned.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const hlMatch = cleaned.match(/^##\s*([^\n]+)/m);
    let headlineBlock: string | undefined;
    let headline = hlMatch?.[1].trim() ?? "";
    if (!headline && blocks[0] && !blocks[0].includes("\n") && blocks[0].length <= 160 && !/[.!?]$/.test(blocks[0])) {
      headline = blocks[0].replace(/^#+\s*/, "").trim();
      headlineBlock = blocks[0];
    }
    if (!headline) headline = "KABAR TERKINI";
    // Its bold parts, from the line as the model wrote it (the text above has no stars any more).
    const headlineMarked = markedHeadline(raw.replace(/<think>[\s\S]*?<\/think>/gi, "").match(/^##\s*([^\n]+)/m)?.[1]);

    // 2. Hashtags: 5 to 8, lowercase; Japanese and Korean letters count (#ミレイ for an artist's name).
    const rawTags = cleaned.replace(/^##[^\n]*$/gm, "").match(HASHTAG_IN_TEXT) || [];
    let hashtags = [...new Set(rawTags.map((t) => t.trim().toLowerCase()))].filter(isHashtag);
    // Filler when the model wrote fewer than 5: the kind's tags (music: #jpop #musikjepang …), then
    // the workspace's own tag (e.g. #kabarin), then the house tags.
    const kindTags = options.kindTags?.length ? options.kindTags : ["#anime", "#popculture"];
    const defaults = [...kindTags.slice(0, 2), ...(options.hashtag ? [options.hashtag] : []), ...kindTags.slice(2), "#popculture", "#kulturpop", "#update", "#berita"];
    for (const d of defaults) {
      if (!hashtags.includes(d) && hashtags.length < HASHTAG_MIN) hashtags.push(d);
    }
    hashtags = hashtags.slice(0, HASHTAG_MAX);

    // 3. Metadata fields: anchored to line start so a "Studio:" mentioned mid-body never matches.
    const titleMatch = cleaned.match(/^Anime\/Film:\s*([^\n]+)/im);
    const studioMatch = cleaned.match(/^Studio:\s*([^\n]+)/im);
    const genreMatch = cleaned.match(/^Genre\/Status:\s*([^\n]+)/im);
    const releaseMatch = cleaned.match(/^Release:\s*([^\n]+)/im);

    // 4. Copyright: anchored to line start, no fabricated default when absent.
    const copyrightLines = cleaned.match(/^©[^\n]+/gm) ?? [];

    // 5. Prose paragraphs: hook, then analysis/synopsis (all kept), then the closing question.
    const isMetaLine = (line: string) => /^(Anime\/Film|Studio|Genre\/Status|Release):/i.test(line);
    const paragraphs = blocks.filter((p) =>
      p !== headlineBlock &&
      !p.startsWith("#") &&
      !isMetaLine(p) &&
      !p.startsWith("©") &&
      !(options.disclaimer && p.includes(options.disclaimer)));
    const metaIndex = blocks.findIndex(isMetaLine);
    const beforeMeta = metaIndex >= 0 ? paragraphs.filter((p) => blocks.indexOf(p) < metaIndex) : paragraphs.slice(0, -1);
    const afterMeta = metaIndex >= 0 ? paragraphs.filter((p) => blocks.indexOf(p) > metaIndex) : paragraphs.slice(-1);

    const hook = beforeMeta[0] || paragraphs[0] || `Sorotan seputar karya ini kembali menjadi perbincangan hangat di linimasa.`;
    const body = beforeMeta.slice(1).join("\n\n") || fallbackContext;
    const engagement = afterMeta[afterMeta.length - 1]
      || "Bagaimana pandanganmu tentang perkembangan ini? Tulis pendapatmu di kolom komentar.";

    // A kind without a data block (music, game, …) keeps none of the lines the model may still have written.
    const block = options.dataBlock !== false;
    const result: StructuredCaption = {
      headline: normalizeCaptionText(headline),
      ...(headlineMarked && designHeadline({ headline, headlineMarked }) === headlineMarked ? { headlineMarked } : {}),
      hook: normalizeCaptionText(hook),
      body: normalizeCaptionText(body),
      metadata: {
        title: block ? titleMatch?.[1].trim() ?? "" : "",
        studio: block ? studioMatch?.[1].trim() ?? "" : "",
        genreStatus: block ? genreMatch?.[1].trim() ?? "" : "",
        release: block ? releaseMatch?.[1].trim() ?? "" : "",
      },
      engagement: normalizeCaptionText(engagement),
      copyright: copyrightLines.map((c) => normalizeCaptionText(c.trim())),
      disclaimer: options.disclaimer,
      hashtags,
      renderedCaption: "",
    };

    result.renderedCaption = renderStructuredCaption(result);
    return result;
  }

  private generateHeadline(title: string, context: string, customNotes?: string): string {
    if (customNotes && customNotes.toLowerCase().includes("breaking")) {
      return `BREAKING: ${title} - Perkembangan Terbaru dan Sorotan Penting`;
    }
    if (title.toLowerCase().includes("perfect blue")) {
      return `${title} dan Ketakutan Menjadi Versi Diri yang Diinginkan Orang Lain`;
    }
    return `${title}: Ketika Batas Antara Realitas dan Ekspektasi Perlahan Memudar`;
  }

  private generateHook(title: string, context: string, customNotes?: string): string {
    if (customNotes && customNotes.toLowerCase().includes("berita")) {
      return `Kabar terbaru seputar ${title} kembali mencuri perhatian publik. Mari kita telusuri bagaimana perkembangan ini membawa angin segar bagi penikmat kultur modern.`;
    }
    return `Ada rasa dingin yang aneh setiap kali kita mengingat kembali bagaimana ${title} membedah ketegangan batin manusia. Bukan sekadar visual memukau, melainkan rasa cemas yang terasa begitu dekat dengan keseharian kita hari ini.`;
  }

  private generateBody(title: string, context: string, customNotes?: string): string {
    // Style notes are instructions, never caption text (they were pasted in as "Catatan kurasi").
    return `Narasi yang dibangun membawa kita menyelami kerapuhan identitas di bawah sorotan publik. Melalui perpindahan realitas yang kabur dan pilihan atmosfer yang melankolis, film ini menantang penonton untuk mempertanyakan seberapa banyak bagian dari diri kita yang sengaja kita korbankan demi pengakuan.`;
  }

  private generateEngagement(title: string, customNotes?: string): string {
    if (customNotes && customNotes.toLowerCase().includes("opini")) {
      return `Bagaimana sudut pandangmu mengenai hal ini? Tuliskan pendapatmu di kolom komentar.`;
    }
    return `Kalau kamu pertama kali menonton ${title}, adegan atau momen mana yang paling membekas di ingatanmu?`;
  }

  private generateHashtags(title: string, customNotes?: string, workspaceTag?: string, kindTags: string[] = ["#animeclassic", "#filmanime"]): string[] {
    const cleanTitle = title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "")
      .slice(0, 15);

    const tags: string[] = [];
    for (const tag of [`#${cleanTitle || "kulturpop"}`, ...kindTags, "#popculture", workspaceTag || "#update", "#kulturpop", "#berita"]) {
      if (tag && !tags.includes(tag) && tags.length < HASHTAG_MIN) tags.push(tag);
    }
    return tags;
  }

  /** Deterministic synthesis path (used when AI generation is disabled or fails).
   *  Subject is taken only from verified facts, never guessed from free-form context. */
  private generateDeterministic(input: CaptionGenerationInput, facts: VerifiedFacts): StructuredCaption {
    const context = input.context || input.sourceText || DEFAULT_CONTEXT;
    const subjectTitle = usableFact(facts.title) ?? "karya ini";
    const customNotes = input.customNotes || input.additionalInstruction || "";
    const work = workOf(facts.entityType ?? null, input, context);
    const kind = workKindPreset(work.kind, input.kindPresets);
    const dataBlock = kindHasDataBlock(work.kind);

    const headline = this.generateHeadline(subjectTitle, context, customNotes);
    const hook = this.generateHook(subjectTitle, context, customNotes);
    const body = this.generateBody(subjectTitle, context, customNotes);
    const engagement = this.generateEngagement(subjectTitle, customNotes);
    const hashtags = this.generateHashtags(subjectTitle, customNotes, input.brandHashtag, kind?.hashtags);
    const profile = input.profile ?? STARTER_CAPTION_PROFILE;

    const result: StructuredCaption = {
      headline: normalizeCaptionText(headline),
      hook: normalizeCaptionText(hook),
      body: normalizeCaptionText(body),
      metadata: {
        title: dataBlock ? usableFact(facts.title) ?? "" : "",
        studio: dataBlock ? usableFact(facts.studio) ?? "" : "",
        genreStatus: dataBlock ? usableFact(facts.genreStatus) ?? "" : "",
        release: dataBlock ? usableFact(facts.release) ?? "" : "",
      },
      engagement: normalizeCaptionText(engagement),
      copyright: (facts.copyright ?? []).map((c) => c.value).map(normalizeCaptionText),
      disclaimer: profile.disclaimer ?? "",
      hashtags: hashtags.map((h) => h.toLowerCase()),
      renderedCaption: "",
    };

    result.renderedCaption = renderStructuredCaption(result);

    const val = validateStructuredCaption(result, { disclaimer: profile.disclaimer, kind: work.kind });
    if (!val.isValid) {
      console.warn("Caption generated with validation notices:", val.errors);
    }

    return result;
  }
}

export const captionEngine = new CaptionEngine();
