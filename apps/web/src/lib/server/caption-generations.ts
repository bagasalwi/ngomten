/**
 * "Buat 3 pilihan" on the web side (caption_generations, migration 0042): store the person's
 * inputs, queue the worker's caption.generate job, answer the editor's polls with a light status,
 * and turn the option a person picks into the content's current caption. The other options stay
 * on the generation row (offered again as "Pilihan lain"), never in the caption version list.
 */
import { db, schema } from "@ngomten/database";
import { and, desc, eq, gt, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { contentEngine } from "@ngomten/content-engine";
import { JobStatus, JobType } from "@ngomten/shared";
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
  renderStructuredCaption,
} from "@ngomten/caption-engine";
import { persistManualFacts } from "./caption-save";
import { jsonValue } from "@ngomten/content-engine";
// "Pakai yang ini" lives in content-engine (the worker applies a retried first caption the same way).
export { chooseGenerationVariant, GenerationChoiceError, jsonValue } from "@ngomten/content-engine";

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
    previews: showVariants ? variants.map((variant) => renderStructuredCaption(variant.caption)) : [],
    usedAI: typeof report.usedAI === "boolean" ? report.usedAI : null,
    chosenIndex: row.chosenIndex ?? null,
    createdAt: new Date(time(row.createdAt)).toISOString(),
    updatedAt: new Date(time(row.updatedAt)).toISOString(),
    attempt: Math.max(1, Math.round(Number(report.attempts) || 1)),
    retryAt: row.status === "queued" && row.stage === "retry" && typeof report.retryAt === "string" ? report.retryAt : null,
    auto: row.createdBy === "usr_auto",
  };
}

/** Caption lanes in the worker (apps/worker/src/lanes.ts): runs that go at the same time. */
const CAPTION_LANES = 2;
let typicalCache: { at: number; seconds: number | null } | null = null;

/** The median length of recent caption runs (their jobs), in seconds; cached for a minute. */
async function typicalRunSeconds(now = Date.now()): Promise<number | null> {
  if (typicalCache && now - typicalCache.at < 60_000) return typicalCache.seconds;
  const rows = await db.select({ startedAt: schema.jobs.startedAt, completedAt: schema.jobs.completedAt }).from(schema.jobs)
    .where(and(eq(schema.jobs.type, JobType.CAPTION_GENERATE), eq(schema.jobs.status, JobStatus.COMPLETED), isNotNull(schema.jobs.startedAt), isNotNull(schema.jobs.completedAt)))
    .orderBy(desc(schema.jobs.completedAt)).limit(30);
  const seconds = rows.map((row) => (time(row.completedAt) - time(row.startedAt)) / 1000).filter((value) => value > 3 && value < 600).sort((a, b) => a - b);
  const median = seconds.length ? seconds[Math.floor(seconds.length / 2)] : null;
  typicalCache = { at: now, seconds: median === null ? null : Math.round(median) };
  return typicalCache.seconds;
}

/**
 * While a run is open: its place among the caption runs waiting (two run at once) and about how
 * long until its options are ready, from recent runs. Empty when finished or unknown.
 */
export async function generationTiming(row: GenerationRow, now = Date.now()): Promise<Pick<CaptionGenerationView, "queue" | "etaSeconds">> {
  if (!OPEN.has(row.status) || !row.jobId) return {};
  try {
    const [job] = await db.select({ status: schema.jobs.status, scheduledAt: schema.jobs.scheduledAt, startedAt: schema.jobs.startedAt }).from(schema.jobs).where(eq(schema.jobs.id, row.jobId)).limit(1);
    if (!job) return {};
    const typical = await typicalRunSeconds(now);
    if (job.status === JobStatus.RUNNING || row.status === "running") {
      const elapsed = job.startedAt ? (now - time(job.startedAt)) / 1000 : 0;
      return { queue: null, etaSeconds: typical === null ? null : Math.max(5, Math.round(typical - elapsed)) };
    }
    if (job.status !== JobStatus.PENDING) return {};
    const scheduled = time(job.scheduledAt);
    // A retry waiting for its time: the wait, then one run.
    if (scheduled > now) return { queue: null, etaSeconds: typical === null ? null : Math.round((scheduled - now) / 1000 + typical) };
    const caption = eq(schema.jobs.type, JobType.CAPTION_GENERATE);
    const [counts] = await db.select({
      running: sql<number>`sum(${schema.jobs.status} = ${JobStatus.RUNNING})`,
      waiting: sql<number>`sum(${schema.jobs.status} = ${JobStatus.PENDING})`,
      ahead: sql<number>`sum(${schema.jobs.status} = ${JobStatus.PENDING} and ${schema.jobs.scheduledAt} < ${new Date(scheduled)})`,
    }).from(schema.jobs).where(and(caption, inArray(schema.jobs.status, [JobStatus.PENDING, JobStatus.RUNNING]), or(eq(schema.jobs.status, JobStatus.RUNNING), lte(schema.jobs.scheduledAt, new Date(now)))));
    const running = Number(counts?.running ?? 0), ahead = Number(counts?.ahead ?? 0), waiting = Math.max(1, Number(counts?.waiting ?? 1));
    const rounds = Math.floor((running + ahead) / CAPTION_LANES);
    return { queue: { position: ahead + 1, total: waiting }, etaSeconds: typical === null ? null : Math.round((rounds + 1) * typical) };
  } catch {
    return {};
  }
}

/** The view with its queue place and estimate (the poll and the page load). */
export async function timedGenerationView(row: GenerationRow): Promise<CaptionGenerationView> {
  return { ...generationView(row), ...(await generationTiming(row)) };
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
    return row ? await timedGenerationView(await settledGeneration(row)) : null;
  } catch {
    return null;
  }
}

export async function discardGeneration(row: GenerationRow): Promise<void> {
  await db.update(schema.captionGenerations).set({ status: "discarded", stage: null, updatedAt: new Date() })
    .where(eq(schema.captionGenerations.id, row.id));
}

/**
 * "Batal" on a run still waiting or writing: it is discarded (the inputs stay for the form), its
 * job no longer queued; a try already writing finishes but writes nothing (the worker's finish).
 */
export async function cancelGeneration(row: GenerationRow): Promise<boolean> {
  const result: any = await db.update(schema.captionGenerations).set({ status: "discarded", stage: null, error: null, updatedAt: new Date() })
    .where(and(eq(schema.captionGenerations.id, row.id), inArray(schema.captionGenerations.status, ["queued", "running"])));
  // mysql2 answers [ResultSetHeader, …]; tolerate the header alone too.
  if (!Number(result?.[0]?.affectedRows ?? result?.affectedRows ?? 0)) return false;
  if (row.jobId) {
    await db.update(schema.jobs).set({ status: JobStatus.COMPLETED, error: "Dibatalkan.", completedAt: new Date() })
      .where(and(eq(schema.jobs.id, row.jobId), eq(schema.jobs.status, JobStatus.PENDING)));
  }
  return true;
}
