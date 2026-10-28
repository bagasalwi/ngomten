/**
 * "Buat 3 pilihan" on the web side (caption_generations, migration 0042): store the person's
 * inputs, queue the worker's caption.generate job, answer the editor's polls with a light status,
 * and turn the option a person picks into the content's current caption. The other options stay
 * on the generation row (offered again as "Pilihan lain"), never in the caption version list.
 */
import { db, schema } from "@mokusocial/database";
import { and, desc, eq, gt, inArray, ne } from "drizzle-orm";
import { contentEngine } from "@mokusocial/content-engine";
import { JobType } from "@mokusocial/shared";
import {
  factsFromMetadataRows,
  normalizeCaptionStyle,
  normalizeGenerationRequest,
  parseManualFacts,
  sanitizeStructuredCaption,
  validateStructuredCaption,
  type CaptionGenerationStage,
  type CaptionGenerationStatus,
  type CaptionGenerationView,
  type StoredCaptionVariant,
} from "@mokusocial/caption-engine";
import { newCaptionId, persistManualFacts, saveCurrentCaption } from "./caption-save";

export type GenerationRow = typeof schema.captionGenerations.$inferSelect;
type JobLike = { status: string } | null | undefined;

/** Running without a new stage for this long: the worker stopped (a stage is written every few seconds to a minute). */
export const GENERATION_STALE_MS = 6 * 60_000;
/** Still queued after this long: the worker is not taking jobs. */
export const GENERATION_QUEUE_STALE_MS = 10 * 60_000;

export const GENERATION_MESSAGES = {
  failed: "AI atau pencarian fakta sedang bermasalah. Isian Anda tetap tersimpan; coba lagi sebentar lagi.",
  stopped: "Prosesnya terhenti di tengah jalan. Isian Anda tetap tersimpan; coba lagi.",
  notPicked: "Antrean pembuatan caption belum berjalan. Isian Anda tetap tersimpan; coba lagi sebentar lagi.",
} as const;

/** JSON columns come back as strings from MariaDB (longtext); objects pass through. */
export function jsonValue<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "string") {
    try { return JSON.parse(value) as T; } catch { return fallback; }
  }
  return value as T;
}

const OPEN = new Set(["queued", "running"]);
const time = (value: unknown) => (value instanceof Date ? value.getTime() : new Date(String(value ?? 0)).getTime()) || 0;

/**
 * Pure: whether an open generation has in fact ended, from its job and its last change. Returns
 * the failure to write, or null while it may still finish.
 */
export function settleGeneration(
  row: Pick<GenerationRow, "status" | "jobId" | "createdAt" | "updatedAt">,
  job: JobLike,
  now = Date.now(),
): { status: "failed"; error: string } | null {
  if (!OPEN.has(row.status)) return null;
  if (row.jobId && job === null) return { status: "failed", error: GENERATION_MESSAGES.stopped };
  if (job?.status === "failed") return { status: "failed", error: GENERATION_MESSAGES.failed };
  if (row.status === "running" && now - time(row.updatedAt) > GENERATION_STALE_MS) return { status: "failed", error: GENERATION_MESSAGES.stopped };
  if (row.status === "queued" && now - time(row.createdAt) > GENERATION_QUEUE_STALE_MS) return { status: "failed", error: GENERATION_MESSAGES.notPicked };
  return null;
}

export function generationView(row: GenerationRow): CaptionGenerationView {
  const variants = jsonValue<StoredCaptionVariant[]>(row.variants, []);
  const report = jsonValue<Record<string, any>>(row.report, {});
  const showVariants = row.status === "ready" || row.status === "chosen";
  return {
    id: row.id,
    status: row.status as CaptionGenerationStatus,
    stage: (row.stage as CaptionGenerationStage | null) ?? null,
    error: row.status === "failed" ? row.error || GENERATION_MESSAGES.failed : null,
    input: normalizeGenerationRequest(jsonValue(row.input, {})),
    variants: showVariants ? variants : [],
    usedAI: typeof report.usedAI === "boolean" ? report.usedAI : null,
    chosenIndex: row.chosenIndex ?? null,
    createdAt: new Date(time(row.createdAt)).toISOString(),
    updatedAt: new Date(time(row.updatedAt)).toISOString(),
  };
}

export async function loadGeneration(contentId: string, generationId: string): Promise<GenerationRow | null> {
  const [row] = await db.select().from(schema.captionGenerations)
    .where(and(eq(schema.captionGenerations.id, generationId), eq(schema.captionGenerations.contentId, contentId))).limit(1);
  return row ?? null;
}

/** The row as it stands now: an open run whose job failed or stalled is written as failed first. */
export async function settledGeneration(row: GenerationRow): Promise<GenerationRow> {
  if (!OPEN.has(row.status)) return row;
  let job: JobLike = undefined;
  if (row.jobId) {
    const [found] = await db.select({ status: schema.jobs.status }).from(schema.jobs).where(eq(schema.jobs.id, row.jobId)).limit(1);
    job = found ?? null;
  }
  const failure = settleGeneration(row, job);
  if (!failure) return row;
  const updatedAt = new Date();
  await db.update(schema.captionGenerations).set({ ...failure, stage: null, updatedAt })
    .where(and(eq(schema.captionGenerations.id, row.id), eq(schema.captionGenerations.status, row.status)));
  return { ...row, ...failure, stage: null, updatedAt };
}

/**
 * Queues one generation. A run already open for this content is returned instead of a second
 * one (a double click, or a second tab), so one person never pays for two at once.
 */
