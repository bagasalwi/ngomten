import { contentTypeFromMetadata, designHeadline, taglineForContentType, withoutUnverifiedClaims, firstCaptionSetup, readReference, referenceIdentity, EDITORIAL_PRIMARY_INSTRUCTION } from "@ngomten/caption-engine";
import { contentOriginFromMetadata, sourcePostFromMetadata } from "@ngomten/shared/src/source-post";
import { db, schema, getAiConfig, poolConnection } from "@ngomten/database";
import { eq, and, lte, sql, inArray, notInArray } from "drizzle-orm";
import { JobType, JobStatus, ContentStatus } from "@ngomten/shared";
import { isWorkIdentityType } from "@ngomten/shared/src/work-identity";
import { parseTweetUrl, sourceAdapters, SourceUnavailableError } from "@ngomten/source-adapters";
import { mediaProcessingService, SourceMediaMissing, VideoImportRejection } from "@ngomten/media-processing";
import { missingXMedia } from "./source-gate";
import { sweepBrowserPreviews } from "./browser-preview";
import { getStorageProvider, StoragePath } from "@ngomten/storage";
import { renderCarousel } from "@ngomten/image-renderer";
import { renderVideo } from "@ngomten/video-renderer";
import {
  captionEngine,
  renderStructuredCaption,
  metadataResolver,
  factsFromMetadataRows,
  formatCaptionCategory,
  workspaceHashtag,
} from "@ngomten/caption-engine";
import { aiTitleUpdate, purgeTrash, purgeAssetTrash, tidyPublished, suggestWorkKind, syncContentTitle, workspaceCaptionRules, workspaceLearnedStyle, captionSyncedConfig, contentEngine, enabledTemplateIds, expireStaleClientRenders, getContentCompletionStatus, selectPrimaryVideo, workspaceBrand, workspaceCaptionProfile, workspaceTemplateDefaults } from "@ngomten/content-engine";
import { familyTakesCredit, familyTemplate, imageDesignForTemplate, resolveTemplateConfig } from "../../../packages/template-engine/src/index";
import { closeRenderBrowser } from "../../image-renderer/src/browser";
import { setTimeout as sleep } from "node:timers/promises";
import { QueuePollSchedule } from "./polling";
import { sha256File } from "./media-file";
import { bootstrapSourceMonitorPoll, createSourceMonitorPollDeps, runSourceMonitorPoll } from "./source-monitor";
import { runLyricsResolveJob } from "./lyrics";
import { workerLanes, type WorkerLane } from "./lanes";
import { writeWorkerHeartbeat } from "./heartbeat";
import { ensureVideoFrames } from "./video-frames";
import { importLinkedMedia } from "./media-import";
import { regenerateContent, type DownloadedFile } from "./regenerate";
import { defaultBedahDeps, runBedah } from "./bedah";
import { fillTweetOutputs } from "./tweet-fill";
import { createWeeklyReleaseDeps, runWeeklyRelease, runWeeklyReleasesPoll } from "./weekly-releases";
import { bootstrapWeeklyReleasesPoll } from "@ngomten/content-engine";
import { notifyAfterJob } from "./push-events";
import { bestOfThreeCaption, workspaceCaptionStyle } from "./caption-generation";
import { STOP_SIGNALS } from "@ngomten/shared/src/platform";

export class JobWorker {
  private isRunning: boolean = false;
  private pollIntervalMs: number;
  private idleAbort: AbortController | null = null;
  private lane: WorkerLane;

  constructor(pollIntervalMs: number = 2000, lane: WorkerLane = { name: "main", bootstrap: true }) {
    this.pollIntervalMs = pollIntervalMs;
    this.lane = lane;
  }

  /** WHERE clause restricting claims to this lane's job types. */
  private laneFilter() {
    if (this.lane.include?.length) return inArray(schema.jobs.type, this.lane.include);
    if (this.lane.exclude?.length) return notInArray(schema.jobs.type, this.lane.exclude);
    return undefined;
  }

  async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    const idleAbort = this.idleAbort = new AbortController();
    const schedule = new QueuePollSchedule(this.pollIntervalMs, Number(process.env.WORKER_MAX_IDLE_MS || 10000));
    console.log(`[JobWorker] Background worker started (lane: ${this.lane.name}). Polling every ${this.pollIntervalMs}ms...`);
    // Resume the source monitor chain (no-op until a monitor exists or before migration 0013).
    if (this.lane.bootstrap) await bootstrapSourceMonitorPoll().catch((error) => console.warn("[SourceMonitor] Poll bootstrap skipped:", error?.message || error));
    // Rilis minggu ini: resume its poll chain (no-op until a workspace turns it on, or before migration 0037).
    if (this.lane.bootstrap) await bootstrapWeeklyReleasesPoll().catch((error) => console.warn("[WeeklyReleases] Poll bootstrap skipped:", error?.message || error));

