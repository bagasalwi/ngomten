/**
 * `lyrics.resolve` job: identify the song, fetch synced lyrics (LRCLIB), align the clip with the
 * speech transcript, add romaji/translation, then store the result in `transcripts` (kind "lyrics")
 * and in the output config (`config.lyrics`, song fields, credit line).
 * Speech transcription belongs to the `media.transcribe` job; when no transcript is ready this job
 * queues one and re-runs itself until the transcript arrives (or gives up after a few minutes).
 */
import { db, schema, getAiConfig } from "@mokusocial/database";
import { and, desc, eq, inArray } from "drizzle-orm";
import { JobStatus, JobType, type MediaTranscribePayload, type TimedLine } from "@mokusocial/shared";
import { resolveLyrics, type LyricsAiConfig, type LyricsCache, type LyricsJobPayload, type ResolveLyricsResult } from "@mokusocial/lyrics";
import { searchWebForCaption, formatSearchResultsForPrompt } from "@mokusocial/caption-engine";
import { workspaceIdForJobPayload } from "@mokusocial/content-engine";
import { applyLyricsResult, type MusicLyricsState } from "../../../packages/template-engine/src/music-lyrics";

/** Follow-up runs while waiting for the transcript: every 30 s, at most 20 times (10 minutes). */
export const TRANSCRIPT_WAIT_SECONDS = 30;
export const TRANSCRIPT_MAX_WAITS = 20;

export interface SpeechTranscript { status: string; lines: TimedLine[]; language?: string | null }

export interface LyricsStore {
  loadOutput(outputId: string): Promise<{ id: string; contentId: string; config: Record<string, any> } | null>;
  loadContext(contentId: string): Promise<{ title?: string | null; sourceText?: string | null; sourceUrl?: string | null; context?: string | null; caption?: string | null }>;
  loadAsset(contentId: string, assetId?: string): Promise<{ id: string; duration?: number | null; originalFilename?: string | null } | null>;
  loadSpeech(contentId: string, assetId?: string): Promise<SpeechTranscript | null>;
  transcriptionQueued(contentId: string): Promise<boolean>;
  enqueue(type: string, payload: Record<string, unknown>, scheduledAt?: Date): Promise<void>;
  loadCache(outputId: string): Promise<LyricsCache | null>;
  saveTranscript(row: { id: string; contentId: string; assetId?: string; result: ResolveLyricsResult; outputId: string }): Promise<void>;
  /** Read-modify-write of the output config; `update` returns null to leave it unchanged. */
  updateConfig(outputId: string, update: (config: Record<string, any>) => Record<string, any> | null): Promise<void>;
}

export interface LyricsDeps {
  store: LyricsStore;
  ai?: LyricsAiConfig | null;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  search?: (query: string) => Promise<string | undefined>;
  now?: () => Date;
}

const waitingStates = new Set(["pending_transcript", "unsynced"]);

