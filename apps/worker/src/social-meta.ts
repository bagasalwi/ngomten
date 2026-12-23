import { FACEBOOK_COPY, MediaLinkConfigError, META_COPY, type MetaKind, type MetaPublishResult, type MetaSecret } from "@ngomten/publishing";
import { shareStoryHint } from "@ngomten/image-renderer";
import { readStorySettings, storyVideoFits, type StoryBackground } from "@ngomten/shared/src/story-settings";
import { PAGE_MAX } from "./meta-media";
import type { SocialDeps, TargetBundle } from "./social";

/**
 * The worker's side of an Instagram account connected with a Meta token, and of its Facebook Page:
 * Instagram's daily API quota, the files (JPEG copies, 3:4 padded to 4:5 for Instagram's feed;
 * Instagram downloads them from 2-hour signed links, a Page is sent the files), and the call. The publish itself and its error
 * classes live in @ngomten/publishing (meta.ts, facebook.ts).
 */
const DAY_MS = 86_400_000;

/**
 * What a token account's Story after the post shows: the same video for a Reels or feed video of
 * 3–60 s and at most 100 MB (Meta's Story video limits), else the "Post baru" card (photos,
 * carousels, longer or bigger videos). Session accounts always get the card with its sticker.
 */
export function storyShareSource(
  kind: string | undefined, file: { storageKey: string; mimeType?: string; duration?: number | null; bytes?: number | null }, mode: "sticker" | "same",
): "same-video" | "card" {
  return mode === "same" && storyVideoFits(kind, file) ? "same-video" : "card";
}
/** What the Story after a feed post is: the same video or a card, with or without the post sticker, and the card's look. */
export interface StoryPlan { source: "same-video" | "card"; sticker: boolean; label: string; hint: string; background: StoryBackground; showLogo: boolean }

/**
 * The Story for a published feed post, from its target's options. A post made before Story
 * settings existed (no `options.story`) keeps the old Story: the same video when a token account's
 * video fits, else the card, with the post sticker on session accounts. `mode` is the connection:
 * "same" for token accounts (no sticker in Meta's API), "sticker" for session accounts. On Facebook
 * `username` is the Page's name.
 */
export function storyPlan(
  options: Record<string, unknown> | null | undefined, file: { storageKey: string; mimeType?: string; duration?: number | null; bytes?: number | null },
  mode: "sticker" | "same", username: string | null, platform = "instagram",
): StoryPlan {
  const autoHint = (tappable: boolean) => shareStoryHint(platform === "facebook" ? { tappable, page: username } : { tappable, username });
  const kind = typeof options?.kind === "string" ? options.kind : undefined;
  if (!options?.story || typeof options.story !== "object") {
    const sticker = mode === "sticker";
    return { source: storyShareSource(kind, file, mode), sticker, label: "POST BARU", hint: autoHint(sticker), background: { kind: "blur" }, showLogo: true };
  }
  const videoFits = storyVideoFits(kind, file);
  const settings = readStorySettings(options.story, { connection: mode === "same" ? "meta_token" : "session", videoFits });
  const source = settings.content === "video" && mode === "same" && videoFits ? "same-video" : "card";
  const sticker = settings.content === "sticker" && mode === "sticker";
  return { source, sticker, label: settings.label, hint: settings.hint ?? autoHint(sticker), background: settings.background, showLogo: settings.showLogo };
}
const isVideo = (file: { storageKey: string; mimeType?: string }) => String(file.mimeType || "").startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.storageKey);

/** When Meta's 24-hour API quota is used up: the moment to try again (the oldest post leaving the window). */
export async function metaQuotaDefer(bundle: TargetBundle, secret: MetaSecret, deps: SocialDeps): Promise<{ deferUntil: Date; message: string } | null> {
  if (!deps.meta) return null;
  let quota: { used: number; limit: number };
  try {
    quota = await deps.meta.quota(secret);
  } catch {
    return null; // The publish itself reports a token or network problem.
  }
  if (quota.used < quota.limit) return null;
  const now = deps.now();
  const recent = await deps.repo.recentPublishes(bundle.account.id, new Date(now.getTime() - DAY_MS));
  const at = recent.oldest ? new Date(recent.oldest.getTime() + DAY_MS) : new Date(now.getTime() + 3_600_000);
  return { deferUntil: at.getTime() > now.getTime() ? at : new Date(now.getTime() + 3_600_000), message: META_COPY.quota };
}

