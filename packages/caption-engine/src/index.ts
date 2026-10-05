import type {
  MokulturCaptionResult,
  CaptionGenerationInput,
  CaptionAiConfig,
  ValidationResult,
} from "@mokusocial/shared";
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
  type WebSearchProvider,
  type ResearchResult,
} from "./research";

import { buildCaptionTags, formatCaptionCategory, type CaptionTag } from "./tags";

export type { CaptionAiConfig };
export * from "./facts";
export * from "./research";
export * from "./tags";

export const EXACT_MOKULTUR_DISCLAIMER =
  "This content is for informational and entertainment purposes only.";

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

/** Lookup by explicit query. Exact-title entries require normalized equality. */
export function findKnowledgeBaseEntry(query: string): KnowledgeBaseEntry | undefined {
  const nq = normalizeTitle(query ?? "");
  if (!nq) return undefined;
  return KNOWLEDGE_BASE.find((e) =>
    (e.exactTitles ?? []).some((t) => normalizeTitle(t) === nq) || (e.aliases?.test(query) ?? false));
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

  async resolveFacts(query: string, opts: { timeoutMs?: number } = {}): Promise<VerifiedFacts | null> {
    const q = query?.trim() ?? "";
    if (!q) return null;
    const hit = findKnowledgeBaseEntry(q);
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

/**
 * Detects if a prompt or trigger includes "MOKULTUR CAPTION" case-insensitively (Section 32)
 */
export function isMokulturCaptionTrigger(text?: string | null): boolean {
  if (!text) return false;
  return /mokultur\s+caption/i.test(text);
}

/**
 * Normalizes caption text, stripping prohibited characters like em dashes (Section 33.11)
 */
export function normalizeCaptionText(text: string): string {
  return text
    .replaceAll("—", ",")
    .replaceAll("–", "-")
    .replaceAll("*", "")
    .trim();
}

/**
 * Renders structured MokulturCaptionResult into exact Mokultur spacing (Section 36)
 */
export function renderMokulturCaption(value: MokulturCaptionResult): string {
  const metadataBlock = [
    `Anime/Film: ${value.metadata.title || "TBA"}`,
    `Studio: ${value.metadata.studio || "TBA"}`,
    `Genre/Status: ${value.metadata.genreStatus || "TBA"}`,
    `Release: ${value.metadata.release || "TBA"}`,
  ].join("\n");

  const copyrightBlock =
    value.copyright && value.copyright.length > 0
      ? value.copyright.join("\n")
      : "";

  const sections = [
    `## ${value.headline}`,
    value.hook,
    value.body,
    metadataBlock,
    value.engagement,
    ...(copyrightBlock ? [copyrightBlock] : []),
    value.disclaimer,
    value.hashtags.join(" "),
  ];

  return normalizeCaptionText(sections.filter(Boolean).join("\n\n"));
}

/**
 * Strict validator for Mokultur Caption (Section 37)
 */
export function validateMokulturCaption(caption: MokulturCaptionResult): ValidationResult {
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

  // 4. Metadata
  if (!caption.metadata.title) {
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

  // 5. Disclaimer exact match
  if (caption.disclaimer.trim() !== EXACT_MOKULTUR_DISCLAIMER) {
    errors.push(
      `Disclaimer must exactly match: "${EXACT_MOKULTUR_DISCLAIMER}"`
    );
  }

  // 6. Hashtags: Exactly 5, all lowercase
  if (!Array.isArray(caption.hashtags) || caption.hashtags.length !== 5) {
    errors.push(`Must have exactly 5 hashtags (found ${caption.hashtags?.length || 0})`);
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

export const DEFAULT_MOKULTUR_SYSTEM_PROMPT = `Trigger: MOKULTUR CAPTION

Generate an Indonesian social media caption using the following format.

1. Headline
Use Markdown ##.
Create a complete and attractive headline targeted toward readers who understand the subject context.

2. Hook
Write an opening paragraph that is engaging, relatable, and connected directly to the context.

3. Main Paragraph
Provide a very concise combination of analysis and synopsis.
Never use the phrase "Secara Analitis" or label the paragraph as analysis.

4. Metadata
Do not add a "Data Teknis" heading.
Use:
Anime/Film: [Title]
Studio: [Studio]
Genre/Status: [Category]
Release: [Date]

When metadata such as studio or release date is unknown, use verified metadata provided by the research layer. Do not fabricate information.

5. Engagement
Write one short interactive question for followers.
Do not write "Engagement:".

6. Copyright
Include complete copyright or source attribution when available.
Example:
© Matsuki Ikka / Shogakukan / Nippon Sangoku Production Committee
© Eiichiro Oda / Shueisha
© Tomorrow Studios / Netflix
Never fabricate copyright attribution.

7. Disclaimer
Before hashtags always add exactly:
This content is for informational and entertainment purposes only.

8. Hashtags
Generate exactly 5 relevant hashtags.
All hashtags must use lowercase letters.

Style:
Santai, Nostalgik, Modern, Melankolis, Detail, Tidak terlalu formal.
Never use the em dash character "—".`;

export interface ResearchSummary {
  provider: string;
  status: ResearchResult["status"];
  queries: string[];
  reason?: string;
  evidence?: { field: string; value: string; sourceUrl: string; resultTitle: string }[];
  conflicts?: string[];
}

export interface CaptionGenerationReport {
  caption: MokulturCaptionResult;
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
  /** Deterministic main tags from entityType (never from AI output). */
  tags: CaptionTag[];
  /** `tags` joined in template category format, e.g. "Know Your Culture, Anime". */
  category: string;
}

export interface MetadataFillOptions {
  /** Low-confidence research candidates (e.g. Google). Used only when no verified/grounded value. */
  research?: VerifiedFacts;
  /** Explicit editorial fallback. When omitted, empty fields render as "TBA" (legacy behaviour). */
  fallback?: EditorialFallback;
}

/** Deterministically overwrites metadata/copyright in a generated caption.
 *  Priority per field: verified fact > value grounded in source text > research candidate
 *  (unverified) > explicit editorial fallback > "TBA". Verified facts can never be changed by
 *  the model. renderMokulturCaption/the output format is never altered, only the values. */
export function enforceVerifiedMetadata(
  caption: MokulturCaptionResult, facts: VerifiedFacts, groundingText: string,
  fill: MetadataFillOptions = {},
): { caption: MokulturCaptionResult; warnings: FactWarning[]; provenance: MetadataProvenance } {
  const warnings: FactWarning[] = [];
  const nonWork = facts.entityType && !WORK_ENTITY_TYPES.includes(facts.entityType) && facts.entityType !== "general";
  const provenance = {} as MetadataProvenance;
  const pick = (field: MetadataField, modelValue?: string): string => {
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
    provenance[field] = { status: "editorial_fallback", value: "TBA", source: "renderer_default" };
    return "TBA";
  };
  const m = caption.metadata;
  const metadata = {
    title: pick("title", m.title), studio: pick("studio", m.studio),
    genreStatus: pick("genreStatus", m.genreStatus), release: pick("release", m.release),
  };
  const factCopyright = (facts.copyright ?? []).map((c) => usableFact(c)).filter(Boolean) as string[];
  let copyright = factCopyright;
  if (copyright.length) {
    provenance.copyright = { status: "verified", value: copyright.join(" | "), source: facts.copyright?.[0]?.source };
  } else {
    const hay = normalizeTitle(groundingText);
    const fbCopyright = fill.fallback?.copyright ?? [];
    copyright = caption.copyright.filter((c) => !isPlaceholder(c) && hay.includes(normalizeTitle(c)));
    for (const c of caption.copyright) {
      if (copyright.includes(c) || fbCopyright.includes(c)) continue;
      warnings.push({ field: "copyright", code: "copyright_unverified", modelValue: c });
    }
    if (copyright.length) {
      provenance.copyright = { status: "grounded_source", value: copyright.join(" | "), source: "source_text" };
    } else if (fbCopyright.length) {
      copyright = [...fbCopyright];
      provenance.copyright = { status: "editorial_fallback", value: copyright.join(" | "), source: "editorial_policy" };
      warnings.push({ field: "copyright", code: "copyright_editorial_fallback" });
    } else {
      provenance.copyright = { status: "editorial_fallback", value: "", source: "omitted" };
    }
  }
  const next = { ...caption, metadata, copyright: copyright.map(normalizeCaptionText) };
  next.renderedCaption = renderMokulturCaption(next);
  return { caption: next, warnings, provenance };
}

/** Prompt block listing research candidates and editorial fallback, clearly labelled as non-facts. */
export function formatFallbackForPrompt(research: VerifiedFacts | undefined, fb: EditorialFallback): string {
  const r = (k: "studio" | "genreStatus" | "release") => research?.[k]
    ? `${research[k]!.value} (riset web, belum terverifikasi, sumber: ${research[k]!.sourceUrl ?? "-"})` : undefined;
  return [
    "RESEARCH/EDITORIAL FALLBACK (BUKAN fakta terverifikasi; hanya untuk field VERIFIED FACTS yang TBA):",
    `Anime/Film: ${fb.title}`,
    `Studio: ${r("studio") ?? fb.studio}`,
    `Genre/Status: ${r("genreStatus") ?? fb.genreStatus}`,
    `Release: ${r("release") ?? fb.release}`,
    `Copyright: ${fb.copyright.length ? fb.copyright.join(" | ") : "(kosongkan, jangan tulis baris ©)"}`,
    "- Tulis nilai di metadata tanpa keterangan dalam kurung.",
    "- Jangan menyebut nilai fallback/riset ini sebagai fakta di hook atau body.",
  ].join("\n");
}

/** Warnings for placeholder-looking values that slipped past generation (not blocking). */
export function validateCaptionFacts(c: MokulturCaptionResult): FactWarning[] {
  return validateCaptionFactsRaw(
    { title: c.metadata.title, studio: c.metadata.studio, genreStatus: c.metadata.genreStatus, release: c.metadata.release },
    c.copyright,
  );
}

/**
 * Main Caption Engine implementation with provider-neutral AI integration
 */
export class CaptionEngine {
  /** Returns only the alias that is explicitly recognized in the KB; never a loose guess from free text. */
  private detectKnownTitle(text: string): string | null {
    const hit = detectKnowledgeBaseAlias(text);
    if (!hit) return null;
    return usableFact(hit.facts.title) ?? null;
  }

  async generate(input: CaptionGenerationInput): Promise<MokulturCaptionResult> {
    return (await this.generateDetailed(input)).caption;
  }

  async generateDetailed(input: CaptionGenerationInput): Promise<CaptionGenerationReport> {
    const context = input.context || input.sourceText || "";
    const grounding = [context, input.sourceText ?? ""].join("\n");
    const kbHit = await metadataResolver.resolveFacts(this.detectKnownTitle(grounding) ?? "");
    const hinted = input.titleHint ? await metadataResolver.resolveFacts(input.titleHint) : null;
    // Tier 2b: KB/Jikan lookup on the input title (content title / query). Jikan is title-scored,
    // so a news-style headline simply misses instead of matching a random show.
    const inputTitle = sanitizeInputTitle(input.fallbackTitle);
    const missingAny = (f: VerifiedFacts) => !usableFact(f.title) || !usableFact(f.studio) || !usableFact(f.genreStatus) || !usableFact(f.release);
    let facts = mergeFacts(input.verifiedFacts, hinted, kbHit);
    if (inputTitle && missingAny(facts) && normalizeTitle(inputTitle) !== normalizeTitle(input.titleHint ?? "")) {
      facts = mergeFacts(facts, await metadataResolver.resolveFacts(inputTitle));
    }

    // Tier 3: web research for still-empty fields (anime/film only, explicit titles only).
    const isWork = !facts.entityType || WORK_ENTITY_TYPES.includes(facts.entityType);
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

    const editorialFallback = buildEditorialFallback(facts.entityType, researchTitle);
    const fill: MetadataFillOptions = { research: researchFacts, fallback: editorialFallback };
    const extras = {
      research, researchFacts, editorialFallback,
      tags: buildCaptionTags(facts.entityType, facts), category: formatCaptionCategory(facts.entityType, facts),
    };

    if (input.useAI !== false && (process.env.NODE_ENV !== "test" || input.useAI === true)) {
      const raw = await this.generateWithAI(input, facts, fill);
      if (raw) {
        const { caption, warnings, provenance } = enforceVerifiedMetadata(raw, facts, grounding, fill);
        return { caption, facts, warnings, usedAI: true, provenance, ...extras };
      }
    }
    const fallback = this.generateDeterministic(input, facts);
    const { caption, warnings, provenance } = enforceVerifiedMetadata(fallback, facts, grounding, fill);
    return { caption, facts, warnings, usedAI: false, provenance, ...extras };
  }

  async generateWithAI(
    input: CaptionGenerationInput, facts: VerifiedFacts = {}, fill: MetadataFillOptions = {},
  ): Promise<MokulturCaptionResult | null> {
    const cfg = input.aiConfig || {};
    const apiKey = cfg.apiKey || process.env.AI_API_KEY || "";
    const apiBase = cfg.apiBase || process.env.AI_API_BASE || "https://ai.sumopod.com/v1";
    const model = cfg.model || process.env.AI_MODEL || "MiniMax-M2.7-highspeed";
    const temperature = typeof cfg.temperature === "number" ? cfg.temperature : 0.7;
    const maxTokens = typeof cfg.maxTokens === "number" ? cfg.maxTokens : 1000;
    const systemPrompt = cfg.systemPrompt || input.systemPrompt || DEFAULT_MOKULTUR_SYSTEM_PROMPT;

    if (!apiKey) return null;

    const context = input.context || input.sourceText || "Karya anime populer dan eksplorasi narasi kultur";
    const customNotes = input.customNotes || input.additionalInstruction || "";

    const userPrompt = [
      `Editorial Context & Angle (PRIMARY EDITORIAL BRIEF — preserve its meaning and use approximately 80% of the creative direction): ${context}`,
      input.sourceText && input.sourceText !== context ? `Source Text: ${input.sourceText}` : "",
      formatFactsForPrompt(facts, { withEditorialBlock: !!fill.fallback }),
      fill.fallback ? formatFallbackForPrompt(fill.research, fill.fallback) : "",
      customNotes ? `Catatan Khusus (gaya/angle saja, bukan sumber fakta): ${customNotes}` : "",
    ].filter(Boolean).join("\n\n");

    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), 45000);

      const completionUrl = `${apiBase.replace(/\/+$/, "")}/chat/completions`;
      const res = await fetch(completionUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content: systemPrompt,
            },
            {
              role: "user",
              content: userPrompt,
            },
          ],
          temperature,
          max_tokens: maxTokens,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        console.warn(`[CaptionEngine] AI provider response ${res.status}: ${res.statusText}`);
        return null;
      }

      const data = (await res.json()) as any;
      const content = data?.choices?.[0]?.message?.content;
      if (!content || typeof content !== "string") return null;

      return this.parseAICaption(content, context);
    } catch (err) {
      console.warn(`[CaptionEngine] AI generation failed, falling back:`, err);
      return null;
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  private parseAICaption(raw: string, fallbackContext: string): MokulturCaptionResult {
    const cleaned = normalizeCaptionText(raw);

    // 1. Headline: lines with ## or first line
    const hlMatch = cleaned.match(/##\s*([^\n]+)/);
    const headline = hlMatch
      ? hlMatch[1].trim()
      : (cleaned.split("\n")[0].replace(/^#+\s*/, "").trim() || "KABAR KULTUR TERKINI");

    // 2. Hashtags: exactly 5 lowercase
    const rawTags = cleaned.match(/#[a-zA-Z0-9_]+/g) || [];
    let hashtags = rawTags.map((t) => t.toLowerCase());
    const defaults = ["#anime", "#popculture", "#mokultur", "#kulturpop", "#update"];
    for (const d of defaults) {
      if (!hashtags.includes(d) && hashtags.length < 5) hashtags.push(d);
    }
    hashtags = hashtags.slice(0, 5);

    // 3. Metadata fields: anchored to line start so a "Studio:" mentioned mid-body never matches.
    const titleMatch = cleaned.match(/^Anime\/Film:\s*([^\n]+)/im);
    const studioMatch = cleaned.match(/^Studio:\s*([^\n]+)/im);
    const genreMatch = cleaned.match(/^Genre\/Status:\s*([^\n]+)/im);
    const releaseMatch = cleaned.match(/^Release:\s*([^\n]+)/im);

    // 4. Copyright: anchored to line start, no fabricated default when absent.
    const copyrightLines = cleaned.match(/^©[^\n]+/gm) ?? [];

    // 5. Paragraphs filtering
    const paragraphs = cleaned
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(
        (p) =>
          p.length > 0 &&
          !p.startsWith("##") &&
          !p.startsWith("#") &&
          !p.startsWith("Anime/Film:") &&
          !p.startsWith("Studio:") &&
          !p.startsWith("Genre/Status:") &&
          !p.startsWith("Release:") &&
          !p.startsWith("©") &&
          !p.includes(EXACT_MOKULTUR_DISCLAIMER)
      );

    const hook = paragraphs[0] || `Sorotan seputar karya ini kembali menjadi perbincangan hangat di linimasa.`;
    const body = paragraphs[1] || paragraphs[0] || fallbackContext;
    const engagement =
      paragraphs.length > 2
        ? paragraphs[paragraphs.length - 1]
        : "Bagaimana pandanganmu tentang perkembangan ini? Tulis pendapatmu di kolom komentar.";

    const result: MokulturCaptionResult = {
      headline: normalizeCaptionText(headline),
      hook: normalizeCaptionText(hook),
      body: normalizeCaptionText(body),
      metadata: {
        title: titleMatch?.[1].trim() ?? "",
        studio: studioMatch?.[1].trim() ?? "",
        genreStatus: genreMatch?.[1].trim() ?? "",
        release: releaseMatch?.[1].trim() ?? "",
      },
      engagement: normalizeCaptionText(engagement),
      copyright: copyrightLines.map((c) => normalizeCaptionText(c.trim())),
      disclaimer: EXACT_MOKULTUR_DISCLAIMER,
      hashtags,
      renderedCaption: "",
    };

    result.renderedCaption = renderMokulturCaption(result);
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
    if (customNotes && customNotes.trim().length > 15) {
      // Ingest key aspects from custom notes directly into body narrative
      const sanitizedNote = customNotes.replace(/—/g, ",").trim();
      return `Catatan kurasi: ${sanitizedNote}\n\nNarasi yang dibangun membawa kita menyelami kerapuhan identitas di bawah sorotan publik. Melalui perpindahan realitas yang kabur dan pilihan atmosfer yang melankolis, peristiwa ini menantang penonton untuk melihat lebih dalam dari apa yang tampak di permukaan.`;
    }
    return `Narasi yang dibangun membawa kita menyelami kerapuhan identitas di bawah sorotan publik. Melalui perpindahan realitas yang kabur dan pilihan atmosfer yang melankolis, film ini menantang penonton untuk mempertanyakan seberapa banyak bagian dari diri kita yang sengaja kita korbankan demi pengakuan.`;
  }

  private generateEngagement(title: string, customNotes?: string): string {
    if (customNotes && customNotes.toLowerCase().includes("opini")) {
      return `Bagaimana sudut pandangmu mengenai hal ini? Tuliskan pendapatmu di kolom komentar.`;
    }
    return `Kalau kamu pertama kali menonton ${title}, adegan atau momen mana yang paling membekas di ingatanmu?`;
  }

  private generateHashtags(title: string, customNotes?: string): string[] {
    const cleanTitle = title
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 15);

    const tags = [
      `#${cleanTitle || "anime"}`,
      "#animeclassic",
      "#filmanime",
      "#popculture",
      "#mokultur",
    ];

    // Ensure exactly 5, lowercase
    return tags.slice(0, 5);
  }

  /** Deterministic synthesis path (used when AI generation is disabled or fails).
   *  Subject is taken only from verified facts, never guessed from free-form context. */
  private generateDeterministic(input: CaptionGenerationInput, facts: VerifiedFacts): MokulturCaptionResult {
    const context = input.context || input.sourceText || "Karya anime klasik dan eksplorasi identitas diri";
    const subjectTitle = usableFact(facts.title) ?? "karya ini";
    const customNotes = input.customNotes || input.additionalInstruction || "";

    const headline = this.generateHeadline(subjectTitle, context, customNotes);
    const hook = this.generateHook(subjectTitle, context, customNotes);
    const body = this.generateBody(subjectTitle, context, customNotes);
    const engagement = this.generateEngagement(subjectTitle, customNotes);
    const hashtags = this.generateHashtags(subjectTitle, customNotes);

    const result: MokulturCaptionResult = {
      headline: normalizeCaptionText(headline),
      hook: normalizeCaptionText(hook),
      body: normalizeCaptionText(body),
      metadata: {
        title: usableFact(facts.title) ?? "",
        studio: usableFact(facts.studio) ?? "",
        genreStatus: usableFact(facts.genreStatus) ?? "",
        release: usableFact(facts.release) ?? "",
      },
      engagement: normalizeCaptionText(engagement),
      copyright: (facts.copyright ?? []).map((c) => c.value).map(normalizeCaptionText),
      disclaimer: EXACT_MOKULTUR_DISCLAIMER,
      hashtags: hashtags.map((h) => h.toLowerCase()),
      renderedCaption: "",
    };

    result.renderedCaption = renderMokulturCaption(result);

    const val = validateMokulturCaption(result);
    if (!val.isValid) {
      console.warn("Caption generated with validation notices:", val.errors);
    }

    return result;
  }
}

export const captionEngine = new CaptionEngine();