export async function handleLyricsResolve(payload: LyricsJobPayload, deps: LyricsDeps): Promise<void> {
  const { store } = deps;
  const now = deps.now ?? (() => new Date());
  const output = await store.loadOutput(payload.outputId);
  if (!output) return;
  const contentId = output.contentId;
  const current = output.config?.lyrics as MusicLyricsState | undefined;
  const followUp = (payload.waitForTranscript ?? 0) > 0;
  // A newer request owns the lyrics; follow-ups never replace hand edits or settled results.
  if (payload.requestId && current?.requestId && current.requestId !== payload.requestId) return;
  if (followUp && (current?.edited || !waitingStates.has(current?.alignment ?? "") && (current?.lines?.length ?? 0) > 0)) return;

  const asset = await store.loadAsset(contentId, output.config?.mediaAssetId || undefined);
  const clipDuration = Math.min(180, Math.max(1, Number(asset?.duration) || Number(output.config?.mediaDuration) || 60));
  const speech = await store.loadSpeech(contentId, asset?.id);
  const speechReady = speech?.status === "ready" && speech.lines.length > 0;
  let waitingForSpeech = false;
  if (!speechReady && asset && speech?.status !== "failed") {
    waitingForSpeech = speech?.status === "pending" || await store.transcriptionQueued(contentId);
    if (!waitingForSpeech && !speech) {
      const transcribe: MediaTranscribePayload = { contentId, assetId: asset.id };
      await store.enqueue(JobType.MEDIA_TRANSCRIBE, { ...transcribe });
      waitingForSpeech = true;
    }
  }
  const scheduleFollowUp = async () => {
    const waits = (payload.waitForTranscript ?? 0) + 1;
    if (!waitingForSpeech || waits > TRANSCRIPT_MAX_WAITS) return;
    await store.enqueue(JobType.LYRICS_RESOLVE, { contentId, outputId: output.id, requestId: payload.requestId ?? current?.requestId, waitForTranscript: waits }, new Date(now().getTime() + TRANSCRIPT_WAIT_SECONDS * 1000));
  };
  // Nothing new to align with yet.
  if (followUp && !speechReady) return scheduleFollowUp();

  const cache = await store.loadCache(output.id);
  const context = await store.loadContext(contentId);
  let state: MusicLyricsState;
  try {
    const result = await resolveLyrics({
      context: { ...context, filename: asset?.originalFilename },
      clipDuration,
      speech: speechReady ? speech!.lines : null,
      override: followUp ? null : payload.song ?? null,
      clipOffsetSeconds: payload.clipOffsetSeconds ?? null,
      cache,
      reuseCache: followUp && !!cache,
    }, { ai: deps.ai, fetch: deps.fetch, search: deps.search });
    await store.saveTranscript({ id: `lyr_${output.id}`, contentId, assetId: asset?.id, result, outputId: output.id });
    const waiting = waitingForSpeech && waitingStates.has(result.alignment);
    const empty = !result.lines.length && !waiting;
    state = {
      status: empty ? "failed" : "ready",
      requestId: payload.requestId ?? current?.requestId,
      lines: result.lines,
      song: result.song,
      confidence: result.confidence,
      alignment: result.alignment,
      ambiguous: result.ambiguous,
      ...(result.titleFallback ? { titleFallback: result.titleFallback } : {}),
      notice: waiting && !result.notice ? "Menunggu transkrip klip untuk menyelaraskan lirik." : result.notice,
      ...(empty ? { error: result.notice || "Lirik tidak ditemukan. Periksa judul dan artis." } : {}),
      updatedAt: now().toISOString(),
    };
    if (waiting) await scheduleFollowUp();
  } catch (error) {
    console.error("[lyrics] resolve failed", error);
    state = { ...(current ?? { lines: [] }), status: "failed", requestId: payload.requestId ?? current?.requestId, error: "Lirik gagal diproses. Coba lagi.", updatedAt: now().toISOString() };
  }
  await store.updateConfig(output.id, config => {
    const latest = config.lyrics as MusicLyricsState | undefined;
    if (payload.requestId && latest?.requestId && latest.requestId !== payload.requestId) return null;
    if (followUp && latest?.edited) return null;
    return applyLyricsResult(config, state);
  });
}