    let lastRenderSweep = 0;
    let lastSocialSweep = 0;
    let lastTidy = 0;
    let tidying: Promise<void> | null = null;
    let lastPreviewSweep = 0;
    let lastHeartbeat = 0;
    while (this.isRunning) {
      // Main lane: "still alive" for Status sistem and /healthz, every 30 s.
      if (this.lane.bootstrap && Date.now() - lastHeartbeat > 30 * 1000) {
        lastHeartbeat = Date.now();
        void writeWorkerHeartbeat(lanes.map((lane) => lane.name)).catch((error) => console.warn("[JobWorker] Heartbeat skipped:", error?.message || error));
      }
      // Main lane: H.264 copies for source videos the browser cannot play (HEVC), in the background.
      if (this.lane.bootstrap && Date.now() - lastPreviewSweep > 30 * 1000) {
        lastPreviewSweep = Date.now();
        void sweepBrowserPreviews().catch((error) => console.warn("[BrowserPreview] Sweep skipped:", error?.message || error));
      }
      // Main lane: end browser renders whose lease ran out (closed tabs), every 5 minutes.
      if (this.lane.bootstrap && Date.now() - lastRenderSweep > 5 * 60 * 1000) {
        lastRenderSweep = Date.now();
        await expireStaleClientRenders()
          .then(({ expired, outputsReset }) => { if (expired.length) console.log(`[JobWorker] Expired ${expired.length} abandoned browser render(s); reset ${outputsReset.length} output(s).`); })
          .catch((error) => console.warn("[JobWorker] Stale render sweep skipped:", error?.message || error));
      }
      // Main lane: uploaded post media nobody needs any more (hourly).
      if (this.lane.bootstrap && Date.now() - lastSocialSweep > 60 * 60 * 1000) {
        lastSocialSweep = Date.now();
        // Tempat sampah: contents deleted more than 30 days ago go for good (hourly).
        void purgeTrash((id) => contentEngine.deleteContent(id))
          .then((purged) => { if (purged.length) console.log(`[JobWorker] Purged ${purged.length} content(s) from Tempat sampah.`); })
          .catch((error) => console.warn("[JobWorker] Trash purge skipped:", error?.message || error));
        // Tempat sampah aset: files deleted on the Aset page more than 30 days ago.
        void purgeAssetTrash((key) => getStorageProvider().delete(key))
          .then(({ ids }) => { if (ids.length) console.log(`[JobWorker] Purged ${ids.length} file(s) from the asset trash.`); })
          .catch((error) => console.warn("[JobWorker] Asset trash purge skipped:", error?.message || error));
        void import("./social").then(({ cleanupSocialUploads }) => cleanupSocialUploads())
          .then((removed) => { if (removed) console.log(`[JobWorker] Removed ${removed} unused social upload(s).`); })
          .catch((error) => console.warn("[JobWorker] Social upload cleanup skipped:", error?.message || error));
      }
      if (this.lane.bootstrap && Date.now() - lastTidy > 60_000) {
        lastTidy = Date.now();
        // Setelah tayang: files and Arsip of contents that went live, as their workspace asked.
        tidying ??= tidyPublished()
          .then(({ purged, archived }) => { if (purged.length || archived.length) console.log(`[JobWorker] Setelah tayang: files of ${purged.length} content(s) removed, ${archived.length} archived.`); })
          .catch((error) => console.warn("[JobWorker] Setelah tayang skipped:", error?.message || error))
          .finally(() => { tidying = null; });
      }
      let processed = false;
      try {
        processed = await this.processNextJob();
      } catch (err) {
        console.error("[JobWorker] Error in job processing loop:", err);
      }
      const delay = schedule.next(processed);
      if (delay && this.isRunning) {
        await sleep(delay, undefined, { signal: idleAbort.signal }).catch((error) => {
          if (error.name !== "AbortError") throw error;
        });
      }
    }
  }

  stop(): void {
    this.isRunning = false;
    this.idleAbort?.abort();
    console.log(`[JobWorker] Background worker stopping (lane: ${this.lane.name})...`);
  }

  async processNextJob(): Promise<boolean> {
    // 1. Atomically pick and lock one pending job using FOR UPDATE SKIP LOCKED
    const result = await db.transaction(async (tx) => {
      const pending = await tx
        .select()
        .from(schema.jobs)
        .where(
          and(
            eq(schema.jobs.status, JobStatus.PENDING),
            lte(schema.jobs.scheduledAt, new Date()),
            this.laneFilter()
          )
        )
        .orderBy(schema.jobs.scheduledAt)
        .limit(1)
        .for("update", { skipLocked: true });

      if (pending.length === 0) return null;

      const job = pending[0];
      await tx
        .update(schema.jobs)
        .set({
          status: JobStatus.RUNNING,
          lockedAt: new Date(),
          startedAt: new Date(),
          attempt: job.attempt + 1,
        })
        .where(eq(schema.jobs.id, job.id));

      return job;
    });

    if (!result) return false;

    const job = result;
    console.log(`[JobWorker] Processing job ${job.id} of type "${job.type}" (attempt ${job.attempt})...`);

    try {
      await this.dispatch(job.type, job.payload as Record<string, any>);

      await db
        .update(schema.jobs)
        .set({
          status: JobStatus.COMPLETED,
          completedAt: new Date(),
        })
        .where(eq(schema.jobs.id, job.id));

      console.log(`[JobWorker] Job ${job.id} completed successfully.`);
      // Push notifications (Konten siap, Render selesai): in the background, never fails the job.
      notifyAfterJob(job.type, job.payload, true);
      return true;
    } catch (err: any) {
      console.error(`[JobWorker] Job ${job.id} failed:`, err);
      const isSafetyError =
        err.name === "PublishingSafetyError" ||
        (err.message && err.message.includes("safety rule")) ||
        err instanceof VideoImportRejection;

      const isExhausted = isSafetyError || job.attempt >= job.maxAttempt;

      if (isExhausted && job.type === JobType.CONTENT_PROCESS && typeof (job.payload as any)?.contentId === "string") {
        const contentId = (job.payload as any).contentId;
        const [failedContent] = await db.select({ id: schema.contents.id }).from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
        if (failedContent) {
          const [sourceAsset] = await db.select({ id: schema.mediaAssets.id }).from(schema.mediaAssets).where(and(eq(schema.mediaAssets.contentId, contentId), eq(schema.mediaAssets.role, "source"))).limit(1);
          const failedStatus = sourceAsset ? ContentStatus.PROCESSING_FAILED : ContentStatus.INGEST_FAILED;
          await db.update(schema.contents).set({ contentStatus: failedStatus, updatedAt: new Date() }).where(eq(schema.contents.id, contentId));
          await db.insert(schema.auditLogs).values({
            id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            eventType: sourceAsset ? "content.processing_failed" : "content.import_failed",
            entityType: "content",
            entityId: contentId,
            actorId: "system",
            // askForSource: the content page asks for the video/photo and what the content is.
            details: { message: err.message || "Source tidak dapat diproses.", ...(err?.askForSource ? { askForSource: true } : {}) },
            // DB default is the server time (WIB); timestamps are UTC (drizzle).
            createdAt: new Date(),
          });
        }
      }

      await db
        .update(schema.jobs)
        .set({
          status: isExhausted ? JobStatus.FAILED : JobStatus.PENDING,
          error: err.message || String(err),
          // Backoff retry: 5s * attempt if not exhausted
          scheduledAt: isExhausted
            ? job.scheduledAt
            : new Date(Date.now() + job.attempt * 5000),
        })
        .where(eq(schema.jobs.id, job.id));
      // Only once it gave up (Konten gagal diproses, Render gagal); a retry that works says "selesai".
      if (isExhausted) notifyAfterJob(job.type, job.payload, false);

      return true;
    }
  }

  private async dispatch(jobType: string, payload: Record<string, any>): Promise<void> {
    const storage = getStorageProvider();

    switch (jobType) {
      case JobType.CONTENT_BEDAH: {
        await runBedah(String(payload.contentId), await defaultBedahDeps());
        return;
      }
      case JobType.CONTENT_PROCESS: {
        const { contentId, forceRefresh = false } = payload;
        const [content] = await db
          .select()
          .from(schema.contents)
          .where(eq(schema.contents.id, contentId))
          .limit(1);
        if (!content) throw new Error(`Content ${contentId} not found`);
        // The content's workspace brand: category and tagline for seeded copy, texts for template defaults.
        const brand = await workspaceBrand(content.workspaceId);

        await db
          .update(schema.contents)
          .set({ contentStatus: ContentStatus.PREPARING, updatedAt: new Date() })
          .where(eq(schema.contents.id, contentId));

        let sourceResult: any = {
          platform: content.sourceType,
          externalId: content.sourceExternalId || undefined,
          url: content.sourceUrl || undefined,
          text: content.sourceText || undefined,
          media: [],
        };
        let assets = await db
          .select()
          .from(schema.mediaAssets)
          .where(eq(schema.mediaAssets.contentId, contentId))
          .orderBy(schema.mediaAssets.createdAt);
        const isVideoPlatform = ["youtube", "tiktok", "facebook"].includes(content.sourceType);

        if (content.sourceUrl) {
          let importedVideo: Awaited<ReturnType<typeof mediaProcessingService.downloadVideoFileFromUrl>> | null = null;
          let importedX: Awaited<ReturnType<typeof mediaProcessingService.downloadMediaFilesFromX>> | null = null;
          // Why the link's post could not be read; the direct download below may still get its media.
          let unreadable: string | null = null;
          const isXLink = /twitter\.com|x\.com/i.test(content.sourceUrl);
          try {
            if (isVideoPlatform) {
              if (assets.length === 0 || forceRefresh) importedVideo = await mediaProcessingService.downloadVideoFileFromUrl(content.sourceUrl);
              sourceResult = {
                platform: content.sourceType,
                externalId: importedVideo?.externalId || content.sourceExternalId,
                url: content.sourceUrl,
                text: importedVideo?.text || content.sourceText || "",
                media: [],
              };
            } else {
              const adapter = sourceAdapters.resolve(content.sourceUrl);
              try {
                sourceResult = await adapter.fetch(content.sourceUrl);
              } catch (error) {
                // No stand-in post. Media already on the content (uploaded after "Apa isi kontennya?")
                // carries on with the content's own text and Referensi.
                if (!(error instanceof SourceUnavailableError)) throw error;
                unreadable = error.message;
              }
            }
            await db
              .update(schema.contents)
              .set({
                sourceExternalId: sourceResult.externalId || null,
                sourceText: sourceResult.text || content.sourceText,
                ...(importedVideo?.title && !content.sourceText && !content.titleLocked ? { title: importedVideo.title } : {}),
                contentStatus: ContentStatus.INGESTED,
                updatedAt: new Date(),
              })
              .where(eq(schema.contents.id, contentId));

            if (assets.length === 0 || forceRefresh) {
              let downloaded: Array<any> = importedVideo?.media || [];
              if (isXLink) {
                try {
                  importedX = await mediaProcessingService.downloadMediaFilesFromX(content.sourceUrl);
                  downloaded = importedX.media || [];
                  // The post, its accounts and replies: the caption's source, credit and origin suggestions.
                  if (importedX.post) {
                    const { storeSourcePost } = await import("./source-post");
                    await storeSourcePost(contentId, importedX.post).catch((error) => console.warn("[JobWorker] Source post not stored", error?.message || error));
                  }
                } catch (error) {
                  console.warn("[JobWorker] Direct X download failed; using adapter media fallback", error);
                }
                // Nothing usable from the link: stop before saving anything and ask (SourceMediaMissing).
                if (assets.length === 0) {
                  const missing = missingXMedia({ unreadable, downloaded, listed: sourceResult.media || [] });
                  if (missing) throw new SourceMediaMissing(missing);
                }
              }

              if (downloaded.length > 0) {
                for (let index = 0; index < downloaded.length; index++) {
                  const media = downloaded[index];
                  const sourceChecksum = await sha256File(media.filePath);
                  if (assets.some((asset: any) => asset.metadata?.sourceChecksum === sourceChecksum)) continue;
                  const storageKey = StoragePath.sourceMedia(contentId, media.filename);
                  await storage.putFile(storageKey, media.filePath, media.contentType);
                  await db.insert(schema.mediaAssets).values({
                    id: `ast_${Date.now()}_x_${index}`,
                    contentId,
                    role: "source",
                    type: media.type,
                    mimeType: media.contentType,
                    storageKey,
                    originalFilename: media.filename,
                    width: media.width || null,
                    height: media.height || null,
                    duration: media.duration || null,
                    metadata: {
                      ...(media.metadata || {}),
                      sourceChecksum,
                      byteSize: media.size,
                      importedAt: new Date().toISOString(),
                    },
                  });
                }
              } else {
                // An X post's video first: when it cannot be fetched, nothing is saved yet and the
                // content asks for it (instead of a photo-only post or a raw error).
                if (isXLink) sourceResult.media = [...(sourceResult.media || [])].sort((a: any, b: any) => Number(b.type === "video") - Number(a.type === "video"));
                let savedFromPost = 0;
                for (let index = 0; index < (sourceResult.media || []).length; index++) {
                  const media = sourceResult.media[index];
                  const downloadedMedia = await mediaProcessingService.downloadRemoteMediaFile(media.url).catch((error) => {
                    if (isXLink && media.type === "video" && savedFromPost === 0) throw new SourceMediaMissing("Video di post X ini tidak bisa di-download dari server.");
                    throw error;
                  });
                  try {
                    const sourceChecksum = await sha256File(downloadedMedia.filePath);
                    if (assets.some((asset: any) => asset.metadata?.sourceChecksum === sourceChecksum)) continue;
                    const probed = await mediaProcessingService.probeMedia(
                      downloadedMedia.filePath,
                      media.type === "video" ? "mp4" : "jpg"
                    );
                    const storageKey = StoragePath.sourceMedia(contentId, downloadedMedia.filename);
                    await storage.putFile(storageKey, downloadedMedia.filePath, downloadedMedia.contentType);
                    await db.insert(schema.mediaAssets).values({
                      id: `ast_${Date.now()}_src_${index}`,
                      contentId,
                      role: "source",
                      type: media.type,
                      mimeType: downloadedMedia.contentType,
                      storageKey,
                      originalFilename: downloadedMedia.filename,
                      width: probed.width ?? media.width ?? null,
                      height: probed.height ?? media.height ?? null,
                      duration: probed.duration ?? null,
                      metadata: {
                        provider: "source-adapter",
                        sourceUrl: media.url,
                        sourceChecksum,
                        byteSize: downloadedMedia.size,
                        importedAt: new Date().toISOString(),
                        probe: probed,
                      },
                    });
                    savedFromPost++;
                  } finally {
                    await downloadedMedia.cleanup();
                  }
                }
              }
            }
          } finally {
            await Promise.all([importedVideo?.cleanup(), importedX?.cleanup()]);
          }
        }

        assets = await db
          .select()
          .from(schema.mediaAssets)
          .where(eq(schema.mediaAssets.contentId, contentId))
          .orderBy(schema.mediaAssets.createdAt);
        // A video uploaded with the content is stored without its length: measured once here (video-size.ts).
        if (assets.some((asset) => asset.type === "video" && asset.role === "source" && !(Number(asset.duration) > 0) && !(asset.metadata as any)?.purged)) {
          const [{ fillVideoSizes }, { defaultJoinDeps }, { probeVideoFile }] = await Promise.all([import("./video-size"), import("./join-videos"), import("@ngomten/video-renderer/src/probe")]);
          const { materialize } = defaultJoinDeps(storage);
          assets = await fillVideoSizes(assets, { materialize, probe: probeVideoFile, save: async (id, size) => { await db.update(schema.mediaAssets).set(size).where(eq(schema.mediaAssets.id, id)); } });
        }
        // Foto jadi video (tahap 2): a Reel chosen for an upload of photos gets one moving video made from them (photo-reel.ts).
        if (assets.some((asset) => asset.type === "image" && asset.role === "source")) {
          const reels = await db.select({ id: schema.contentOutputs.id, type: schema.contentOutputs.type, config: schema.contentOutputs.config }).from(schema.contentOutputs)
            .where(and(eq(schema.contentOutputs.contentId, contentId), eq(schema.contentOutputs.type, "video")));
          if (reels.length) {
            const [{ applyPhotoReel }, { joinVideos }, { defaultJoinDeps }] = await Promise.all([import("./photo-reel"), import("@ngomten/video-renderer/src/join-videos"), import("./join-videos")]);
            const made = await applyPhotoReel(contentId, assets, reels, {
              join: (payload) => joinVideos(payload, defaultJoinDeps(storage)),
              async useMedia(outputId, assetId) {
                const [row] = await db.select({ config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId)).limit(1);
                await db.update(schema.contentOutputs).set({ config: { ...(row?.config || {}), mediaAssetId: assetId }, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, outputId));
              },
            });
            if (made) {
              console.log(`[JobWorker] Photo video ${made.assetId} ${made.created ? "made" : "already present"} for ${made.outputIds.length} Reel(s) of ${contentId}.`);
              assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId)).orderBy(schema.mediaAssets.createdAt);
            }
          }
        }

        const existingCaptions = await db
          .select()
          .from(schema.captions)
          .where(eq(schema.captions.contentId, contentId));
        let generatedCaption: any = existingCaptions[0]?.structuredContent || null;
        let captionSucceeded = Boolean(generatedCaption);
        // Tag/category policy input: entityType from resolved facts, never from AI text.
        let captionEntityType: any = (existingCaptions[0]?.generationMetadata as any)?.factsUsed?.entityType;
        let captionError: string | null = null;
        const editorialContext =
          content.context || sourceResult.text || content.sourceText || content.title;

        if (!generatedCaption && isVideoPlatform && !sourceResult.text && !content.context) {
          captionError = "Deskripsi video tidak tersedia. Tambahkan editorial context untuk membuat caption.";
        }

        // An upload started without context or text ("Mulai dari Gambar"): the caption is written
        // later, from the editor, once the design says what the post is about.
        const captionDeferred = !generatedCaption && content.sourceType === "upload" && !content.context && !content.sourceText;

        // Tipe konten (Berita / Reupload adegan / Fan–AI) and the workspace's caption style rules.
        const typeRows = await db.select({ key: schema.contentMetadata.key, value: schema.contentMetadata.value, createdAt: schema.contentMetadata.createdAt })
          .from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, contentId));
        const autoType = contentTypeFromMetadata(typeRows);
        const captionRules = await workspaceCaptionRules(content.workspaceId);
        const autoTypePreset = autoType ? captionRules.presets[autoType] : null;

        if (!generatedCaption && !captionError && !captionDeferred) {
          try {
            const aiConfig = await getAiConfig();
            // The content's workspace caption style; provider settings stay global.
            const { profile, profileRow } = await workspaceCaptionProfile(content.workspaceId);
            const workspaceSlug = (await db.select({ slug: schema.workspaces.slug }).from(schema.workspaces).where(eq(schema.workspaces.id, content.workspaceId)).limit(1))[0]?.slug;
            // A labelled line in the imported text ("Anime: Frieren") becomes the Identitas when none is filled.
            if (!typeRows.some((row) => row.key === "title")) {
              const readIdentity = referenceIdentity(editorialContext);
              if (readIdentity && isWorkIdentityType(readIdentity.entityType)) {
                await contentEngine.saveWorkIdentity(contentId, { title: readIdentity.title, entityType: readIdentity.entityType, season: "" }).catch((cause) => console.warn("[JobWorker] Identity from the reference not saved", cause));
              }
            }
            const autoCaptionMetadataRows = await db
              .select()
              .from(schema.contentMetadata)
              .where(eq(schema.contentMetadata.contentId, contentId));
            const autoCaptionFacts = factsFromMetadataRows(autoCaptionMetadataRows);
            // Written like "Buat 3 pilihan" (three angles), then the option that fits the content best
            // becomes the caption; the other two wait in the panel. Its direction (12 Nov 2026): a
            // reference text typed at Buat konten is followed (a short one only says what it is
            // about); else the workspace's remembered style; else the mode of the Tipe konten
            // (Berita for news, Informatif otherwise).
            const firstSetup = firstCaptionSetup({ reference: content.context, savedStyle: await workspaceCaptionStyle(content.workspaceId), contentType: autoType });
            const captionStyle = firstSetup.style;
            const firstInput = { context: editorialContext || "", trigger: profile.trigger || "", editorialPrimary: firstSetup.editorialPrimary, style: captionStyle, ...(firstSetup.mode ? { mode: firstSetup.mode } : {}) };
            // "Tipe: reupload" written in the reference wins over the stored type for the caption rules.
            const writtenType = readReference(editorialContext).contentType;
            const auto = await bestOfThreeCaption({
              context: editorialContext,
              additionalInstruction: firstSetup.editorialPrimary ? EDITORIAL_PRIMARY_INSTRUCTION : undefined,
              trigger: profile.trigger || undefined,
              sourceText: sourceResult.text || content.sourceText || undefined,
              verifiedFacts: autoCaptionFacts,
              titleHint: autoCaptionFacts.title?.value,
              fallbackTitle: content.title || undefined,
              // The imported post (account, the video's source account, replies) and the content's origin.
              sourcePost: sourcePostFromMetadata(autoCaptionMetadataRows),
              contentOrigin: contentOriginFromMetadata(autoCaptionMetadataRows)?.origin ?? null,
              typePreset: (writtenType && captionRules.presets[writtenType]) || autoTypePreset,
              // Jenis karya with the workspace's edits (how music, game, … captions are written).
              kindPresets: captionRules.kinds,
              styleRules: captionRules.rules,
              // How the desk finished its last contents: titles and captions to write like.
              learned: await workspaceLearnedStyle(content.workspaceId, contentId).catch(() => null),
              useAI: true,
              profile,
              brandHashtag: workspaceHashtag(workspaceSlug),
              brandCategory: brand.category,
              brandTopic: brand.topic,
              aiConfig: {
                provider: aiConfig.provider,
                apiBase: aiConfig.apiBaseUrl,
                apiKey: aiConfig.apiKey,
                model: aiConfig.model,
                temperature: aiConfig.temperature,
                maxTokens: aiConfig.maxTokens,
                webSearch: aiConfig.webSearch,
                searchApiKey: aiConfig.searchApiKey,
                fallbackModel: aiConfig.fallbackModel,
              },
            }, captionStyle);
            const autoReport = auto.report;
            if (!autoReport.usedAI) {
              // AI not set up at all: nothing to retry; the caption panel says where to set it.
              if (autoReport.aiFailure === "unconfigured") {
                const { CAPTION_AI_UNCONFIGURED } = await import("./caption-generation");
                throw new Error(CAPTION_AI_UNCONFIGURED);
              }
              // No AI answer: no template caption is saved (it read like a real one, "karya ini: …").
              // A run queued 20 s later retries by itself and applies its best option; the editor
              // shows it in the caption panel meanwhile.
              const { queueFirstCaptionRetry } = await import("./caption-generation");
              await queueFirstCaptionRetry({ contentId, workspaceId: content.workspaceId, input: firstInput, failure: autoReport.aiFailure, status: autoReport.aiStatus });
              throw new Error(`AI belum menjawab (${autoReport.aiFailure ?? "tanpa jawaban"}); caption dicoba lagi otomatis.`);
            }
            const chosen = auto.variants[auto.chosenIndex];
            // Sentences the claim check could not back stay out of the caption (the option keeps them).
            generatedCaption = withoutUnverifiedClaims(chosen.caption, chosen.warnings);
            // The kind the texts point to (music, game, …) sets the design's second badge like Identitas
            // would, and is remembered as a guess for Konten's Karya filter.
            captionEntityType = autoReport.workKind?.id ?? autoReport.facts.entityType;
            if (autoReport.workKind?.source === "detected") await suggestWorkKind(contentId, autoReport.workKind.id).catch(() => false);
            const captionId = `cap_${Date.now()}_auto`;
            const generationId = autoReport.usedAI && auto.variants.length > 1 ? `capgen_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` : null;
            await db.insert(schema.captions).values({
              id: captionId,
              contentId,
              profileId: profileRow?.id ?? null,
              profileVersion: profileRow?.version ?? null,
              inputContext: editorialContext,
              structuredContent: generatedCaption,
              renderedContent: generatedCaption.renderedCaption,
              generationMetadata: {
                autoGenerated: true, provider: aiConfig.provider, model: auto.report.model ?? aiConfig.model,
                mode: autoReport.usedAI ? "ai" : "fallback",
                factsUsed: autoReport.facts,
                factWarnings: chosen.warnings,
                metadataProvenance: chosen.provenance,
                researchFacts: autoReport.researchFacts,
                research: autoReport.research,
                editorialFallback: autoReport.editorialFallback,
                webSources: autoReport.webGrounding?.sources,
                webQueries: autoReport.webGrounding?.queries,
                copyrightSuggestions: chosen.copyrightSuggestions,
                tags: autoReport.tags,
                category: autoReport.category,
                // The kind it was written as when Identitas did not say (the panel names it).
                workKind: autoReport.workKind ?? null,
                // Editorial bans: how often this option was written again and what was taken out.
                ...(chosen.editorial ? { editorial: chosen.editorial } : {}),
                // Which option of the three this is, and why it was kept (the panel shows both).
                ...(generationId ? {
                  generationId,
                  variant: { index: auto.chosenIndex, angle: chosen.angle, of: auto.variants.length },
                  autoPick: { reason: auto.pick.reason, byAI: auto.pick.usedAI },
                  style: captionStyle,
                  ...(firstSetup.mode ? { mode: firstSetup.mode } : {}),
                } : {}),
              },
              createdBy: "usr_auto",
              createdAt: new Date(),
            });
            if (generationId) {
              await db.insert(schema.captionGenerations).values({
                id: generationId,
                contentId,
                workspaceId: content.workspaceId,
                jobId: null,
                status: "chosen",
                stage: null,
                input: firstInput,
                variants: auto.variants as unknown as Record<string, any>[],
                report: {
                  usedAI: autoReport.usedAI, factsUsed: autoReport.facts, researchFacts: autoReport.researchFacts, research: autoReport.research,
                  editorialFallback: autoReport.editorialFallback, webSources: autoReport.webGrounding?.sources, webQueries: autoReport.webGrounding?.queries,
                  tags: autoReport.tags, category: autoReport.category, workKind: autoReport.workKind ?? null, provider: aiConfig.provider, model: autoReport.model ?? aiConfig.model,
                  profileId: profileRow?.id ?? null, profileVersion: profileRow?.version ?? null, disclaimer: profile.disclaimer ?? "",
                  autoPick: auto.pick,
                  ...(autoReport.editorial ? { editorial: autoReport.editorial } : {}),
                },
                chosenIndex: auto.chosenIndex,
                chosenCaptionId: captionId,
                createdBy: "usr_auto",
                // Explicit UTC times: the column default is MariaDB's now(), which is WIB.
                createdAt: new Date(),
                updatedAt: new Date(),
              }).catch((error) => console.warn("[JobWorker] Auto caption options not stored", error));
            }
            captionSucceeded = true;
          } catch (error: any) {
            captionError = error?.message || String(error);
            console.warn("[JobWorker] Auto caption generation failed", error);
          }
        }

        const primaryVideo = selectPrimaryVideo(assets);
        const sourceImages = assets.filter((asset) => asset.role === "source" && asset.type === "image").sort((a, b) => Number(a.metadata?.sourceOrder ?? 0) - Number(b.metadata?.sourceOrder ?? 0));
        const existingOutputs = await db
          .select()
          .from(schema.contentOutputs)
          .where(eq(schema.contentOutputs.contentId, contentId));
        let videoOutput = existingOutputs.find((output) => output.type === "video");
        // Outputs chosen on /content/new replace the default draft below.
        const hasRequestedOutputs = existingOutputs.some((output) => (output.config as any)?.requestedAtCreate);
        // Without a caption the headline stays empty ("Judul belum diisi" in the editor; Render waits
        // for it): a raw first line of the post or a sample headline used to be saved as if final.
        const fallbackHeadline = "";
        // The AI's title with the parts it made bold (the caption's own text is plain).
        const draftHeadline = designHeadline(generatedCaption);

        // Automatic drafts only use templates the workspace enabled (the bank model, 0017).
        const enabledTemplates = await enabledTemplateIds(content.workspaceId);
        if (primaryVideo && !videoOutput && !hasRequestedOutputs && enabledTemplates.has("tmpl_classic_white_reels")) {
          const existingTemplate = await db
            .select()
            .from(schema.templates)
            .where(eq(schema.templates.id, "tmpl_classic_white_reels"))
            .limit(1);
          if (existingTemplate.length === 0) {
            await db.insert(schema.templates).values({
              id: "tmpl_classic_white_reels",
              name: "Classic White (Reels)",
              slug: "classic-white",
              type: "video",
              version: 1,
              renderer: "remotion",
              defaultConfig: resolveTemplateConfig("classic-white"),
              schema: {},
              isActive: true,
            }).catch(() => {});
          }

          const [classicTemplate] = await db
            .select()
            .from(schema.templates)
            .where(eq(schema.templates.id, "tmpl_classic_white_reels"))
            .limit(1);
          // The content's workspace defaults over its brand's texts (the first workspace keeps exactly the defaults it had before workspaces).
          const classicDefaults = resolveTemplateConfig("classic-white", await workspaceTemplateDefaults(content.workspaceId, "tmpl_classic_white_reels"), undefined, brand);
          videoOutput = {
            id: `out_news_${Date.now()}`,
            contentId,
            type: "video",
            name: "Classic White Reel",
            status: "draft",
            templateId: "tmpl_classic_white_reels",
            templateVersion: classicTemplate?.version || 1,
            config: {
              ...classicDefaults,
              autoGenerated: true,
              aiSynced: captionSucceeded,
              aspectRatio: "9:16",
              layoutStyle: "classic-white",
              // Deterministic: the brand category + Anime/Film only from entityType.
              category: formatCaptionCategory(captionEntityType, undefined, brand.category),
              // The type's tagline: Berita keeps the brand's (e.g. "KABAR NEWS"), Reupload and Fan none.
              ...(autoTypePreset ? { taglineCopy: taglineForContentType(autoTypePreset, brand.tagline) } : {}),
              headline: draftHeadline || fallbackHeadline,
              subtitle: "",
              source: generatedCaption?.copyright?.[0] || (isVideoPlatform ? `Sumber: ${content.sourceType === "youtube" ? "YouTube" : content.sourceType === "tiktok" ? "TikTok" : "Facebook"}` : ""),
              mediaAssetId: primaryVideo.id,
            },
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          videoOutput.config = await contentEngine.withDefaultBrandKit(videoOutput as any, content.workspaceId);
          await db.insert(schema.contentOutputs).values(videoOutput as any);
        } else if (videoOutput && generatedCaption) {
          const config = (videoOutput.config || {}) as Record<string, any>;
          if (config.autoGenerated && !config.aiSynced) {
            await db
              .update(schema.contentOutputs)
              .set({
                config: {
                  ...config,
                  headline: draftHeadline || config.headline,
                  source: generatedCaption.copyright?.[0] || config.source,
                  ...(config.requestedAtCreate && config.layoutStyle === "classic-white" ? { category: formatCaptionCategory(captionEntityType, undefined, brand.category) } : {}),
                  aiSynced: true,
                },
                updatedAt: new Date(),
              })
              .where(eq(schema.contentOutputs.id, videoOutput.id));
          }
        }

        // Tweet outputs of an X link take the tweet itself (author, text, counts), not the AI headline.
        const isTweetOutput = (output: { templateId: string | null }) => imageDesignForTemplate(output.templateId || undefined) === "tweet-card";
        const tweetOutputs = existingOutputs.filter((output) => isTweetOutput(output) && !(output.config as any)?.tweetFilled);
        if (tweetOutputs.length && content.sourceUrl && parseTweetUrl(content.sourceUrl)) {
          await fillTweetOutputs(contentId, content.sourceUrl, tweetOutputs).catch((error) => console.warn("[JobWorker] Tweet card fill skipped:", error?.message || error));
        }
        const seededImageOutputs = existingOutputs.filter((output) => !isTweetOutput(output) && (output.templateId === "tmpl_news_new_images" || (output.type === "carousel" && (output.config as any)?.requestedAtCreate && (output.config as any)?.autoSeed)));
        for (const newsNewOutput of generatedCaption ? seededImageOutputs : []) {
          const isNewsNew = newsNewOutput.templateId === "tmpl_news_new_images";
          const config = (newsNewOutput.config || {}) as Record<string, any>;
          if (config.autoGenerated && !config.aiSynced) {
            const [slide] = await db
              .select()
              .from(schema.carouselSlides)
              .where(eq(schema.carouselSlides.outputId, newsNewOutput.id))
              .orderBy(schema.carouselSlides.position)
              .limit(1);
            if (slide) {
              const current = (slide.content || {}) as Record<string, any>;
              const seed = (config.autoSeed || {}) as Record<string, any>;
              const suggested = {
                badge: generatedCaption.metadata?.title || seed.badge || brand.tagline,
                title: draftHeadline || seed.title || current.title,
                subtitle: generatedCaption.hook || seed.subtitle || current.subtitle,
                source: generatedCaption.copyright?.[0] || seed.source || "",
              };
              const nextContent = { ...current };
              // Cahaya and Arcade covers without a credit line (Berita Kaca's companion fact, Tahukah Kamu)
              // take the title only; a quote and a memorial's name are never the AI's headline.
              const layout = familyTemplate(newsNewOutput.templateId)?.layout;
              const keys: Array<"badge" | "title" | "subtitle" | "source"> = isNewsNew ? ["badge", "title", "subtitle", "source"]
                : layout === "kutipan" || layout === "duka" ? [] : familyTakesCredit(newsNewOutput.templateId, "cover") ? ["title", "source"] : ["title"];
              for (const key of keys) {
                if (current[key] === seed[key]) nextContent[key] = suggested[key];
              }
              await db.update(schema.carouselSlides).set({ content: nextContent, updatedAt: new Date() }).where(eq(schema.carouselSlides.id, slide.id));
            }
            await db.update(schema.contentOutputs).set({ config: { ...config, aiSynced: true }, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, newsNewOutput.id));
          }
        }

        // Video contents get representative frames so carousels/single images made from them
        // (now or later via "Tambah output") start with pictures instead of empty slots. A video made
        // from the content's own photos has nothing they lack (photo-reel.ts).
        if (primaryVideo && !(primaryVideo.metadata as any)?.fromPhotos) {
          try {
            const frameIds = await ensureVideoFrames(contentId, primaryVideo);
            if (frameIds.length) {
              for (const output of existingOutputs.filter((item) => item.type === "carousel")) {
                await contentEngine.fillImageSlotsFromFrames(output.id);
              }
            }
          } catch (error: any) {
            console.warn("[JobWorker] Video frame extraction skipped:", error?.message || error);
          }
        }

        if (!primaryVideo && sourceImages.length > 0 && !hasRequestedOutputs && enabledTemplates.has("tmpl_classic_white_images") && !existingOutputs.some((output) => Boolean(imageDesignForTemplate(output.templateId || "")))) {
          await db.insert(schema.templates).values({
            id: "tmpl_classic_white_images",
            name: "Classic White (Images)",
            slug: "classic-white-images",
            type: "carousel",
            version: 1,
            renderer: "html",
            defaultConfig: resolveTemplateConfig("classic-white-images"),
            schema: { slideTypes: ["cover", "textImage"] },
            isActive: true,
          }).catch(() => {});
          const imageOutputId = `out_image_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const imageMode = sourceImages.length > 1 ? "carousel" : "single";
          const variantId = "classic";
          await db.insert(schema.contentOutputs).values({
            id: imageOutputId,
            contentId,
            type: "carousel",
            name: imageMode === "single" ? "Gambar Tunggal — Classic White" : "Carousel — Classic White",
            status: "draft",
            templateId: "tmpl_classic_white_images",
            templateVersion: 1,
            config: await contentEngine.withDefaultBrandKit({ type: "carousel", templateId: "tmpl_classic_white_images", config: { imageMode, variantId, sourceAssetIds: sourceImages.map((asset) => asset.id), autoGenerated: true, aiSynced: captionSucceeded, aspectRatio: "4:5" } }, content.workspaceId),
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          const slideCount = sourceImages.length;
          for (let index = 0; index < slideCount; index++) {
            const asset = sourceImages[index];
            await db.insert(schema.carouselSlides).values({
              id: `sld_${Date.now()}_${index + 1}_${Math.random().toString(36).slice(2, 5)}`,
              outputId: imageOutputId,
              position: index + 1,
              templateSlideType: index === 0 ? "cover" : "textImage",
              content: index === 0
                ? { badge: "BERITA", title: draftHeadline || fallbackHeadline, image: asset.id, source: generatedCaption?.copyright?.[0] || "" }
                : { badge: "BERITA", heading: draftHeadline || fallbackHeadline, body: content.context || content.sourceText || "", image: asset.id, source: generatedCaption?.copyright?.[0] || "" },
              styleOverrides: { variantId },
              createdAt: new Date(),
              updatedAt: new Date(),
            });
          }
        }

        await db
          .update(schema.contents)
          .set({
            // The AI headline names the content unless a person renamed it (0045); then the first output's headline wins.
            ...aiTitleUpdate(content, generatedCaption?.headline),
            contentStatus: getContentCompletionStatus({
              hasVideo: Boolean(primaryVideo),
              hasImage: sourceImages.length > 0,
              captionSucceeded: captionSucceeded || captionDeferred,
            }),
            updatedAt: new Date(),
          })
          .where(eq(schema.contents.id, contentId));

        await syncContentTitle(contentId).catch((error) => console.warn("[worker] title not synced:", error?.message || error));

        await db.insert(schema.auditLogs).values({
          id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          eventType: captionSucceeded || captionDeferred ? "content.prepared" : "content.caption_failed",
          entityType: "content",
          entityId: contentId,
          actorId: "system",
          details: { hasVideo: Boolean(primaryVideo), captionError, ...(captionDeferred ? { captionDeferred: true } : {}) },
          // DB default is the server time (WIB); timestamps are UTC (drizzle).
          createdAt: new Date(),
        });
        break;
      }

      case JobType.CAROUSEL_RENDER: {
        const { outputId } = payload;
        await renderCarousel(outputId);
        break;
      }

      case JobType.VIDEO_RENDER: {
        const { outputId } = payload;
        await renderVideo(outputId);
        break;
      }

      case JobType.METADATA_RESOLVE: {
        const { contentId, query } = payload;
        const meta = await metadataResolver.resolve(query);
        if (!meta) break;

        const rows = [
          meta.studio
            ? { id: `cmd_${Date.now()}_studio`, contentId, category: "production", key: "studio", value: meta.studio, confidence: meta.confidence, sourceName: meta.source, sourceUrl: meta.sourceUrl ?? null }
            : null,
          meta.release
            ? { id: `cmd_${Date.now()}_release`, contentId, category: "production", key: "release_date", value: meta.release, confidence: meta.confidence, sourceName: meta.source, sourceUrl: meta.sourceUrl ?? null }
            : null,
          meta.copyright.length
            ? { id: `cmd_${Date.now()}_copyright`, contentId, category: "legal", key: "copyright", value: meta.copyright.join(" | "), confidence: meta.confidence, sourceName: meta.source, sourceUrl: meta.sourceUrl ?? null }
            : null,
        ].filter((r): r is NonNullable<typeof r> => r !== null);

        if (rows.length) await db.insert(schema.contentMetadata).values(rows);
        break;
      }

      case JobType.CAPTION_GENERATE: {
        // The editor's "Buat 3 pilihan": options into caption_generations, polled by the editor.
        if (typeof payload.generationId === "string" && payload.generationId) {
          const { runCaptionGeneration, defaultCaptionGenerationDeps } = await import("./caption-generation");
          await runCaptionGeneration(payload.generationId, defaultCaptionGenerationDeps());
          break;
        }
        const { contentId, context, trigger, customNotes, additionalInstruction, verifiedFacts } = payload;
        const aiConfig = await getAiConfig();
        const [captionContent] = await db.select({ workspaceId: schema.contents.workspaceId, slug: schema.workspaces.slug }).from(schema.contents)
          .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.contents.workspaceId)).where(eq(schema.contents.id, contentId)).limit(1);
        // The content's workspace caption style and brand; provider settings stay global.
        const { profile: captionProfile, profileRow: captionProfileRow } = await workspaceCaptionProfile(captionContent?.workspaceId);
        const captionBrand = await workspaceBrand(captionContent?.workspaceId);
        const storedRows = await db
          .select()
          .from(schema.contentMetadata)
          .where(eq(schema.contentMetadata.contentId, contentId));
        const storedFacts = factsFromMetadataRows(storedRows);
        const [contentRow] = await db
          .select({ title: schema.contents.title, titleLocked: schema.contents.titleLocked })
          .from(schema.contents)
          .where(eq(schema.contents.id, contentId))
          .limit(1);
        // Same inputs as "Buat 3 pilihan": the imported post, Tipe konten, the workspace's style
        // rules (approved examples, editorial bans, franchise copyright).
        const legacyRules = await workspaceCaptionRules(captionContent?.workspaceId);
        const legacyType = contentTypeFromMetadata(storedRows);
        const report = await captionEngine.generateDetailed({
          context,
          trigger,
          customNotes: customNotes || additionalInstruction,
          verifiedFacts: verifiedFacts ? { ...storedFacts, ...verifiedFacts } : storedFacts,
          titleHint: verifiedFacts?.title?.value ?? storedFacts.title?.value,
          fallbackTitle: contentRow?.title || undefined,
          sourcePost: sourcePostFromMetadata(storedRows),
          contentOrigin: contentOriginFromMetadata(storedRows)?.origin ?? null,
          typePreset: legacyType ? legacyRules.presets[legacyType] : null,
          styleRules: legacyRules.rules,
          profile: captionProfile,
          brandHashtag: workspaceHashtag(captionContent?.slug),
          brandCategory: captionBrand.category,
          brandTopic: captionBrand.topic,
          aiConfig: {
            provider: aiConfig.provider,
            apiBase: aiConfig.apiBaseUrl,
            apiKey: aiConfig.apiKey,
            model: aiConfig.model,
            temperature: aiConfig.temperature,
            maxTokens: aiConfig.maxTokens,
            webSearch: aiConfig.webSearch,
            searchApiKey: aiConfig.searchApiKey,
            fallbackModel: aiConfig.fallbackModel,
          },
        });
        // Never a template caption as if written ("karya ini: …"): no AI answer, nothing saved.
        if (!report.usedAI) throw new Error("AI tidak menjawab; caption tidak disimpan.");
        const captionResult = report.caption;
        // Editorial fallback copyright (e.g. "© Production Committee") must not overwrite a design's source.
        const syncableCopyright =
          report.provenance.copyright.status === "verified" || report.provenance.copyright.status === "grounded_source"
            ? captionResult.copyright?.[0]
            : undefined;

        await db.insert(schema.captions).values({
          id: `cap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          contentId,
          profileId: captionProfileRow?.id ?? null,
          profileVersion: captionProfileRow?.version ?? null,
          inputContext: context,
          structuredContent: captionResult,
          renderedContent: captionResult.renderedCaption,
          generationMetadata: {
            confidence: 0.95,
            hashtagsCount: captionResult.hashtags.length,
            provider: aiConfig.provider,
            model: aiConfig.model,
            mode: report.usedAI ? "ai" : "fallback",
            factsUsed: report.facts,
            factWarnings: report.warnings,
            metadataProvenance: report.provenance,
            researchFacts: report.researchFacts,
            research: report.research,
            editorialFallback: report.editorialFallback,
            tags: report.tags,
            category: report.category,
            ...(report.editorial ? { editorial: report.editorial } : {}),
          },
        });
        const outputs = await db
          .select()
          .from(schema.contentOutputs)
          .where(eq(schema.contentOutputs.contentId, contentId));

        // Auto-sync the AI headline and copyright to outputs that still show a placeholder.
        if (captionResult.headline) {
          for (const out of outputs) {
            await db
              .update(schema.contentOutputs)
              .set({
                config: captionSyncedConfig(out.config as Record<string, any>, { headline: captionResult.headline, copyright: syncableCopyright }),
                updatedAt: new Date(),
              })
              .where(eq(schema.contentOutputs.id, out.id))
              .catch(() => {});
          }
        }

        await db
          .update(schema.contents)
          .set({
            ...aiTitleUpdate(contentRow ?? {}, captionResult.headline),
            contentStatus: outputs.some((output) => output.type === "video")
              ? ContentStatus.EDITING
              : ContentStatus.CAPTION_READY,
            updatedAt: new Date(),
          })
          .where(eq(schema.contents.id, contentId));
        // The first output's headline (after the sync above) is the content's name.
        await syncContentTitle(contentId).catch((error) => console.warn("[worker] title not synced:", error?.message || error));
        break;
      }

      case JobType.SOURCE_MONITOR_POLL: {
        await runSourceMonitorPoll(createSourceMonitorPollDeps());
        break;
      }

      case JobType.WEEKLY_RELEASES_POLL: {
        await runWeeklyReleasesPoll(createWeeklyReleaseDeps());
        break;
      }

      case JobType.WEEKLY_RELEASES_CREATE: {
        // "Buat sekarang": the outcome is stored on the week's run row; the page reads it from there.
        const outcome = await runWeeklyRelease({ workspaceId: String(payload.workspaceId || ""), weekKey: String(payload.weekKey || ""), startedBy: "manual" }, createWeeklyReleaseDeps());
        console.log(`[WeeklyReleases] ${payload.workspaceId} ${payload.weekKey} (Buat sekarang): ${outcome.status}`);
        break;
      }

      case JobType.MEDIA_FRAMES: {
        // Frames for a video content processed before frame extraction existed.
        const contentId = String(payload.contentId || "");
        const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId));
        const video = selectPrimaryVideo(assets);
        if (video && (await ensureVideoFrames(contentId, video)).length) {
          const outputs = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));
          for (const output of outputs.filter((item) => item.type === "carousel")) await contentEngine.fillImageSlotsFromFrames(output.id);
        }
        break;
      }

      case JobType.CONTENT_REGENERATE: {
        // Buat ulang: a content's removed files fetched again and its rendered outputs rendered again (regenerate.ts).
        const contentId = String(payload.contentId || "");
        const [row] = await db.select().from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
        if (!row) throw new Error(`Content ${contentId} not found`);
        const isVideoPlatform = ["youtube", "tiktok", "facebook"].includes(row.sourceType);
        const asFiles = (media: any[]): DownloadedFile[] => media.map((item: any) => ({ filePath: item.filePath, filename: item.filename, type: item.type, contentType: item.contentType, width: item.width, height: item.height, duration: item.duration, size: item.size, metadata: item.metadata }));
        const result = await regenerateContent(contentId, {
          content: async () => row,
          assets: async (id) => (await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, id)).orderBy(schema.mediaAssets.createdAt)) as any,
          downloadLink: async (url) => {
            if (isVideoPlatform) {
              const video = await mediaProcessingService.downloadVideoFileFromUrl(url);
              return { files: asFiles(video.media || []), cleanup: async () => { await video.cleanup(); } };
            }
            if (/twitter\.com|x\.com/i.test(url)) {
              const post = await mediaProcessingService.downloadMediaFilesFromX(url);
              return { files: asFiles(post.media || []), cleanup: async () => { await post.cleanup(); } };
            }
            const found = await sourceAdapters.resolve(url).fetch(url);
            const files: DownloadedFile[] = [];
            const cleanups: Array<() => Promise<void>> = [];
            try {
              for (const media of found.media || []) {
                const file = await mediaProcessingService.downloadRemoteMediaFile(media.url);
                cleanups.push(() => file.cleanup());
                const probed = await mediaProcessingService.probeMedia(file.filePath, media.type === "video" ? "mp4" : "jpg");
                files.push({ filePath: file.filePath, filename: file.filename, type: media.type, contentType: file.contentType, width: probed.width ?? media.width ?? null, height: probed.height ?? media.height ?? null, duration: probed.duration ?? null, size: file.size, metadata: { provider: "source-adapter", sourceUrl: media.url, probe: probed } });
              }
            } catch (error) {
              await Promise.all(cleanups.map((cleanup) => cleanup()));
              throw error;
            }
            return { files, cleanup: async () => { await Promise.all(cleanups.map((cleanup) => cleanup())); } };
          },
          downloadUrl: async (url) => {
            const file = await mediaProcessingService.downloadRemoteMediaFile(url);
            try {
              const video = String(file.contentType || "").startsWith("video/");
              const probed = await mediaProcessingService.probeMedia(file.filePath, video ? "mp4" : "jpg");
              return { files: [{ filePath: file.filePath, filename: file.filename, type: video ? "video" : "image", contentType: file.contentType, width: probed.width ?? null, height: probed.height ?? null, duration: probed.duration ?? null, size: file.size }], cleanup: () => file.cleanup() };
            } catch (error) {
              await file.cleanup();
              throw error;
            }
          },
          downloadVideo: async (url) => {
            const video = await mediaProcessingService.downloadVideoFileFromUrl(url);
            return { files: asFiles(video.media || []), cleanup: async () => { await video.cleanup(); } };
          },
          libraryKey: async (id) => (await db.select({ storageKey: schema.workspaceAssets.storageKey }).from(schema.workspaceAssets).where(eq(schema.workspaceAssets.id, id)).limit(1))[0]?.storageKey ?? null,
          putFile: async (key, filePath, contentType) => { await storage.putFile(key, filePath, contentType); },
          copy: (from, to) => storage.copy(from, to),
          checksum: (filePath) => sha256File(filePath),
          updateAsset: async (id, fields) => { await db.update(schema.mediaAssets).set(fields as any).where(eq(schema.mediaAssets.id, id)); },
          deleteAssets: async (ids) => { if (ids.length) await db.delete(schema.mediaAssets).where(inArray(schema.mediaAssets.id, ids)); },
          makeFrames: async (id) => {
            const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, id));
            const video = selectPrimaryVideo(assets);
            if (!video) return [];
            const ids = await ensureVideoFrames(id, video);
            return ids.length ? await db.select({ id: schema.mediaAssets.id, storageKey: schema.mediaAssets.storageKey }).from(schema.mediaAssets).where(inArray(schema.mediaAssets.id, ids)) : [];
          },
          renameAssetIds: async (id, rename) => {
            const swap = (value: unknown) => { let text = JSON.stringify(value ?? null); for (const [from, to] of rename) text = text.split(JSON.stringify(from)).join(JSON.stringify(to)); return JSON.parse(text); };
            const outputs = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, id));
            for (const output of outputs) {
              await db.update(schema.contentOutputs).set({ config: swap(output.config) }).where(eq(schema.contentOutputs.id, output.id));
              const slides = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id));
              for (const slide of slides) await db.update(schema.carouselSlides).set({ content: swap(slide.content) }).where(eq(schema.carouselSlides.id, slide.id));
            }
          },
          render: async (outputId) => {
            const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId)).limit(1);
            if (!output || output.contentId !== contentId || output.status === "rendering") return false;
            const video = output.type === "video";
            if (!video && process.env.IMAGE_RENDER_EXECUTOR !== "server") return false;
            await db.update(schema.contentOutputs).set({ status: "rendering", updatedAt: new Date() }).where(eq(schema.contentOutputs.id, outputId));
            await contentEngine.enqueueJob(video ? JobType.VIDEO_RENDER : JobType.CAROUSEL_RENDER, { outputId, requestedBy: payload.requestedBy || "system" });
            return true;
          },
          finish: async (id, lost) => {
            await db.update(schema.contents).set({ mediaPurgedAt: null, mediaPurgedBy: null, mediaPurge: lost.length ? { outputs: [], lost } : null, updatedAt: new Date() }).where(eq(schema.contents.id, id));
          },
        });
        await contentEngine.logAudit("content.regenerated", "content", contentId, payload.requestedBy || "system", { ...result });
        console.log(`[JobWorker] Regenerated ${contentId}: ${result.restored.length} files back, ${result.lost.length} lost, ${result.frames} frames, ${result.renders} renders queued.`);
        break;
      }

      case JobType.MEDIA_IMPORT: {
        const { assetId, created } = await importLinkedMedia(payload as any, {
          download: (url) => mediaProcessingService.downloadVideoFileFromUrl(url),
          putFile: (key, filePath, contentType) => storage.putFile(key, filePath, contentType),
          contentExists: async (id) => (await db.select({ id: schema.contents.id }).from(schema.contents).where(eq(schema.contents.id, id)).limit(1)).length > 0,
          assetExists: async (id) => (await db.select({ id: schema.mediaAssets.id }).from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id)).limit(1)).length > 0,
          insertAsset: async (asset) => { await db.insert(schema.mediaAssets).values(asset as any); },
        });
        console.log(`[JobWorker] Linked media ${assetId} ${created ? "imported" : "already present"}.`);
        break;
      }
      case JobType.MEDIA_SLIM: {
        const { slimSourceVideo } = await import("./slim-video");
        const result = await slimSourceVideo(String(payload.assetId || ""));
        // A render of the content is running: try again in ten minutes.
        if (result === "retry") await contentEngine.enqueueJob(JobType.MEDIA_SLIM, payload, new Date(Date.now() + 10 * 60_000));
        else console.log(`[JobWorker] Slim ${payload.assetId}: ${result ? result.status : "not a source video"}.`);
        break;
      }
      case JobType.MEDIA_JOIN: {
        const [{ joinVideos }, { defaultJoinDeps }] = await Promise.all([import("@ngomten/video-renderer/src/join-videos"), import("./join-videos")]);
        const { assetId, created } = await joinVideos(payload as any, defaultJoinDeps(storage));
        console.log(`[JobWorker] Joined video ${assetId} ${created ? "made" : "already present"}.`);
        break;
      }
      case JobType.LYRICS_RESOLVE: {
        await runLyricsResolveJob(payload as any);
        break;
      }

      case JobType.MEDIA_TRANSCRIBE: {
        const { handleMediaTranscribe, createTranscribeDeps } = await import("./transcribe");
        await handleMediaTranscribe(payload as any, await createTranscribeDeps());
        break;
      }

      case JobType.PUBLICATION_INSTAGRAM:
      case JobType.PUBLICATION_FACEBOOK:
      case JobType.PUBLICATION_TIKTOK: {
        // publishTarget never throws for an expected outcome (no generic retry of a publish).
        const { publishTarget, createSocialDeps } = await import("./social");
        const outcome = await publishTarget(payload as any, createSocialDeps()).catch(async (error) => {
          console.error("[JobWorker] Social publish crashed:", error?.name || "Error");
          if (typeof payload.publicationId === "string") {
            await db.update(schema.publications).set({ status: "needs_action", error: "Terjadi kesalahan tak terduga saat mengunggah. Cek profil sebelum mencoba lagi.", updatedAt: new Date() })
              .where(and(eq(schema.publications.id, payload.publicationId), inArray(schema.publications.status, ["processing", "queued"])));
          }
          return "crashed";
        });
        console.log(`[JobWorker] Social publish ${payload.publicationId}: ${outcome}`);
        break;
      }

      default:
        console.warn(`[JobWorker] Unrecognized job type: ${jobType}`);
    }
  }
}

