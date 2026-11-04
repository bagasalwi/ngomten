import fs from "node:fs/promises";
import { tidyTimedLines } from "@mokusocial/shared";
import { createWriteStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { and, asc, eq } from "drizzle-orm";
import type { MediaTranscribePayload, Transcript } from "@mokusocial/shared";
import { speechTranscriptId } from "@mokusocial/transcription";
import { removeDir } from "@mokusocial/shared/src/platform";

/** Media asset fields the handler needs. */
export interface TranscribableAsset {
  id: string;
  contentId: string;
  type: string;
  role: string;
  storageKey: string;
  originalFilename?: string | null;
}

export interface TranscriptRowState {
  id: string;
  status: string;
  language?: string | null;
}

export interface TranscriptWrite {
  status: "pending" | "ready" | "failed";
  language?: string | null;
  provider?: string | null;
  model?: string | null;
  lines?: Record<string, any>[] | null;
  details?: Record<string, any> | null;
  error?: string | null;
}

/** Persistence and I/O used by the handler; injectable so it can be tested without a database. */
export interface TranscribeDeps {
  findAsset(contentId: string, assetId?: string): Promise<TranscribableAsset | null>;
  getTranscript(id: string): Promise<TranscriptRowState | null>;
  upsertTranscript(id: string, base: { contentId: string; assetId: string | null; kind: "speech" }, values: TranscriptWrite): Promise<void>;
  /** Local path of the stored media plus a cleanup callback. */
  materialize(asset: TranscribableAsset): Promise<{ filePath: string; cleanup(): Promise<void> }>;
  transcribe(filePath: string, opts: { language?: string }): Promise<Transcript>;
  log?(message: string): void;
}


/**
 * `media.transcribe` job. Idempotent: a ready transcript for the same asset (and requested
 * language) is kept unless `force` is set; otherwise the row goes pending → ready | failed.
 */
export async function handleMediaTranscribe(payload: MediaTranscribePayload, deps: TranscribeDeps): Promise<"skipped" | "ready"> {
  if (!payload || typeof payload.contentId !== "string" || !payload.contentId) throw new Error("Payload media.transcribe membutuhkan contentId.");
  const contentId = payload.contentId;
  const asset = await deps.findAsset(contentId, payload.assetId);
  const base = { contentId, assetId: asset?.id ?? null, kind: "speech" as const };
  const id = speechTranscriptId(contentId, base.assetId);

  if (!asset) {
    const message = payload.assetId ? "Media tidak ditemukan atau bukan milik konten ini." : "Konten ini belum memiliki video sumber untuk ditranskripsi.";
    await deps.upsertTranscript(id, base, { status: "failed", error: message });
    throw new Error(message);
  }

  const existing = await deps.getTranscript(id);
  const sameLanguage = !payload.language || payload.language === existing?.language;
  if (existing?.status === "ready" && !payload.force && sameLanguage) {
    deps.log?.(`[transcribe] ${id} already ready; skipping.`);
    return "skipped";
  }

  await deps.upsertTranscript(id, base, { status: "pending", error: null });
  const started = Date.now();
  let media: Awaited<ReturnType<TranscribeDeps["materialize"]>> | undefined;
  try {
    media = await deps.materialize(asset);
    const transcript = await deps.transcribe(media.filePath, { language: payload.language });
    await deps.upsertTranscript(id, base, {
      status: "ready",
      language: transcript.language ?? payload.language ?? null,
      provider: transcript.provider,
      model: transcript.model ?? null,
      // Lines rebuilt from the word timings (stretched words capped, phrases split at pauses).
      lines: tidyTimedLines(transcript.lines) as unknown as Record<string, any>[],
      details: {
        durationSeconds: transcript.durationSeconds ?? null,
        lineCount: transcript.lines.length,
        tidied: true,
        wordTimings: transcript.lines.some(line => line.words?.length),
        elapsedMs: Date.now() - started,
        requestedLanguage: payload.language ?? null,
      },
      error: null,
    });
    deps.log?.(`[transcribe] ${id}: ${transcript.lines.length} lines in ${Math.round((Date.now() - started) / 1000)}s (${transcript.provider}/${transcript.model}).`);
    return "ready";
  } catch (error: any) {
    await deps.upsertTranscript(id, base, { status: "failed", error: String(error?.message || error).slice(0, 2000) });
    throw error;
  } finally {
    await media?.cleanup().catch(() => {});
  }
}

/** Production dependencies: drizzle + configured storage + @mokusocial/transcription. */
export async function createTranscribeDeps(): Promise<TranscribeDeps> {
  const [{ db, schema }, { getStorageProvider, LocalStorageProvider }, { transcribeMedia }] = await Promise.all([
    import("@mokusocial/database"),
    import("@mokusocial/storage"),
    import("@mokusocial/transcription"),
  ]);
  const storage = getStorageProvider();
  return {
    async findAsset(contentId, assetId) {
      if (assetId) {
        const [asset] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, assetId)).limit(1);
        return asset && asset.contentId === contentId && asset.type === "video" ? asset : null;
      }
      const videos = await db
        .select()
        .from(schema.mediaAssets)
        .where(and(eq(schema.mediaAssets.contentId, contentId), eq(schema.mediaAssets.type, "video")))
        .orderBy(asc(schema.mediaAssets.position), asc(schema.mediaAssets.createdAt));
      return videos.find(asset => asset.role === "source") ?? videos.find(asset => asset.role !== "render") ?? null;
    },
    async getTranscript(id) {
      const [row] = await db
        .select({ id: schema.transcripts.id, status: schema.transcripts.status, language: schema.transcripts.language })
        .from(schema.transcripts)
        .where(eq(schema.transcripts.id, id))
        .limit(1);
      return row ?? null;
    },
    async upsertTranscript(id, base, values) {
      const now = new Date();
      await db
        .insert(schema.transcripts)
        .values({ id, ...base, ...values, createdAt: now, updatedAt: now })
        .onDuplicateKeyUpdate({ set: { ...values, assetId: base.assetId, updatedAt: now } });
    },
    async materialize(asset) {
      if (storage instanceof LocalStorageProvider) {
        return { filePath: storage.getAbsoluteFilePath(asset.storageKey), cleanup: async () => {} };
      }
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-transcribe-src-"));
      const filePath = path.join(dir, `source${path.extname(asset.originalFilename || "") || ".mp4"}`);
      const { body } = await storage.getStream(asset.storageKey);
      await pipeline(body, createWriteStream(filePath));
      return { filePath, cleanup: () => removeDir(dir) };
    },
    transcribe: (filePath, opts) => transcribeMedia(filePath, opts),
    log: message => console.log(message),
  };
}