export async function publishViaMeta(bundle: TargetBundle, secret: MetaSecret, deps: SocialDeps): Promise<{ result: MetaPublishResult; note?: string }> {
  const { target, post, account } = bundle;
  const options = target.options || {};
  const kind = (options.kind || "photo") as MetaKind;
  const facebook = account.platform === "facebook";
  const name = facebook ? "Facebook" : "Instagram";
  if (!deps.meta || !deps.repo.prepareMetaImages) return { result: { outcome: "failed", message: "Publikasi lewat token Meta belum disiapkan di worker." } };
  type PostFile = { storageKey: string; mimeType?: string; duration?: number | null; width?: number | null; height?: number | null; fps?: number | null };
  const files: PostFile[] = kind === "story" && typeof options.storyFile === "string"
    ? [{ storageKey: options.storyFile, mimeType: options.storyMediaType === "video" || isVideo({ storageKey: options.storyFile }) ? "video/mp4" : "image/png" }]
    : ((post.media?.files || []) as PostFile[]).map((file) => ({ ...file, mimeType: file.mimeType || (isVideo(file) ? "video/mp4" : "image/png") }));
  // Session-era options the token cannot do: left out, and said so on the published target.
  const note = !facebook && (options.music || options.shareToFacebook) ? META_COPY.skipped : undefined;

  let prepared: Awaited<ReturnType<NonNullable<typeof deps.repo.prepareMetaImages>>>;
  try {
    prepared = await deps.repo.prepareMetaImages(target, files, facebook ? { padTo45: false, ...(kind === "story" ? {} : { max: PAGE_MAX }) } : { padTo45: kind !== "story" });
  } catch (error) {
    return { result: { outcome: "failed", message: `Media belum bisa disiapkan untuk ${name}: ${error instanceof Error ? error.message : String(error)}` } };
  }
  try {
    const caption = kind === "story" ? "" : post.caption;
    if (facebook) {
      let local: Awaited<ReturnType<typeof deps.repo.localFiles>>;
      try {
        local = await deps.repo.localFiles(prepared.files.map((file) => file.storageKey));
      } catch {
        return { result: { outcome: "failed", message: FACEBOOK_COPY.fileGone } };
      }
      try {
        // A video's length and size decide whether it goes out as a Reels or a normal video.
        const media = prepared.files.map(({ type }, i) => ({
          path: local.paths[i], type, ...(type === "video" ? { duration: files[i]?.duration, width: files[i]?.width, height: files[i]?.height, fps: files[i]?.fps } : {}),
        }));
        return { result: await deps.meta.publishPage(secret, { kind, media, caption }) };
      } finally {
        await local.cleanup();
      }
    }
    let media: Array<{ url: string; type: "image" | "video" }>;
    try {
      media = prepared.files.map((file) => ({ url: deps.meta!.link(file.storageKey), type: file.type }));
    } catch (error) {
      if (error instanceof MediaLinkConfigError) return { result: { outcome: "failed", message: error.message } };
      throw error;
    }
    const collaborators = kind === "story" ? [] : (Array.isArray(options.collaborators) ? options.collaborators.map(String) : []);
    const result = await deps.meta.publish(secret, { kind, media, caption, collaborators });
    return { result, note: result.outcome === "published" ? note : undefined };
  } finally {
    await prepared.cleanup();
  }
}

/** Nothing certain came back after the post may have been sent. */
export const metaUnclear = (platform: string) => (platform === "facebook" ? FACEBOOK_COPY.unclear : META_COPY.unclear);
/** Why an account whose stored token can't be used needs connecting again. */
export const metaTokenEnded = (platform: string) => (platform === "facebook" ? FACEBOOK_COPY.tokenEnded : META_COPY.tokenEnded);
