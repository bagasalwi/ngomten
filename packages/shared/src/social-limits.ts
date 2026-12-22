/**
 * Media limits per platform and post kind, checked before a post is queued (server) and shown
 * while composing (browser). Edit the numbers here; every one names its source.
 *
 * Instagram: Ngomten posts through the private mobile API (instagrapi), which documents no
 * limits; Meta's Content Publishing specs are the reference (read 2026-10-20):
 *   IG-REF https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media
 *   IG-CP  https://developers.facebook.com/docs/instagram-platform/content-publishing
 * Facebook Page (posted through Meta's API only), read 2026-12-22:
 *   FB-RP  https://developers.facebook.com/docs/video-api/guides/reels-publishing
 *   FB-PH  https://developers.facebook.com/docs/graph-api/reference/page/photos/
 *   FB-ST  https://developers.facebook.com/docs/page-stories-api
 * TikTok: TikTok for Developers, Content Posting API (pages "Last updated" Aug 2026):
 *   TT-MT  https://developers.tiktok.com/doc/content-posting-api-media-transfer-guide
 *   TT-DP  https://developers.tiktok.com/doc/content-posting-api-reference-direct-post
 *   TT-CI  https://developers.tiktok.com/doc/content-posting-api-reference-query-creator-info
 * Not documented anywhere official (left null): TikTok minimum duration and aspect ratio, Instagram
 * story image size range. Browser-safe module.
 */
const MB = 1024 * 1024;

export type SocialKind = "photo" | "carousel" | "video" | "reels" | "story";

export interface MediaRule {
  /** Accepted MIME types of the files Ngomten receives (PNG/WebP are converted to JPEG for Instagram). */
  mime: string[];
  maxBytes: number;
  minSeconds?: number | null;
  maxSeconds?: number | null;
  /** width / height */
  minAspect?: number | null;
  maxAspect?: number | null;
  minSide?: number | null;
  maxSide?: number | null;
  minFps?: number | null;
  maxFps?: number | null;
}

const IG_IMAGE: MediaRule = {
  mime: ["image/jpeg", "image/png", "image/webp"],
  // IG-REF Image Specifications: "8 MB maximum" (JPEG; renders are converted, see ig.py).
  maxBytes: 8 * MB,
  // IG-REF: "Must be within a 4:5 to 1.91:1 range"; width 320–1440 is rescaled by Instagram.
  // The app (and so instagrapi, our path) takes 3:4 photos since May 2025 (Mosseri, 30 May 2025);
  // the Graph API docs still say 4:5. Bincang's templates are 3:4 (1080 × 1440).
  minAspect: 3 / 4,
  maxAspect: 1.91,
};
const IG_VIDEO: MediaRule = {
  mime: ["video/mp4", "video/quicktime"],
  // IG-REF Reel Specifications: MOV/MP4, "15 mins maximum, 3 seconds minimum", "300MB maximum",
  // aspect "between 0.01:1 and 10:1" (9:16 recommended), "23-60 FPS", max 1920 columns.
  maxBytes: 300 * MB, minSeconds: 3, maxSeconds: 15 * 60, minAspect: 0.01, maxAspect: 10, minFps: 23, maxFps: 60,
};

// FB-PH: "Files can not exceed 10MB"; any shape. PNG and WebP are converted to JPEG like Instagram's.
const FB_IMAGE: MediaRule = { mime: ["image/jpeg", "image/png", "image/webp"], maxBytes: 10 * MB };
// FB-RP: Reels are 3–90 s; a longer video goes out as a normal video, for which the current pages
// give no limit. 1 GB and 20 minutes are what Meta's older docs gave for videos sent by address.
const FB_VIDEO: MediaRule = { mime: ["video/mp4", "video/quicktime"], maxBytes: 1024 * MB, minSeconds: 3, maxSeconds: 20 * 60 };

