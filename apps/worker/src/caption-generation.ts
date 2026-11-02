import { db, schema, getAiConfig } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import {
  captionEngine,
  factsFromMetadataRows,
  mergeFacts,
  parseManualFacts,
  validateCaptionFacts,
  workspaceHashtag,
  normalizeGenerationRequest,
  normalizeCaptionStyle,
  EDITORIAL_PRIMARY_INSTRUCTION,
  type CaptionStyle,
  type CaptionProfileInput,
  type CaptionVariantStage,
  type CaptionVariantsOptions,
  type CaptionVariantsReport,
  type StoredCaptionVariant,
  type VerifiedFacts,
} from "@mokusocial/caption-engine";
import { workspaceBrand, workspaceCaptionProfile } from "@mokusocial/content-engine";
import type { CaptionGenerationInput } from "@mokusocial/shared";

/**
 * "Buat 3 pilihan" in the worker (caption.generate with a generationId): web research and one AI
 * call can take longer than Cloudflare lets a request run (100 s), so the editor queues this job
 * and polls caption_generations. Each stage is written as it starts; a failure is written with an
 * Indonesian message (the person's inputs stay on the row) and rethrown so the job fails too.
 */

export interface CaptionGenerationContext {
  generation: { id: string; contentId: string; status: string; input: unknown };
  content: { id: string; title: string | null; context: string | null; sourceText: string | null; workspaceId: string };
  workspaceSlug: string;
  profile: CaptionProfileInput;
  profileRow: { id: string; version: number } | null;
  brandCategory?: string;
  storedFacts: VerifiedFacts;
}

export type CaptionGenerationPatch = Partial<{
  status: string;
  stage: string | null;
  variants: StoredCaptionVariant[];
  report: Record<string, unknown>;
  error: string | null;
}>;

export interface CaptionGenerationDeps {
  load(generationId: string): Promise<CaptionGenerationContext | null>;
  update(generationId: string, patch: CaptionGenerationPatch): Promise<void>;
  aiConfig(): Promise<{ provider?: string; apiBaseUrl?: string; apiKey?: string; model?: string; temperature?: number; maxTokens?: number; webSearch?: boolean; searchApiKey?: string; fallbackModel?: string }>;
  generate(input: CaptionGenerationInput, options: CaptionVariantsOptions): Promise<CaptionVariantsReport>;
}

/** Shown under "Caption belum berhasil dibuat" (same words as the web side's GENERATION_MESSAGES.failed). */
export const CAPTION_GENERATION_FAILED = "AI atau pencarian fakta sedang bermasalah. Isian Anda tetap tersimpan; coba lagi sebentar lagi.";
/** The AI answered nothing usable (refused, timed out, provider down): no fallback options are shown. */
export const CAPTION_AI_NO_ANSWER = "AI tidak menjawab kali ini. Isian Anda tetap tersimpan; coba Buat 3 pilihan lagi.";
/** The AI service refused for lack of capacity (429/503/529), the backup model too when one is set. */
export const CAPTION_AI_BUSY = "Layanan AI sedang penuh, jadi caption belum bisa dibuat. Isian Anda tetap tersimpan; coba lagi beberapa menit lagi.";

export async function runCaptionGeneration(generationId: string, deps: CaptionGenerationDeps): Promise<"done" | "skipped"> {
  const loaded = await deps.load(generationId);
  // Discarded or already finished (a retried job): nothing to do.
  if (!loaded || !["queued", "running"].includes(loaded.generation.status)) return "skipped";
  const { generation, content, profile } = loaded;
  try {
    await deps.update(generationId, { status: "running", stage: "facts", error: null });
    const request = normalizeGenerationRequest(generation.input);
    const ai = await deps.aiConfig();
    const verifiedFacts = mergeFacts(parseManualFacts(request.verifiedFacts), loaded.storedFacts);
    const report = await deps.generate({
      context: request.context || content.context || content.sourceText || content.title || "",
      trigger: request.trigger || profile.trigger || "",
      sourceText: content.sourceText || undefined,
      additionalInstruction: request.editorialPrimary ? EDITORIAL_PRIMARY_INSTRUCTION : undefined,
      customNotes: request.style.notes || undefined,
      verifiedFacts,
      titleHint: verifiedFacts.title?.value,
      fallbackTitle: content.title || undefined,
      useAI: true,
      profile,
      brandHashtag: workspaceHashtag(loaded.workspaceSlug),
      brandCategory: loaded.brandCategory,
      aiConfig: {
        provider: ai.provider, apiBase: ai.apiBaseUrl, apiKey: ai.apiKey, model: ai.model, fallbackModel: ai.fallbackModel,
        temperature: ai.temperature, maxTokens: ai.maxTokens, webSearch: ai.webSearch, searchApiKey: ai.searchApiKey,
      },
    }, {
      count: 3,
      style: request.style,
      onStage: (stage: CaptionVariantStage) => deps.update(generationId, { stage }),
    });
    // Three options are only worth showing when the AI wrote them; the editorial fallback is one
    // template caption with no headline, which looked like "AI tidak menjawab" with nothing said.
    if (!report.usedAI) {
      console.warn(`[CaptionGeneration] ${generationId}: the AI gave no answer (${report.aiFailure ?? "unknown"}); run marked failed.`);
      await deps.update(generationId, { status: "failed", stage: null, error: report.aiFailure === "busy" ? CAPTION_AI_BUSY : CAPTION_AI_NO_ANSWER });
      return "done";
    }
    const variants: StoredCaptionVariant[] = report.variants.map((variant) => ({
      angle: variant.angle,
      caption: variant.caption,
      warnings: [...variant.warnings, ...validateCaptionFacts(variant.caption)],
      provenance: variant.provenance,
      copyrightSuggestions: variant.copyrightSuggestions,
    }));
    await deps.update(generationId, {
      status: "ready",
      stage: null,
      variants,
      report: {
        usedAI: report.usedAI,
        factsUsed: report.facts,
        researchFacts: report.researchFacts,
        research: report.research,
        editorialFallback: report.editorialFallback,
        webSources: report.webGrounding?.sources,
        webQueries: report.webGrounding?.queries,
        tags: report.tags,
        category: report.category,
        provider: ai.provider,
        // The backup model when the main one was busy.
        model: report.model ?? ai.model,
        profileId: loaded.profileRow?.id ?? null,
        profileVersion: loaded.profileRow?.version ?? null,
        disclaimer: profile.disclaimer ?? "",
      },
    });
    return "done";
  } catch (error) {
    console.error(`[CaptionGeneration] ${generationId} failed:`, error instanceof Error ? error.message : error);
    await deps.update(generationId, { status: "failed", stage: null, error: CAPTION_GENERATION_FAILED }).catch(() => undefined);
    throw error;
  }
}

