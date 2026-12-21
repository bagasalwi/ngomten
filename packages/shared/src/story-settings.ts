/**
 * The Story that follows an Instagram feed post ("Bagikan juga ke Story"): what goes to Story and
 * how its card looks. Stored on the Instagram target as `options.story` (with `options.shareToStory`
 * as the switch), read the same way by the web API and the worker. Workspace defaults (Jadikan
 * bawaan) are the same fields plus whether Story starts switched on.
 */
export type StoryContent = "card" | "video" | "sticker";
export type StoryBackground = { kind: "blur" } | { kind: "brand" } | { kind: "color"; color: string };
export type StoryConnection = "meta_token" | "session";

export interface StorySettings {
  /** card: the "post baru" card · video: the post's own video · sticker: the card with Instagram's post sticker (session accounts). */
  content: StoryContent;
  /** The pill above the card. */
  label: string;
  /** The line under the card; null = automatic (shareStoryHint). */
  hint: string | null;
  background: StoryBackground;
  showLogo: boolean;
}

export interface StoryDefaults {
  /** "Bagikan juga ke Story" starts switched on. */
  enabled: boolean;
  label: string;
  hint: string | null;
  background: StoryBackground;
  showLogo: boolean;
}

export const STORY_LABEL_MAX = 24;
export const STORY_HINT_MAX = 90;
/** Meta's Story video limits: 3–60 seconds, at most 100 MB. */
export const STORY_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const STORY_VIDEO_MIN_SECONDS = 3;
export const STORY_VIDEO_MAX_SECONDS = 60;

export const BUILTIN_STORY_DEFAULTS: StoryDefaults = { enabled: false, label: "POST BARU", hint: null, background: { kind: "blur" }, showLogo: true };

type StoryFile = { storageKey: string; mimeType?: string; duration?: number | null; bytes?: number | null };

const isVideoFile = (file: StoryFile) => String(file.mimeType || "").startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.storageKey);

/** The post's own video can go to Story: a Reels or feed video of 3–60 s and at most 100 MB (size unknown passes). */
export function storyVideoFits(kind: string | undefined, file: StoryFile | undefined): boolean {
  if (!file || (kind !== "reels" && kind !== "video") || !isVideoFile(file)) return false;
  const duration = Number(file.duration);
  const sizeOk = file.bytes == null || Number(file.bytes) <= STORY_VIDEO_MAX_BYTES;
  return duration >= STORY_VIDEO_MIN_SECONDS && duration <= STORY_VIDEO_MAX_SECONDS && sizeOk;
}

/** Token accounts: the same video when it fits, else the card. Session accounts: the card with the post sticker. */
export function defaultStoryContent(connection: StoryConnection, videoFits: boolean): StoryContent {
  if (connection === "session") return "sticker";
  return videoFits ? "video" : "card";
}

const oneLine = (value: unknown, max: number): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

/** blur, brand, or a #RRGGBB colour; anything else is the blurred picture. */
function readBackground(raw: unknown): StoryBackground {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (value.kind === "brand") return { kind: "brand" };
  if (value.kind === "color" && typeof value.color === "string" && /^#[0-9a-f]{6}$/i.test(value.color.trim())) return { kind: "color", color: value.color.trim().toUpperCase() };
  return { kind: "blur" };
}

/** Saved workspace defaults (or nothing saved): every field checked, the built-in set for the rest. */
export function readStoryDefaults(raw: unknown): StoryDefaults {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const hint = oneLine(value.hint, STORY_HINT_MAX);
  return {
    enabled: value.enabled === true,
    label: oneLine(value.label, STORY_LABEL_MAX) || BUILTIN_STORY_DEFAULTS.label,
    hint: hint || null,
    background: "background" in value ? readBackground(value.background) : BUILTIN_STORY_DEFAULTS.background,
    showLogo: value.showLogo !== false,
  };
}

/**
 * A post's Story settings from a request or a stored target: unknown fields dropped, text clamped
 * to one line, the colour checked, and the content one the account and the media allow (a token
 * account has no post sticker; a session account no same-video Story).
 */
export function readStorySettings(raw: unknown, ctx: { connection: StoryConnection; videoFits: boolean; defaults?: StoryDefaults }): StorySettings {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const defaults = ctx.defaults ?? BUILTIN_STORY_DEFAULTS;
  const allowed: StoryContent[] = ctx.connection === "session" ? ["sticker", "card"] : ctx.videoFits ? ["video", "card"] : ["card"];
  const content = allowed.includes(value.content as StoryContent) ? (value.content as StoryContent) : defaultStoryContent(ctx.connection, ctx.videoFits);
  const hint = "hint" in value ? oneLine(value.hint, STORY_HINT_MAX) || null : defaults.hint;
  return {
    content,
    label: oneLine(value.label, STORY_LABEL_MAX) || defaults.label,
    hint,
    background: "background" in value ? readBackground(value.background) : defaults.background,
    showLogo: "showLogo" in value ? value.showLogo !== false : defaults.showLogo,
  };
}

/**
 * The Story part of a new Instagram feed post's options (createPost): nothing when Story is off or
 * the post is a Story itself; the switch alone when a client sends no settings (the worker then
 * makes the Story as before settings existed); else the switch and the checked settings.
 */
export function storyTargetOptions(
  input: { shareToStory?: unknown; story?: unknown },
  ctx: { kind: string; connection: StoryConnection; file: StoryFile | undefined },
): { shareToStory?: true; story?: StorySettings } {
  if (input.shareToStory !== true || ctx.kind === "story") return {};
  if (!input.story || typeof input.story !== "object") return { shareToStory: true };
  return { shareToStory: true, story: readStorySettings(input.story, { connection: ctx.connection, videoFits: storyVideoFits(ctx.kind, ctx.file) }) };
}

/** One line for Cek & kirim and Publikasi, e.g. `Kartu "POST BARU", latar buram`. */
export function storySummary(settings: StorySettings): string {
  if (settings.content === "video") return "Video yang sama";
  if (settings.content === "sticker") return "Post asli (bisa diketuk)";
  const background = settings.background.kind === "brand" ? "warna brand" : settings.background.kind === "color" ? `warna ${settings.background.color}` : "latar buram";
  return `Kartu "${settings.label}", ${background}`;
}
