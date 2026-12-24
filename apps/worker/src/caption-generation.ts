import { db, schema, getAiConfig } from "@ngomten/database";
import { and, eq, inArray } from "drizzle-orm";
import {
  captionEngine,
  factsFromMetadataRows,
  mergeFacts,
  parseManualFacts,
  validateCaptionFacts,
  workspaceHashtag,
  normalizeGenerationRequest,
  normalizeCaptionStyle,
  readReference,
  EDITORIAL_PRIMARY_INSTRUCTION,
  CAPTION_GENERATION_ATTEMPTS,
  CAPTION_RETRY_DELAYS_MS,
  contentTypeFromMetadata,
  styleWarnings,
  isEditoriallyClean,
  type CaptionStyleRules,
  type LearnedStyle,
  type ContentTypeId,
  type ContentTypePreset,
  type AiFailure,
  type CaptionStyle,
  type CaptionProfileInput,
  type CaptionVariantStage,
  type CaptionVariantsOptions,
  type CaptionVariantsReport,
  type StoredCaptionVariant,
  type UnverifiedClaim,
  withoutUnverifiedClaims,
  type VerifiedFacts,
  type WorkKindId,
  type WorkKindPreset,
} from "@ngomten/caption-engine";
import { chooseGenerationVariant, contentEngine, jsonValue, workspaceBrand, workspaceCaptionProfile, workspaceCaptionRules, workspaceLearnedStyle } from "@ngomten/content-engine";
import { JobType, type CaptionGenerationInput } from "@ngomten/shared";
import { contentOriginFromMetadata, sourcePostFromMetadata, type ContentOrigin, type SourcePost } from "@ngomten/shared/src/source-post";

/**
 * "Buat 3 pilihan" in the worker (caption.generate with a generationId): web research and one AI
 * call can take longer than Cloudflare lets a request run (100 s), so the editor queues this job
 * and polls caption_generations. Each stage is written as it starts; a failure is written with an
 * Indonesian message (the person's inputs stay on the row) and rethrown so the job fails too.
 *
 * No AI answer (busy, timeout, a 5xx, an unreadable answer) is retried by itself: the run goes back
 * to the queue (stage "retry") 20 s, then 60 s later, three tries in all; the last failure names
 * its cause. "Batal" in the editor discards the run: a try that ends after that writes nothing.
 * A content's first caption (createdBy usr_auto, after content processing got no AI answer) applies
 * its best option by itself, unless the person has a caption by then.
 */

export interface CaptionGenerationContext {
  generation: { id: string; contentId: string; status: string; input: unknown; report?: unknown; createdBy?: string | null };
  content: { id: string; title: string | null; context: string | null; sourceText: string | null; workspaceId: string };
  workspaceSlug: string;
  profile: CaptionProfileInput;
  profileRow: { id: string; version: number } | null;
  brandCategory?: string;
  brandTopic?: string;
  storedFacts: VerifiedFacts;
  /** The imported post (X) and the content's origin, for the prompt. */
  sourcePost?: SourcePost | null;
  contentOrigin?: ContentOrigin | null;
  /** Tipe konten and the workspace's style rules (banned phrases, approved examples). */
  contentType?: ContentTypeId | null;
  typePreset?: ContentTypePreset | null;
  /** Every Tipe konten preset of the workspace: "Tipe: …" written in the reference picks from them. */
  typePresets?: Record<ContentTypeId, ContentTypePreset> | null;
  /** Jenis karya presets with the workspace's edits (how music, game, … captions are written). */
  kindPresets?: Record<WorkKindId, WorkKindPreset> | null;
  styleRules?: CaptionStyleRules | null;
  /** The desk's finished titles and captions (caption-engine/learning.ts); null when learning is off. */
  learned?: LearnedStyle | null;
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
  /** A final write that happens only while the run is still open ("Batal" wins); false when it was not. */
  finish?(generationId: string, patch: CaptionGenerationPatch): Promise<boolean>;
  /** Queues the run's next try at `at` (a new caption.generate job). */
  retry?(generationId: string, at: Date): Promise<void>;
  /** Sentences per option that the sources do not back (captionEngine.findUnsupportedClaims); null without an answer. */
  checkClaims?(input: CaptionGenerationInput, report: CaptionVariantsReport): Promise<UnverifiedClaim[][] | null>;
  /** A first caption: picks the best option and makes it the content's caption (false when the person has one). */
  apply?(generationId: string, context: CaptionGenerationContext, variants: StoredCaptionVariant[]): Promise<boolean>;
  aiConfig(): Promise<{ provider?: string; apiBaseUrl?: string; apiKey?: string; model?: string; temperature?: number; maxTokens?: number; webSearch?: boolean; searchApiKey?: string; fallbackModel?: string }>;
  generate(input: CaptionGenerationInput, options: CaptionVariantsOptions): Promise<CaptionVariantsReport>;
}

