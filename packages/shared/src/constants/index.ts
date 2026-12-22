export const ContentType = {
  VIDEO: "video",
  CAROUSEL: "carousel",
  STATIC_IMAGE: "static_image",
  STORY: "story",
  THREAD: "thread",
} as const;

export type ContentTypeValue = (typeof ContentType)[keyof typeof ContentType];

export const ContentStatus = {
  DRAFT: "draft",
  INGESTING: "ingesting",
  INGESTED: "ingested",
  PREPARING: "preparing",
  EDITING: "editing",
  READY_FOR_RENDER: "ready_for_render",
  RENDERING: "rendering",
  RENDERED: "rendered",
  CAPTION_READY: "caption_ready",
  READY_FOR_REVIEW: "ready_for_review",
  APPROVED: "approved",
  PUBLISHING: "publishing",
  PUBLISHED: "published",
  // Error states
  INGEST_FAILED: "ingest_failed",
  PROCESSING_FAILED: "processing_failed",
  RENDER_FAILED: "render_failed",
  CAPTION_FAILED: "caption_failed",
  PUBLISH_FAILED: "publish_failed",
} as const;

export type ContentStatusValue = (typeof ContentStatus)[keyof typeof ContentStatus];

export const OutputStatus = {
  DRAFT: "draft",
  READY: "ready",
  RENDERING: "rendering",
  RENDERED: "rendered",
  FAILED: "failed",
} as const;

export type OutputStatusValue = (typeof OutputStatus)[keyof typeof OutputStatus];

export const MediaRole = {
  SOURCE: "source",
  NORMALIZED: "normalized",
  RENDER: "render",
  THUMBNAIL: "thumbnail",
  CAROUSEL_SLIDE: "carousel_slide",
  UPLOADED_ASSET: "uploaded_asset",
  LOGO: "logo",
  BACKGROUND: "background",
} as const;

export type MediaRoleValue = (typeof MediaRole)[keyof typeof MediaRole];

export const MediaType = {
  IMAGE: "image",
  VIDEO: "video",
  AUDIO: "audio",
  DOCUMENT: "document",
} as const;

export type MediaTypeValue = (typeof MediaType)[keyof typeof MediaType];

export const Platform = {
  INSTAGRAM: "instagram",
  FACEBOOK: "facebook",
  TIKTOK: "tiktok",
  X: "x",
} as const;

export type PlatformValue = (typeof Platform)[keyof typeof Platform];

export const JobType = {
  CONTENT_PROCESS: "content.process",
  MEDIA_DOWNLOAD: "media.download",
  MEDIA_NORMALIZE: "media.normalize",
  VIDEO_RENDER: "video.render",
  CAROUSEL_RENDER: "carousel.render",
  CAPTION_GENERATE: "caption.generate",
  METADATA_RESOLVE: "metadata.resolve",
  MEDIA_TRANSCRIBE: "media.transcribe",
  MEDIA_FRAMES: "media.frames",
  LYRICS_RESOLVE: "lyrics.resolve",
  /** One more video for a content from a link (Reels Compare's media B). */
  MEDIA_IMPORT: "media.import",
  /** "Perkecil ke 720p": an old source video replaced by a lighter copy (Aset → Video sumber besar). */
  MEDIA_SLIM: "media.slim",
  /** Several source videos of a content joined into one (Gabung video). */
  MEDIA_JOIN: "media.join",
  /** Buat ulang: a content whose files were removed (Hapus file) fetched again from its link and rendered again. */
  CONTENT_REGENERATE: "content.regenerate",
  SOURCE_MONITOR_POLL: "source-monitor.poll",
  /** Bedah: read a content's source article, check it on the web, fill its pages and its brief. */
  CONTENT_BEDAH: "content.bedah",
  /** Rilis minggu ini: a self-rescheduling job that runs the workspaces whose weekly time has come. */
  WEEKLY_RELEASES_POLL: "weekly-releases.poll",
  /** Rilis minggu ini for one workspace and week ("Buat sekarang", payload { workspaceId, weekKey }). */
  WEEKLY_RELEASES_CREATE: "weekly-releases.create",
  PUBLICATION_INSTAGRAM: "publication.instagram",
  PUBLICATION_FACEBOOK: "publication.facebook",
  PUBLICATION_TIKTOK: "publication.tiktok",
} as const;

export type JobTypeValue = (typeof JobType)[keyof typeof JobType];

export const JobStatus = {
  PENDING: "pending",
  LOCKED: "locked",
  RUNNING: "running",
  COMPLETED: "completed",
  FAILED: "failed",
} as const;

export type JobStatusValue = (typeof JobStatus)[keyof typeof JobStatus];

export const PublicationStatus = {
  SCHEDULED: "scheduled",
  PENDING: "pending",
  PUBLISHING: "publishing",
  PUBLISHED: "published",
  FAILED: "failed",
} as const;

export type PublicationStatusValue = (typeof PublicationStatus)[keyof typeof PublicationStatus];

export const CarouselPreset = {
  PORTRAIT: {
    name: "Instagram Portrait",
    width: 1080,
    height: 1350,
  },
  SQUARE: {
    name: "Instagram Square",
    width: 1080,
    height: 1080,
  },
} as const;