const pollMs = parseInt(process.env.WORKER_POLL_INTERVAL_MS || "2000", 10);
const lanes = workerLanes(process.env.WORKER_MEDIA_LANE !== "0", process.env.WORKER_RENDER_LANE !== "0");
export const jobWorkers = lanes.map((lane) => new JobWorker(pollMs, lane));
/** Main-lane worker (kept for callers that expect a single worker). */
export const jobWorker = jobWorkers[0];

// If executed directly as script, start polling
if (import.meta.main) {
  const stop = () => jobWorkers.forEach((worker) => worker.stop());
  // SIGTERM/SIGINT on the server; SIGINT/SIGBREAK on Windows (the desktop launcher), which has no SIGTERM.
  for (const signal of STOP_SIGNALS) process.once(signal, stop);
  // Jobs a previous worker process left "running" (it is the only worker): requeue them, except a
  // publish that may already be online (see recoverInterruptedJobs).
  const startedAt = new Date();
  import("./social").then(({ recoverInterruptedJobs }) => recoverInterruptedJobs(startedAt))
    .then((recovered) => { if (recovered) console.log(`[JobWorker] Recovered ${recovered} interrupted job(s).`); })
    .catch((error) => console.warn("[JobWorker] Interrupted job recovery skipped:", error?.message || error))
    .then(() => Promise.all(jobWorkers.map((worker) => worker.start()))).catch((err) => {
    console.error("Worker fatal error:", err);
    process.exitCode = 1;
    stop();
  }).finally(async () => {
    for (const signal of STOP_SIGNALS) process.removeListener(signal, stop);
    await closeRenderBrowser();
    await poolConnection.end();
  });
}