/** Shown under "Caption belum berhasil dibuat" (same words as the web side's GENERATION_MESSAGES.failed). */
export const CAPTION_GENERATION_FAILED = "AI atau pencarian fakta sedang bermasalah. Isian Anda tetap tersimpan; coba lagi sebentar lagi.";
/** The AI answered nothing usable (refused, timed out, provider down): no fallback options are shown. */
export const CAPTION_AI_NO_ANSWER = "AI tidak menjawab kali ini. Isian Anda tetap tersimpan; coba Buat 3 pilihan lagi.";
/** The AI service refused for lack of capacity (429/503/529), the backup model too when one is set. */
export const CAPTION_AI_BUSY = "Layanan AI sedang penuh, jadi caption belum bisa dibuat. Isian Anda tetap tersimpan; coba lagi beberapa menit lagi.";
export const CAPTION_AI_TIMEOUT = "AI terlalu lama menjawab, jadi caption belum bisa dibuat. Isian Anda tetap tersimpan; coba lagi sebentar lagi.";
/** No API key and no server on this machine: nothing to retry until an App Admin sets one. */
export const CAPTION_AI_UNCONFIGURED = "AI belum diatur, jadi caption belum bisa dibuat. App Admin bisa mengisinya di Pengaturan → AI untuk caption. Isian Anda tetap tersimpan.";
export const CAPTION_AI_UNREADABLE = "Jawaban AI tidak bisa dibaca sebagai caption (formatnya tidak lengkap). Isian Anda tetap tersimpan; coba Buat 3 pilihan lagi.";

/** A refusal worth another try: busy, a timeout, a server error, an unreadable answer (never a 4xx like a bad key). */
export function retryableFailure(failure: AiFailure | undefined, status?: number): boolean {
  if (failure === "busy" || failure === "timeout" || failure === "empty") return true;
  if (failure === "error") return !status || status >= 500 || status === 408;
  return false;
}

/** The last failure in words: its cause, the provider's status when it refused, and how many tries were made. */
export function captionFailureMessage(failure: AiFailure | undefined, status: number | undefined, attempts: number): string {
  if (failure === "unconfigured") return CAPTION_AI_UNCONFIGURED;
  const base = failure === "busy" ? CAPTION_AI_BUSY
    : failure === "timeout" ? CAPTION_AI_TIMEOUT
    : failure === "empty" ? CAPTION_AI_UNREADABLE
    : failure === "error" && status ? `Layanan AI menolak permintaan (HTTP ${status}). Isian Anda tetap tersimpan; bila terus terjadi, periksa Pengaturan AI.`
    : CAPTION_AI_NO_ANSWER;
  return attempts > 1 ? `${base} Sudah dicoba ${attempts} kali.` : base;
}