/**
 * A content's first caption (content processing), written the way "Buat 3 pilihan" writes options:
 * three angles in one AI call with the workspace's remembered style ("Ingat gaya ini"), then the
 * option that fits the content best (captionEngine.pickBestVariant: an AI judge, else the fewest
 * fact warnings). The caller stores the options as a chosen generation, so the caption panel offers
 * the other two under "Pilihan lain". Without an AI answer the report holds the template caption.
 */
export interface BestOfThreeDeps {
  generate(input: CaptionGenerationInput, options: CaptionVariantsOptions): Promise<CaptionVariantsReport>;
  pick(input: CaptionGenerationInput, variants: StoredCaptionVariant[]): Promise<{ index: number; reason: string; usedAI: boolean }>;
}

export async function bestOfThreeCaption(input: CaptionGenerationInput, style: CaptionStyle, deps: BestOfThreeDeps = {
  generate: (value, options) => captionEngine.generateVariants(value, options),
  pick: (value, variants) => captionEngine.pickBestVariant(value, variants),
}) {
  const report = await deps.generate({ ...input, customNotes: input.customNotes || style.notes || undefined }, { count: 3, style });
  const variants: StoredCaptionVariant[] = report.variants.map((variant) => ({
    angle: variant.angle,
    caption: variant.caption,
    warnings: [...variant.warnings, ...validateCaptionFacts(variant.caption)],
    provenance: variant.provenance,
    copyrightSuggestions: variant.copyrightSuggestions,
  }));
  const pick = report.usedAI && variants.length > 1 ? await deps.pick(input, variants) : { index: 0, reason: "", usedAI: false };
  const chosenIndex = Number.isInteger(pick.index) && pick.index >= 0 && pick.index < variants.length ? pick.index : 0;
  return { report, variants, chosenIndex, pick: { ...pick, index: chosenIndex } };
}

/** The workspace's remembered caption style (caption_style_defaults); an empty style without one. */
export async function workspaceCaptionStyle(workspaceId: string): Promise<CaptionStyle> {
  try {
    const [row] = await db.select({ style: schema.captionStyleDefaults.style }).from(schema.captionStyleDefaults)
      .where(eq(schema.captionStyleDefaults.workspaceId, workspaceId)).limit(1);
    return normalizeCaptionStyle(row?.style ?? null);
  } catch {
    return normalizeCaptionStyle(null);
  }
}

/** The real database, AI settings and caption engine. */
export function defaultCaptionGenerationDeps(): CaptionGenerationDeps {
  return {
    async load(generationId) {
      const [generation] = await db.select().from(schema.captionGenerations).where(eq(schema.captionGenerations.id, generationId)).limit(1);
      if (!generation) return null;
      const [row] = await db.select({ content: schema.contents, slug: schema.workspaces.slug }).from(schema.contents)
        .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.contents.workspaceId))
        .where(eq(schema.contents.id, generation.contentId)).limit(1);
      if (!row) return null;
      const { profile, profileRow } = await workspaceCaptionProfile(row.content.workspaceId);
      const brand = await workspaceBrand(row.content.workspaceId);
      const metadataRows = await db.select().from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, generation.contentId));
      return {
        generation: { id: generation.id, contentId: generation.contentId, status: generation.status, input: generation.input },
        content: { id: row.content.id, title: row.content.title, context: row.content.context, sourceText: row.content.sourceText, workspaceId: row.content.workspaceId },
        workspaceSlug: row.slug,
        profile,
        profileRow: profileRow ? { id: profileRow.id, version: profileRow.version } : null,
        brandCategory: brand.category,
        storedFacts: factsFromMetadataRows(metadataRows),
      };
    },
    async update(generationId, patch) {
      await db.update(schema.captionGenerations).set({ ...patch, updatedAt: new Date() } as any).where(eq(schema.captionGenerations.id, generationId));
    },
    aiConfig: () => getAiConfig(),
    generate: (input, options) => captionEngine.generateVariants(input, options),
  };
}