export const SOCIAL_LIMITS = {
  facebook: {
    carousel: { minItems: 2, maxItems: 20 },
    kinds: {
      photo: { image: FB_IMAGE },
      // Several photos in one post (/feed attached_media); the docs describe photos only.
      carousel: { image: FB_IMAGE },
      video: { video: FB_VIDEO },
      reels: { video: FB_VIDEO },
      // FB-ST: "A video story can not exceed 60 seconds."
      story: { image: FB_IMAGE, video: { ...FB_VIDEO, maxSeconds: 60 } },
    } as Record<SocialKind, { image?: MediaRule; video?: MediaRule }>,
  },
  instagram: {
    // IG-REF: "Maximum 2200 characters, 30 hashtags, and 20 @ tags."
    caption: { maxLength: 2200, maxHashtags: 30, maxMentions: 20 },
    // IG-REF: collaborators "up to 3 instagram usernames", feed image, Reels and carousels; not Stories.
    maxCollaborators: 3,
    // IG-REF / IG-CP: "up to 20 total images, videos, or a mix of the two"; reels cannot be items.
    carousel: { minItems: 2, maxItems: 20 },
    kinds: {
      photo: { image: IG_IMAGE },
      carousel: { image: IG_IMAGE, video: IG_VIDEO },
      video: { video: IG_VIDEO },
      reels: { video: IG_VIDEO },
      story: {
        // IG-REF Story Image: JPEG, "8 MB maximum", 9:16 recommended (no range documented).
        image: { ...IG_IMAGE, minAspect: null, maxAspect: null },
        // IG-REF Story Video: "60 seconds maximum, 3 seconds minimum", "100MB maximum", aspect 0.1:1–10:1.
        video: { ...IG_VIDEO, maxBytes: 100 * MB, maxSeconds: 60, minAspect: 0.1 },
      },
    } as Record<SocialKind, { image?: MediaRule; video?: MediaRule }>,
  },
  tiktok: {
    // TT-DP: title "maximum length is 2200 in UTF-16 runes".
    caption: { maxLength: 2200, maxHashtags: null, maxMentions: null },
    video: {
      // TT-MT Video restrictions: MP4/WebM/MOV, "Maximum of 4GB", 360–4096 px each side, 23–60 FPS.
      // Duration: "All TikTok creators can post 3-minute videos, while some have access to post
      // 5-minute or 10-minute videos" (most is 10 min; the exact cap is per creator, TT-CI).
      mime: ["video/mp4", "video/quicktime", "video/webm"],
      maxBytes: 4096 * MB, minSeconds: null, maxSeconds: 10 * 60, minSide: 360, maxSide: 4096, minFps: 23, maxFps: 60,
    } as MediaRule,
    /** Every creator may post at least this long (TT-MT); longer videos may be refused. */
    safeSeconds: 3 * 60,
  },
} as const;

export interface MediaFacts { mimeType: string; bytes: number; width?: number | null; height?: number | null; duration?: number | null; fps?: number | null; name?: string }

const fmtMb = (bytes: number) => `${Math.round(bytes / MB)} MB`;
const fmtSeconds = (s: number) => (s >= 60 ? `${Math.round(s / 60)} menit` : `${s} detik`);

function checkFile(file: MediaFacts, rule: MediaRule, label: string): string[] {
  const problems: string[] = [];
  if (!rule.mime.includes(file.mimeType)) problems.push(`${label}: format ${file.mimeType || "tidak dikenal"} tidak didukung.`);
  if (file.bytes > rule.maxBytes) problems.push(`${label}: ukuran ${fmtMb(file.bytes)} melebihi batas ${fmtMb(rule.maxBytes)}.`);
  if (file.duration != null) {
    if (rule.minSeconds != null && file.duration < rule.minSeconds) problems.push(`${label}: durasi minimal ${fmtSeconds(rule.minSeconds)}.`);
    if (rule.maxSeconds != null && file.duration > rule.maxSeconds + 0.5) problems.push(`${label}: durasi maksimal ${fmtSeconds(rule.maxSeconds)}.`);
  }
  if (file.width && file.height) {
    const aspect = file.width / file.height;
    if (rule.minAspect != null && aspect < rule.minAspect - 0.005) problems.push(`${label}: terlalu tinggi (rasio ${file.width}×${file.height}).`);
    if (rule.maxAspect != null && aspect > rule.maxAspect + 0.005) problems.push(`${label}: terlalu lebar (rasio ${file.width}×${file.height}).`);
    const small = Math.min(file.width, file.height), large = Math.max(file.width, file.height);
    if (rule.minSide != null && small < rule.minSide) problems.push(`${label}: resolusi minimal ${rule.minSide} px.`);
    if (rule.maxSide != null && large > rule.maxSide) problems.push(`${label}: resolusi maksimal ${rule.maxSide} px.`);
  }
  if (file.fps != null && file.fps > 0) {
    if (rule.minFps != null && file.fps < rule.minFps - 0.5) problems.push(`${label}: frame rate minimal ${rule.minFps} fps.`);
    if (rule.maxFps != null && file.fps > rule.maxFps + 0.5) problems.push(`${label}: frame rate maksimal ${rule.maxFps} fps.`);
  }
  return problems;
}

const isVideo = (file: MediaFacts) => file.mimeType.startsWith("video/");

/**
 * A caption as TikTok shows it: TikTok drops line breaks from captions posted through the web
 * uploader or an API (Publer and Ayrshare document the same), so paragraphs run together.
 * A line that ends a sentence (or a hashtag run) is followed by a space; a line without closing
 * punctuation ("Studio: MAPPA") by " · ", so list-like lines stay readable on one line.
 */