export async function runCaptionGeneration(generationId: string, deps: CaptionGenerationDeps): Promise<"done" | "skipped"> {
  const loaded = await deps.load(generationId);
  // Discarded or already finished (a retried job): nothing to do.
  if (!loaded || !["queued", "running"].includes(loaded.generation.status)) return "skipped";
  const { generation, content, profile } = loaded;
  const previous = jsonValue<Record<string, any>>(generation.report, {});
  const attempt = Math.max(1, Math.round(Number(previous.attempts) || 1));
  const finish = (patch: CaptionGenerationPatch) => deps.finish ? deps.finish(generationId, patch) : deps.update(generationId, patch).then(() => true);
  try {
    // Guarded like the final writes: a run discarded ("Batal") since it was loaded stays discarded.
    if (!(await finish({ status: "running", stage: "facts", error: null }))) return "skipped";
    const request = normalizeGenerationRequest(generation.input);
    const ai = await deps.aiConfig();
    const verifiedFacts = mergeFacts(parseManualFacts(request.verifiedFacts), loaded.storedFacts);
    const context = request.context || content.context || content.sourceText || content.title || "";
    // "Tipe: reupload" written in the reference wins over the content's stored Tipe konten for this run.
    const writtenType = readReference(context).contentType;
    const generationInput: CaptionGenerationInput = {
      context,
      trigger: request.trigger || profile.trigger || "",
      sourceText: content.sourceText || undefined,
      additionalInstruction: request.editorialPrimary ? EDITORIAL_PRIMARY_INSTRUCTION : undefined,
      customNotes: request.style.notes || undefined,
      verifiedFacts,
      titleHint: verifiedFacts.title?.value,
      fallbackTitle: content.title || undefined,
      sourcePost: loaded.sourcePost ?? null,
      contentOrigin: loaded.contentOrigin ?? null,
      typePreset: (writtenType && loaded.typePresets?.[writtenType]) || loaded.typePreset || null,
      kindPresets: loaded.kindPresets ?? null,
      styleRules: loaded.styleRules ?? null,
      learned: loaded.learned ?? null,
      useAI: true,
      profile,
      brandHashtag: workspaceHashtag(loaded.workspaceSlug),
      brandCategory: loaded.brandCategory,
      brandTopic: loaded.brandTopic,
      aiConfig: {
        provider: ai.provider, apiBase: ai.apiBaseUrl, apiKey: ai.apiKey, model: ai.model, fallbackModel: ai.fallbackModel,
        temperature: ai.temperature, maxTokens: ai.maxTokens, webSearch: ai.webSearch, searchApiKey: ai.searchApiKey,
      },
    };
    const report = await deps.generate(generationInput, {
      count: 3,
      style: request.style,
      onStage: async (stage: CaptionVariantStage) => { await finish({ stage }); },
    });
    // Three options are only worth showing when the AI wrote them; the editorial fallback is one
    // template caption with no headline, which looked like "AI tidak menjawab" with nothing said.
    if (!report.usedAI) {
      console.warn(`[CaptionGeneration] ${generationId}: the AI gave no answer (${report.aiFailure ?? "unknown"}${report.aiStatus ? ` ${report.aiStatus}` : ""}), try ${attempt} of ${CAPTION_GENERATION_ATTEMPTS}.`);
      if (deps.retry && attempt < CAPTION_GENERATION_ATTEMPTS && retryableFailure(report.aiFailure, report.aiStatus)) {
        const at = new Date(Date.now() + CAPTION_RETRY_DELAYS_MS[Math.min(attempt - 1, CAPTION_RETRY_DELAYS_MS.length - 1)]);
        const queued = await finish({ status: "queued", stage: "retry", error: null, report: { attempts: attempt + 1, lastFailure: report.aiFailure ?? null, lastStatus: report.aiStatus ?? null, retryAt: at.toISOString() } });
        if (queued) await deps.retry(generationId, at);
        return "done";
      }
      await finish({ status: "failed", stage: null, error: captionFailureMessage(report.aiFailure, report.aiStatus, attempt), report: { attempts: attempt, lastFailure: report.aiFailure ?? null, lastStatus: report.aiStatus ?? null } });
      return "done";
    }
    const variants: StoredCaptionVariant[] = report.variants.map((variant) => storedVariant(variant, loaded.styleRules));
    // Claims the sources do not back are marked "belum terverifikasi" (left out when an option is used).
    const claims = deps.checkClaims ? await deps.checkClaims(generationInput, report).catch(() => null) : null;
    claims?.forEach((flagged, index) => variants[index]?.warnings.push(...flagged.map(claimWarning)));
    const ready = await finish({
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
        workKind: report.workKind ?? null,
        provider: ai.provider,
        // The backup model when the main one was busy.
        model: report.model ?? ai.model,
        profileId: loaded.profileRow?.id ?? null,
        profileVersion: loaded.profileRow?.version ?? null,
        disclaimer: profile.disclaimer ?? "",
        attempts: attempt,
        // The editorial bans in force, the retries they caused and what was taken out per option.
        ...(report.editorial ? { editorial: report.editorial } : {}),
      },
    });
    // A content's first caption: the best option becomes the caption, as content processing does.
    if (ready && generation.createdBy === AUTO_CAPTION_USER && deps.apply) {
      await deps.apply(generationId, loaded, variants).catch((error) => console.warn(`[CaptionGeneration] ${generationId}: first caption not applied:`, error instanceof Error ? error.message : error));
    }
    return "done";
  } catch (error) {
    console.error(`[CaptionGeneration] ${generationId} failed:`, error instanceof Error ? error.message : error);
    await finish({ status: "failed", stage: null, error: CAPTION_GENERATION_FAILED }).catch(() => undefined);
    throw error;
  }
}

