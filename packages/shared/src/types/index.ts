import type {
  ContentTypeValue,
  ContentStatusValue,
  OutputStatusValue,
  MediaRoleValue,
  MediaTypeValue,
  PlatformValue,
  JobTypeValue,
  JobStatusValue,
  PublicationStatusValue,
} from "../constants";

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Content {
  id: string;
  sourceKey: string;
  title: string;
  sourceType: string;
  sourceUrl?: string | null;
  sourceExternalId?: string | null;
  sourceText?: string | null;
  context?: string | null;
  contentStatus: ContentStatusValue;
  createdBy?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ContentOutput {
  id: string;
  contentId: string;
  type: ContentTypeValue;
  name: string;
  status: OutputStatusValue;
  templateId?: string | null;
  templateVersion?: number | null;
  config: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface MediaAsset {
  id: string;
  contentId: string;
  outputId?: string | null;
  role: MediaRoleValue;
  type: MediaTypeValue;
  mimeType: string;
  storageKey: string;
  originalFilename?: string | null;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  metadata?: Record<string, unknown> | null;
  createdAt: Date;
}

export interface Template {
  id: string;
  name: string;
  slug: string;
  type: string; // 'carousel' | 'video'
  version: number;
  renderer: string; // 'html' | 'remotion'
  defaultConfig: Record<string, unknown>;
  schema: Record<string, unknown>;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CarouselSlide {
  id: string;
  outputId: string;
  position: number;
  templateSlideType: string; // 'cover' | 'textImage' | 'quote' | 'closing'
  content: Record<string, unknown>;
  styleOverrides?: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Render {
  id: string;
  outputId: string;
  type: string;
  templateId?: string | null;
  templateVersion?: number | null;
  input: Record<string, unknown>;
  status: string; // 'pending' | 'rendering' | 'completed' | 'failed'
  startedAt?: Date | null;
  completedAt?: Date | null;
  error?: string | null;
  createdAt: Date;
}

export interface CaptionProfile {
  id: string;
  name: string;
  slug: string;
  trigger: string;
  description?: string | null;
  language: string;
  systemPrompt: string;
  formatInstruction: string;
  styleInstruction: string;
  footerInstruction: string;
  /** Closing line kept on every caption; null = none. */
  disclaimer?: string | null;
  version: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Caption {
  id: string;
  contentId: string;
  profileId?: string | null;
  profileVersion?: number | null;
  inputContext?: string | null;
  structuredContent: StructuredCaption | Record<string, unknown>;
  renderedContent: string;
  generationMetadata?: Record<string, unknown> | null;
  createdBy?: string | null;
  createdAt: Date;
}

export interface ContentMetadata {
  id: string;
  contentId: string;
  category: string;
  key: string;
  value: string;
  sourceName?: string | null;
  sourceUrl?: string | null;
  confidence?: number | null;
  verifiedAt?: Date | null;
  createdAt: Date;
}

export interface SocialAccount {
  id: string;
  platform: PlatformValue;
  displayName: string;
  externalAccountId: string;
  credentialData: string; // encrypted
  credentialExpiresAt?: Date | null;
  metadata?: Record<string, unknown> | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Publication {
  id: string;
  contentId: string;
  outputId: string;
  captionId?: string | null;
  socialAccountId: string;
  platform: PlatformValue;
  status: PublicationStatusValue;
  scheduledAt?: Date | null;
  publishedAt?: Date | null;
  externalPostId?: string | null;
  settings?: Record<string, unknown> | null;
  responseMetadata?: Record<string, unknown> | null;
  error?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Approval {
  id: string;
  contentId: string;
  outputId?: string | null;
  captionId?: string | null;
  approvedBy: string;
  approvedAt: Date;
  createdAt: Date;
}

export interface Job {
  id: string;
  type: JobTypeValue;
  status: JobStatusValue;
  payload: Record<string, unknown>;
  attempt: number;
  maxAttempt: number;
  scheduledAt: Date;
  lockedAt?: Date | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  error?: string | null;
  createdAt: Date;
}

export interface AuditLog {
  id: string;
  eventType: string;
  entityType: string;
  entityId: string;
  actorId?: string | null;
  details?: Record<string, unknown> | null;
  createdAt: Date;
}

// Source adapter types
export interface SourceMedia {
  url: string;
  type: MediaTypeValue;
  originalFilename?: string;
  width?: number;
  height?: number;
  duration?: number;
  mimeType?: string;
}

export interface SourceResult {
  platform: string;
  externalId?: string;
  url?: string;
  author?: {
    name?: string;
    username?: string;
  };
  text?: string;
  media: SourceMedia[];
  metadata?: Record<string, unknown>;
}

// Caption engine structured types
export interface StructuredCaptionMetadata {
  title?: string;
  studio?: string;
  genreStatus?: string;
  release?: string;
}

export interface StructuredCaption {
  headline: string;
  /** The same title with its bold parts (**…**), for the design; absent when it has none (caption-engine/headline-marks.ts). */
  headlineMarked?: string;
  hook: string;
  body: string;
  metadata: StructuredCaptionMetadata;
  engagement: string;
  copyright: string[];
  disclaimer: string;
  hashtags: string[];
  renderedCaption: string;
}

export interface CaptionAiConfig {
  provider?: string;
  apiBase?: string;
  apiKey?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** Use Google Search grounding when the model supports it (Gemini). Defaults to on. */
  webSearch?: boolean;
  /** Tavily key: search Tavily directly instead of the proxy's `/v1/search`. */
  searchApiKey?: string;
  /** Tried once when `model` is busy (429/503/529); see postChatCompletion. */
  fallbackModel?: string;
}

export interface CaptionGenerationInput {
  trigger?: string;
  sourceText?: string;
  context?: string;
  contentType?: string;
  profileId?: string;
  additionalInstruction?: string;
  customNotes?: string;
  /** The content's workspace caption profile (prompt, instructions, disclaimer, language). */
  profile?: {
    systemPrompt: string; formatInstruction?: string | null; styleInstruction?: string | null; footerInstruction?: string | null;
    disclaimer?: string | null; trigger?: string | null; language?: string | null;
  };
  /** The workspace's own hashtag (e.g. "#kabarin"), used to fill up to 5 hashtags. */
  brandHashtag?: string;
  /** The workspace brand's category, the first caption tag (e.g. "Info Kultur"). */
  brandCategory?: string;
  /** The workspace's topic (Brand → Topik konten): who the fact check and the judge write as. */
  brandTopic?: string;
  useAI?: boolean;
  aiConfig?: CaptionAiConfig;
  /** Facts supplied by caller (manual UI + verified content_metadata). Highest priority. */
  verifiedFacts?: VerifiedFacts;
  /** Explicit work title for KB/Jikan lookup. Never derived from free-form context. */
  titleHint?: string;
  /** Title from user input/query (e.g. content title). Used only for KB/Jikan/web lookup and the
   *  explicit editorial fallback; never treated as a verified fact. */
  fallbackTitle?: string;
  /** The imported post (X): its account, the video's source account, a community note and replies (source-post.ts). */
  sourcePost?: import("../source-post").SourcePost | null;
  /** Resmi, fan made, AI-generated or tidak jelas: AI and fan content must be named so in the headline and hook. */
  contentOrigin?: import("../source-post").ContentOrigin | null;
  /** Tipe konten (caption-engine/content-types.ts): the headline pattern and caption rules of Berita / Reupload / Fan–AI. */
  typePreset?: { id: string; label: string; headline: string; caption: string; requiresOrigin: boolean } | null;
  /**
   * Jenis karya presets (caption-engine/work-kinds.ts) with the workspace's edits: how a caption
   * is written for music, game, series, a person, an event or a general topic, and the filler
   * hashtags of each kind. Without them the engine's defaults apply.
   */
  kindPresets?: Record<string, { guidance?: string; hashtags?: string[] }> | null;
  /**
   * Caption style rules (caption-engine/style-rules.ts): banned phrases, approved examples, the
   * editorial bans per Tipe konten (editorial-rules.ts) and copyright presets per franchise.
   * Without them the editorial bans still apply with their defaults (all on).
   */
  styleRules?: {
    banned: string[];
    examples: Array<{ id: string; type: string | null; headline: string; caption: string; addedAt: string }>;
    editorial?: Record<string, Record<string, boolean>>;
    franchises?: Array<{ id: string; match: string[]; copyright: string }>;
  } | null;
  /**
   * The workspace's finished titles and captions (caption-engine/learning.ts), as examples of how
   * its desk writes. Without them only the examples marked by hand are shown.
   */
  learned?: {
    titles: Array<{ title: string; proposed: string; type: string | null; kind?: string | null; at: string }>;
    captions: Array<{ id: string; type: string | null; kind?: string | null; headline: string; caption: string; addedAt: string; captionId?: string }>;
    words?: number | null;
  } | null;
}

// Verified caption facts (grounding layer)
/**
 * What a content is about (Identitas → metadata `entity_type`; caption-engine/work-kinds.ts):
 * a work (anime, film, series, music, game), a person, an event, or a general topic. Anime and
 * film carry the caption's data block (Anime/Film, Studio, Genre/Status, Release); the others do not.
 */
export type CaptionEntityType = "anime" | "film" | "series" | "music" | "game" | "person" | "studio" | "company" | "event" | "general";
export type CaptionFactSource =
  | "manual" | "content_metadata" | "knowledge_base" | "jikan"
  /** Low-confidence web research candidate (never reaches MIN_FACT_CONFIDENCE). */
  | "google_search"
  /** The workspace's copyright preset for the work's franchise (Profil caption). */
  | "franchise_preset";

export interface VerifiedFact {
  value: string;
  source: CaptionFactSource;
  sourceUrl?: string;
  confidence: number;
}

export interface VerifiedFacts {
  entityType?: CaptionEntityType;
  format?: VerifiedFact;
  title?: VerifiedFact;
  studio?: VerifiedFact;
  genreStatus?: VerifiedFact;
  release?: VerifiedFact;
  copyright?: VerifiedFact[];
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
}

export interface PublishResult {
  success: boolean;
  externalPostId?: string;
  publishedUrl?: string;
  error?: string;
  metadata?: Record<string, unknown>;
}