export function flattenForTiktok(caption: string): string {
  const lines = caption.split(/\r?\n/).map((line) => line.replace(/[ \t]+/g, " ").trim()).filter(Boolean);
  return lines.map((line, index) => {
    const next = lines[index + 1];
    if (next === undefined) return line;
    const closes = /[.!?…:;,)"'”’]$/.test(line) || /^#/.test(next) || /#[\p{L}\p{N}_]+$/u.test(line);
    return line + (closes ? " " : " · ");
  }).join("");
}

/** Problems with this media for this platform and kind (empty = fine). Indonesian, one per issue. */
/**
 * Instagram carousels are paused (24 Oct 2026): every carousel sent through the private API
 * (configure_sidecar) came back login_required and Instagram ended the account's session each time
 * (4 of 4; photos, Reels and Stories 9 of 9 fine). Retrying would log the account out again.
 */
export const INSTAGRAM_CAROUSELS_PAUSED: boolean = true;
export const INSTAGRAM_CAROUSEL_PAUSED = "Carousel Instagram sementara dimatikan: setiap carousel yang dikirim dari Ngomten membuat Instagram mengeluarkan sesi akun. Unggah carousel langsung dari aplikasi Instagram; foto, Reels, video dan Story tetap bisa.";

/** `connection` "meta_token": the account posts through Meta's API, where carousels work. */
export function validateSocialMedia(platform: "instagram" | "facebook" | "tiktok", kind: SocialKind, files: MediaFacts[], caption: string, opts: { connection?: string | null } = {}): string[] {
  const problems: string[] = [];
  if (!files.length) return ["Pilih media untuk diunggah."];
  if (platform === "tiktok") {
    const limits = SOCIAL_LIMITS.tiktok;
    if (files.length !== 1 || !isVideo(files[0])) problems.push("TikTok: pilih satu video.");
    else problems.push(...checkFile(files[0], limits.video, "TikTok"));
    if (!caption.trim()) problems.push("TikTok: caption wajib diisi.");
    if (caption.length > limits.caption.maxLength) problems.push(`TikTok: caption maksimal ${limits.caption.maxLength} karakter.`);
    return problems;
  }
  if (platform === "instagram" && kind === "carousel" && INSTAGRAM_CAROUSELS_PAUSED && opts.connection !== "meta_token") return [INSTAGRAM_CAROUSEL_PAUSED];
  const name = platform === "facebook" ? "Facebook" : "Instagram";
  if (platform === "facebook" && kind === "carousel" && files.some(isVideo)) return ["Facebook: carousel berisi video belum bisa dikirim. Pakai foto semua."];
  const { carousel, kinds } = SOCIAL_LIMITS[platform];
  const rules = kinds[kind];
  if (!rules) return [`${name}: jenis post ${kind} tidak dikenal.`];
  if (kind === "carousel") {
    if (files.length < carousel.minItems || files.length > carousel.maxItems) problems.push(`${name}: carousel berisi ${carousel.minItems}–${carousel.maxItems} media.`);
  } else if (files.length !== 1) problems.push(`${name}: pilih satu media untuk jenis post ini.`);
  files.forEach((file, index) => {
    const rule = isVideo(file) ? rules.video : rules.image;
    const label = files.length > 1 ? `${name}, media ${index + 1}` : name;
    if (!rule) problems.push(`${label}: ${isVideo(file) ? "video" : "foto"} tidak bisa dipakai untuk jenis post ini.`);
    else problems.push(...checkFile(file, rule, label));
  });
  // Facebook documents no caption limit; the composer stops at 2200 characters anyway.
  if (platform === "instagram" && kind !== "story") {
    const limits = SOCIAL_LIMITS.instagram;
    if (caption.length > limits.caption.maxLength) problems.push(`Instagram: caption maksimal ${limits.caption.maxLength} karakter.`);
    const hashtags = caption.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0;
    if (hashtags > limits.caption.maxHashtags) problems.push(`Instagram: maksimal ${limits.caption.maxHashtags} hashtag (sekarang ${hashtags}).`);
    const mentions = caption.match(/@[A-Za-z0-9._]+/g)?.length ?? 0;
    if (mentions > limits.caption.maxMentions) problems.push(`Instagram: maksimal ${limits.caption.maxMentions} mention (sekarang ${mentions}).`);
  }
  return problems;
}

/** Notes that do not block a post (shown as hints). */
export function socialMediaWarnings(platform: "instagram" | "facebook" | "tiktok", files: MediaFacts[]): string[] {
  if (platform === "tiktok" && files[0]?.duration && files[0].duration > SOCIAL_LIMITS.tiktok.safeSeconds) {
    return ["TikTok: video lebih dari 3 menit hanya diterima akun yang punya akses video panjang."];
  }
  return [];
}