/** Database-backed store used by the worker. */
export const dbLyricsStore: LyricsStore = {
  async loadOutput(outputId) {
    const [row] = await db.select({ id: schema.contentOutputs.id, contentId: schema.contentOutputs.contentId, config: schema.contentOutputs.config })
      .from(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId)).limit(1);
    return row ? { ...row, config: (row.config || {}) as Record<string, any> } : null;
  },
  async loadContext(contentId) {
    const [content] = await db.select({ title: schema.contents.title, sourceText: schema.contents.sourceText, sourceUrl: schema.contents.sourceUrl, context: schema.contents.context })
      .from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
    const [caption] = await db.select({ structuredContent: schema.captions.structuredContent }).from(schema.captions)
      .where(eq(schema.captions.contentId, contentId)).orderBy(desc(schema.captions.createdAt)).limit(1);
    return { ...(content ?? {}), caption: typeof caption?.structuredContent?.headline === "string" ? caption.structuredContent.headline : null };
  },
  async loadAsset(contentId, assetId) {
    const assets = await db.select({ id: schema.mediaAssets.id, type: schema.mediaAssets.type, role: schema.mediaAssets.role, duration: schema.mediaAssets.duration, originalFilename: schema.mediaAssets.originalFilename })
      .from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId)).orderBy(desc(schema.mediaAssets.createdAt));
    const sources = assets.filter(asset => asset.role !== "render");
    return sources.find(asset => asset.id === assetId) ?? sources.find(asset => asset.type === "video") ?? null;
  },
  async loadSpeech(contentId, assetId) {
    const rows = await db.select().from(schema.transcripts)
      .where(and(eq(schema.transcripts.contentId, contentId), eq(schema.transcripts.kind, "speech")))
      .orderBy(desc(schema.transcripts.updatedAt));
    const row = rows.find(r => r.assetId === assetId && r.status === "ready") ?? rows.find(r => !r.assetId && r.status === "ready") ?? rows.find(r => r.assetId === assetId || !r.assetId);
    return row ? { status: row.status, lines: (row.lines || []) as TimedLine[], language: row.language } : null;
  },
  async transcriptionQueued(contentId) {
    const jobs = await db.select({ payload: schema.jobs.payload }).from(schema.jobs)
      .where(and(eq(schema.jobs.type, JobType.MEDIA_TRANSCRIBE), inArray(schema.jobs.status, [JobStatus.PENDING, JobStatus.RUNNING])));
    return jobs.some(job => (job.payload as any)?.contentId === contentId);
  },
  async enqueue(type, payload, scheduledAt = new Date()) {
    await db.insert(schema.jobs).values({
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      workspaceId: await workspaceIdForJobPayload(payload as Record<string, unknown>).catch(() => null),
      type, status: JobStatus.PENDING, payload, attempt: 0, maxAttempt: 3, scheduledAt, createdAt: new Date(),
    });
  },
  async loadCache(outputId) {
    const [row] = await db.select().from(schema.transcripts).where(eq(schema.transcripts.id, `lyr_${outputId}`)).limit(1);
    if (!row?.details) return null;
    const d = row.details as Record<string, any>;
    return {
      song: { title: d.title ?? "", artist: d.artist ?? "", album: d.album, credit: d.credit, lyricsSource: d.lyricsSource, clipOffsetSeconds: d.clipOffsetSeconds },
      language: d.language, originalTitle: d.originalTitle, fullLines: (row.lines || []) as TimedLine[],
      plainLines: Array.isArray(d.plainLines) ? d.plainLines : undefined, synced: d.synced === true, lrclibId: d.lrclibId,
    };
  },
  async saveTranscript({ id, contentId, assetId, result, outputId }) {
    const values = {
      contentId, assetId: assetId ?? null, kind: "lyrics", status: "ready", language: result.language ?? null,
      provider: result.found ? "lrclib" : result.alignment === "transcript_only" ? "transcript" : "none",
      lines: result.fullLines as Record<string, any>[],
      details: {
        ...result.song, outputId, confidence: result.confidence, alignment: result.alignment, ambiguous: result.ambiguous,
        identifyConfidence: result.identifyConfidence, identifyMethod: result.identifyMethod, language: result.language,
        originalTitle: result.originalTitle, synced: result.synced, lrclibId: result.lrclibId, plainLines: result.plainLines,
      },
      error: null, updatedAt: new Date(),
    };
    const [existing] = await db.select({ id: schema.transcripts.id }).from(schema.transcripts).where(eq(schema.transcripts.id, id)).limit(1);
    if (existing) await db.update(schema.transcripts).set(values).where(eq(schema.transcripts.id, id));
    else await db.insert(schema.transcripts).values({ id, ...values });
  },
  async updateConfig(outputId, update) {
    const [row] = await db.select({ config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId)).limit(1);
    if (!row) return;
    const next = update((row.config || {}) as Record<string, any>);
    if (next) await db.update(schema.contentOutputs).set({ config: next, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, outputId));
  },
};

/** Worker entry: AI settings from `getAiConfig()` (same as captions) and the proxy web search. */
export async function runLyricsResolveJob(payload: LyricsJobPayload): Promise<void> {
  const config = await getAiConfig();
  const ai: LyricsAiConfig | null = config.apiKey ? { provider: config.provider, apiBase: config.apiBaseUrl, apiKey: config.apiKey, model: config.model, fallbackModel: config.fallbackModel, maxTokens: config.maxTokens, webSearch: config.webSearch, searchApiKey: config.searchApiKey } : null;
  const search = ai && config.webSearch !== false
    ? async (query: string) => { const web = await searchWebForCaption(ai.apiBase, ai.apiKey, query, undefined, ai.searchApiKey); return web ? formatSearchResultsForPrompt(web) : undefined; }
    : undefined;
  await handleLyricsResolve(payload, { store: dbLyricsStore, ai, search });
}
