import { jsonObject, META_COPY } from "@ngomten/publishing";
import { SOCIAL_PLATFORM_NAME } from "@ngomten/publishing/src/rules";

/** Where Publikasi can send a post that is already out elsewhere. TikTok needs its own choices (privacy, labels): Buat post. */
export const RESEND_PLATFORMS = ["instagram", "facebook"] as const;
export type ResendPlatform = (typeof RESEND_PLATFORMS)[number];

interface TargetState { platform: string; status: string; options?: unknown; settings?: unknown; responseMetadata?: unknown }

/** Instagram's own "Bagikan juga ke Facebook" on this target, unless it went out through a token without it. */
export const sharedByInstagram = (target: TargetState) => jsonObject(target.options).shareToFacebook === true && jsonObject(target.responseMetadata).note !== META_COPY.skipped;

/**
 * Why a post can't get a target on this platform now (Kirim ke Instagram / Kirim ke Facebook), or
 * null when it can. Used for the buttons on Publikasi and again, with the post's row held, when the
 * target is made.
 */
export function resendRefusal(platform: ResendPlatform, postMedia: unknown, allTargets: TargetState[]): string | null {
  const name = SOCIAL_PLATFORM_NAME[platform];
  const media = jsonObject(postMedia);
  const targets = allTargets.filter((target) => !jsonObject(target.options).storyOf && target.status !== "cancelled");
  if (media.manual === true || targets.some((target) => jsonObject(target.settings).manual === true)) return "Post ini diposting manual, jadi filenya tidak tersimpan di sini. Pakai Buat post.";
  if (targets.some((target) => target.platform === platform)) return `Post ini sudah punya tujuan ${name}.`;
  const live = targets.find((target) => target.status === "published");
  if ((media.kind || jsonObject(live?.options).kind) === "story") return `Story tidak bisa dikirim ulang ke ${name}. Pakai Buat post.`;
  if (!live) return "Post ini belum tayang. Tunggu sampai tayang dulu.";
  // Uploads are removed once a post is out everywhere (settlePost).
  if (media.uploaded === true) return "File unggahan post ini dihapus setelah tayang. Pakai Buat post untuk mengunggahnya lagi.";
  if (platform === "facebook") {
    const shared = targets.filter(sharedByInstagram);
    if (shared.some((target) => target.status === "published")) return "Post ini sudah dibagikan ke Facebook lewat Instagram.";
    // Waiting, running or unclear: Instagram may still share it, or already did.
    if (shared.some((target) => target.status !== "failed")) return "Instagram mungkin masih membagikan post ini ke Facebook. Selesaikan dulu tujuan Instagram-nya.";
  }
  return null;
}