/** The user id content processing writes with (its caption, and the run that retries it). */
export const AUTO_CAPTION_USER = "usr_auto";

/**
 * Content processing got no AI answer for the first caption: a run (createdBy usr_auto, try 2 of 3)
 * waits 20 s in the caption lane, then retries; its best option becomes the caption by itself.
 */
export async function queueFirstCaptionRetry(input: { contentId: string; workspaceId: string; input: Record<string, unknown>; failure?: AiFailure; status?: number }): Promise<string> {
  const at = new Date(Date.now() + CAPTION_RETRY_DELAYS_MS[0]);
  const now = new Date();
  const id = `capgen_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.insert(schema.captionGenerations).values({
    id, contentId: input.contentId, workspaceId: input.workspaceId, jobId: null,
    status: "queued", stage: "retry", input: input.input,
    report: { attempts: 2, lastFailure: input.failure ?? null, lastStatus: input.status ?? null, retryAt: at.toISOString() },
    createdBy: AUTO_CAPTION_USER,
    // Explicit UTC times: the column default is MariaDB's now(), which is WIB.
    createdAt: now, updatedAt: now,
  });
  const job = await contentEngine.enqueueJob(JobType.CAPTION_GENERATE, { contentId: input.contentId, generationId: id }, at, { maxAttempt: 1 });
  await db.update(schema.captionGenerations).set({ jobId: job.id }).where(eq(schema.captionGenerations.id, id));
  return id;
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
  checkClaims?(input: CaptionGenerationInput, report: CaptionVariantsReport): Promise<UnverifiedClaim[][] | null>;
}

export async function bestOfThreeCaption(input: CaptionGenerationInput, style: CaptionStyle, deps: BestOfThreeDeps = {
  generate: (value, options) => captionEngine.generateVariants(value, options),
  pick: (value, variants) => captionEngine.pickBestVariant(value, variants),
  checkClaims: (value, report) => captionEngine.findUnsupportedClaims(value, report.variants, { facts: report.facts, web: report.webGrounding }),
}) {
  const report = await deps.generate({ ...input, customNotes: input.customNotes || style.notes || undefined }, { count: 3, style });
  const variants: StoredCaptionVariant[] = report.variants.map((variant) => storedVariant(variant, input.styleRules as CaptionStyleRules | null | undefined));
  const claims = report.usedAI && deps.checkClaims ? await deps.checkClaims(input, report).catch(() => null) : null;
  claims?.forEach((flagged, index) => variants[index]?.warnings.push(...flagged.map(claimWarning)));
  const pick = report.usedAI && variants.length > 1 ? await pickPreferringClean(variants, (candidates) => deps.pick(input, candidates.map(asUsed))) : { index: 0, reason: "", usedAI: false };
  const chosenIndex = Number.isInteger(pick.index) && pick.index >= 0 && pick.index < variants.length ? pick.index : 0;
  return { report, variants, chosenIndex, pick: { ...pick, index: chosenIndex } };
}

/** A claim no source backs, on its option: the sentence, and what stays of it when the option is used. */
const claimWarning = ({ sentence, repaired }: UnverifiedClaim) => ({ field: "body", code: "unverified_claim", modelValue: sentence, ...(repaired ? { repaired } : {}) });
/** The judge reads each option as it would be used, not with the claims that are left out of it. */
const asUsed = (variant: StoredCaptionVariant): StoredCaptionVariant => ({ ...variant, caption: withoutUnverifiedClaims(variant.caption, variant.warnings) });

/** An option as stored: its checks' warnings (facts, placeholders, "Frasa klise") and its editorial record. */
function storedVariant(variant: CaptionVariantsReport["variants"][number], rules: CaptionStyleRules | null | undefined): StoredCaptionVariant {
  return {
    angle: variant.angle,
    caption: variant.caption,
    // Banned phrases left in an option are a "Frasa klise" warning on its card.
    warnings: [...variant.warnings, ...validateCaptionFacts(variant.caption), ...styleWarnings(variant.caption, rules)],
    provenance: variant.provenance,
    copyrightSuggestions: variant.copyrightSuggestions,
    ...(variant.editorial ? { editorial: variant.editorial } : {}),
  };
}

export const CLEAN_ONLY_REASON = "Satu-satunya pilihan yang mengikuti aturan redaksi tanpa kalimat dibuang.";

/**
 * The option a first caption keeps: the judge chooses among the options that kept to the editorial
 * bans (no @akun, "unggahan", replies or post date) without anything taken out; only when none or
 * all did, among all of them. One clean option is kept without asking the judge.
 */
export async function pickPreferringClean(
  variants: StoredCaptionVariant[],
  pick: (candidates: StoredCaptionVariant[]) => Promise<{ index: number; reason: string; usedAI: boolean }>,
): Promise<{ index: number; reason: string; usedAI: boolean }> {
  const clean = variants.map((variant, index) => (isEditoriallyClean(variant) ? index : -1)).filter((index) => index >= 0);
  const pool = clean.length && clean.length < variants.length ? clean : variants.map((_, index) => index);
  if (pool.length === 1) return { index: pool[0], reason: clean.length === 1 && variants.length > 1 ? CLEAN_ONLY_REASON : "", usedAI: false };
  const result = await pick(pool.map((index) => variants[index]));
  const local = Number.isInteger(result.index) && result.index >= 0 && result.index < pool.length ? result.index : 0;
  return { ...result, index: pool[local] };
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
      const captionRules = await workspaceCaptionRules(row.content.workspaceId);
      const type = contentTypeFromMetadata(metadataRows);
      return {
        generation: { id: generation.id, contentId: generation.contentId, status: generation.status, input: generation.input, report: generation.report, createdBy: generation.createdBy },
        content: { id: row.content.id, title: row.content.title, context: row.content.context, sourceText: row.content.sourceText, workspaceId: row.content.workspaceId },
        workspaceSlug: row.slug,
        profile,
        profileRow: profileRow ? { id: profileRow.id, version: profileRow.version } : null,
        brandCategory: brand.category,
        brandTopic: brand.topic,
        storedFacts: factsFromMetadataRows(metadataRows),
        sourcePost: sourcePostFromMetadata(metadataRows),
        contentOrigin: contentOriginFromMetadata(metadataRows)?.origin ?? null,
        contentType: type,
        typePreset: type ? captionRules.presets[type] : null,
        typePresets: captionRules.presets,
        kindPresets: captionRules.kinds,
        styleRules: captionRules.rules,
        learned: await workspaceLearnedStyle(row.content.workspaceId, row.content.id).catch(() => null),
      };
    },
    async update(generationId, patch) {
      await db.update(schema.captionGenerations).set({ ...patch, updatedAt: new Date() } as any).where(eq(schema.captionGenerations.id, generationId));
    },
    async finish(generationId, patch) {
      const result: any = await db.update(schema.captionGenerations).set({ ...patch, updatedAt: new Date() } as any)
        .where(and(eq(schema.captionGenerations.id, generationId), inArray(schema.captionGenerations.status, ["queued", "running"])));
      // mysql2 answers [ResultSetHeader, …]; tolerate the header alone too.
      return Number(result?.[0]?.affectedRows ?? result?.affectedRows ?? 0) > 0;
    },
    async retry(generationId, at) {
      const [row] = await db.select({ contentId: schema.captionGenerations.contentId }).from(schema.captionGenerations).where(eq(schema.captionGenerations.id, generationId)).limit(1);
      if (!row) return;
      const job = await contentEngine.enqueueJob(JobType.CAPTION_GENERATE, { contentId: row.contentId, generationId }, at, { maxAttempt: 1 });
      await db.update(schema.captionGenerations).set({ jobId: job.id }).where(eq(schema.captionGenerations.id, generationId));
    },
    async apply(generationId, context, variants) {
      // The person may have a caption by now (written, or picked from another run): leave the options to them.
      const [existing] = await db.select({ id: schema.captions.id }).from(schema.captions).where(eq(schema.captions.contentId, context.content.id)).limit(1);
      if (existing) return false;
      const [row] = await db.select().from(schema.captionGenerations).where(eq(schema.captionGenerations.id, generationId)).limit(1);
      if (!row || row.status !== "ready") return false;
      const request = normalizeGenerationRequest(context.generation.input);
      const judgeInput = { context: request.context || context.content.context || context.content.sourceText || "", sourceText: context.content.sourceText || undefined, useAI: true, aiConfig: await defaultAiInput() } as any;
      const pick = variants.length > 1
        ? await pickPreferringClean(variants, (candidates) => captionEngine.pickBestVariant(judgeInput, candidates))
        : { index: 0, reason: "", usedAI: false };
      const index = Number.isInteger(pick.index) && pick.index >= 0 && pick.index < variants.length ? pick.index : 0;
      await chooseGenerationVariant({
        row, index, userId: AUTO_CAPTION_USER, content: context.content,
        metadata: { autoGenerated: true, autoPick: { reason: pick.reason, byAI: pick.usedAI } },
      });
      return true;
    },
    aiConfig: () => getAiConfig(),
    generate: (input, options) => captionEngine.generateVariants(input, options),
    checkClaims: (input, report) => captionEngine.findUnsupportedClaims(input, report.variants, { facts: report.facts, web: report.webGrounding }),
  };
}

/** The AI settings as the caption engine takes them (the best-of-three judge). */
async function defaultAiInput() {
  const ai = await getAiConfig();
  return {
    provider: ai.provider, apiBase: ai.apiBaseUrl, apiKey: ai.apiKey, model: ai.model, fallbackModel: ai.fallbackModel,
    temperature: ai.temperature, maxTokens: ai.maxTokens, webSearch: ai.webSearch, searchApiKey: ai.searchApiKey,
  };
}