export async function startCaptionGeneration(input: { contentId: string; workspaceId: string; userId: string; body: unknown }): Promise<{ generation: CaptionGenerationView; created: boolean }> {
  const request = normalizeGenerationRequest(input.body);
  const [open] = await db.select().from(schema.captionGenerations)
    .where(and(eq(schema.captionGenerations.contentId, input.contentId), inArray(schema.captionGenerations.status, ["queued", "running"])))
    .orderBy(desc(schema.captionGenerations.createdAt)).limit(1);
  if (open) {
    const settled = await settledGeneration(open);
    if (OPEN.has(settled.status)) return { generation: generationView(settled), created: false };
  }

  // Facts confirmed in the request are stored first, so the worker reads them like any other.
  const manualFacts = parseManualFacts(request.verifiedFacts);
  if (Object.keys(manualFacts).length) {
    const metadataRows = await db.select().from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, input.contentId));
    await persistManualFacts(input.contentId, manualFacts, factsFromMetadataRows(metadataRows));
  }

  const now = new Date();
  const row: typeof schema.captionGenerations.$inferInsert = {
    id: `capgen_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    contentId: input.contentId,
    workspaceId: input.workspaceId,
    status: "queued",
    stage: "queued",
    input: request as unknown as Record<string, any>,
    createdBy: input.userId,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(schema.captionGenerations).values(row);
  // One attempt: a failed run is retried by the person (never a silent second AI call).
  const job = await contentEngine.enqueueJob(JobType.CAPTION_GENERATE, { contentId: input.contentId, generationId: row.id }, new Date(), { maxAttempt: 1 });
  await db.update(schema.captionGenerations).set({ jobId: job.id }).where(eq(schema.captionGenerations.id, row.id!));
  return { generation: generationView({ ...row, jobId: job.id, variants: null, report: null, error: null, chosenIndex: null, chosenCaptionId: null } as GenerationRow), created: true };
}

/**
 * The newest generation worth showing when the editor opens (last 3 days, not thrown away):
 * a run still going, options to pick, a failure with the inputs, or the options not picked.
 * Fail-soft: null before migration 0042 or on any error, so the content page always loads.
 */
export async function latestGenerationView(contentId: string): Promise<CaptionGenerationView | null> {
  try {
    const [row] = await db.select().from(schema.captionGenerations)
      .where(and(
        eq(schema.captionGenerations.contentId, contentId),
        ne(schema.captionGenerations.status, "discarded"),
        gt(schema.captionGenerations.createdAt, new Date(Date.now() - 3 * 24 * 60 * 60_000)),
      ))
      .orderBy(desc(schema.captionGenerations.createdAt)).limit(1);
    return row ? generationView(await settledGeneration(row)) : null;
  } catch {
    return null;
  }
}

export class GenerationChoiceError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/** "Pakai yang ini": the option becomes a captions row and the content's current caption. */
export async function chooseGenerationVariant(input: {
  row: GenerationRow;
  index: number;
  userId: string;
  content: { id: string; title: string | null; context: string | null; sourceText: string | null };
}) {
  const { row, index, content } = input;
  if (row.status !== "ready" && row.status !== "chosen") throw new GenerationChoiceError(row.status === "discarded" ? "Pilihan ini sudah dibuang. Buat pilihan baru." : "Pilihan caption belum siap.", 409);
  const variants = jsonValue<StoredCaptionVariant[]>(row.variants, []);
  const variant = Number.isInteger(index) ? variants[index] : undefined;
  if (!variant) throw new GenerationChoiceError("Pilihan caption tidak ditemukan.", 404);
  const report = jsonValue<Record<string, any>>(row.report, {});
  const request = normalizeGenerationRequest(jsonValue(row.input, {}));
  const caption = sanitizeStructuredCaption(variant.caption);
  const provenance = variant.provenance ?? {};
  const captionRow: typeof schema.captions.$inferInsert = {
    id: newCaptionId(),
    contentId: content.id,
    profileId: report.profileId ?? null,
    profileVersion: report.profileVersion ?? null,
    inputContext: request.context || content.context || content.sourceText || content.title || "",
    structuredContent: caption as unknown as Record<string, any>,
    renderedContent: caption.renderedCaption,
    generationMetadata: {
      trigger: request.trigger,
      validation: validateStructuredCaption(caption, { disclaimer: report.disclaimer ?? caption.disclaimer }),
      factsUsed: report.factsUsed,
      factWarnings: variant.warnings ?? [],
      usedAI: report.usedAI,
      metadataProvenance: provenance,
      researchFacts: report.researchFacts,
      research: report.research,
      editorialFallback: report.editorialFallback,
      webSources: report.webSources,
      webQueries: report.webQueries,
      copyrightSuggestions: variant.copyrightSuggestions ?? [],
      provider: report.provider,
      model: report.model,
      tags: report.tags,
      category: report.category,
      // Which run and option this version came from, and the style it was asked in.
      generationId: row.id,
      variant: { index, angle: variant.angle, of: variants.length },
      style: normalizeCaptionStyle(request.style),
    },
    createdBy: input.userId,
    createdAt: new Date(),
  };
  // An editorial fallback ("© Production Committee") never overwrites a design's source line.
  const copyright = provenance.copyright?.status === "editorial_fallback" ? undefined : caption.copyright[0];
  await saveCurrentCaption(content, captionRow, { headline: caption.headline, copyright }, async (tx) => {
    await tx.update(schema.captionGenerations)
      .set({ status: "chosen", chosenIndex: index, chosenCaptionId: captionRow.id, updatedAt: new Date() })
      .where(eq(schema.captionGenerations.id, row.id));
  });
  return captionRow;
}

export async function discardGeneration(row: GenerationRow): Promise<void> {
  await db.update(schema.captionGenerations).set({ status: "discarded", stage: null, updatedAt: new Date() })
    .where(eq(schema.captionGenerations.id, row.id));
}
