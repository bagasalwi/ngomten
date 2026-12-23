/**
 * Posts to a Facebook Page through Meta's official API, with the same stored Page token as the
 * Instagram account linked to that Page (it needs pages_manage_posts). Each kind has its own way:
 * Reels and Stories upload through rupload.facebook.com, longer videos in pieces through /videos,
 * photos through /photos (several: unpublished photos put together by /feed).
 *
 * The files themselves are sent. Facebook can also fetch them from an address, but it "will reject
 * files hosted on sites that restrict access via robots.txt" (Reels Publishing guide), and a site
 * behind Cloudflare can have such a robots.txt without its owner writing one (23 Dec 2026: a Reels
 * refused with "403 Restricted by robots.txt" minutes after another went through).
 */
import { openAsBlob } from "node:fs";
import { basename } from "node:path";
import { masked, metaGraph, MetaGraphError, MetaNetworkError, type MetaDeps, type MetaFile, type MetaKind, type MetaPublishResult, type MetaSecret } from "./meta";

/** The permission a Page post needs, besides those the Instagram connection asks for. */
export const FACEBOOK_SCOPE = "pages_manage_posts";

/** `path`: the file on this machine. */
export interface FacebookMedia { path: string; type: "image" | "video"; duration?: number | null; width?: number | null; height?: number | null; fps?: number | null }
export interface FacebookPublishInput { kind: MetaKind; media: FacebookMedia[]; caption: string }

export const FACEBOOK_COPY = {
  tokenEnded: "Token Meta untuk Halaman ini kedaluwarsa atau dicabut. Hubungkan ulang dengan token baru.",
  noPermission: "Token Meta belum boleh memposting ke Halaman ini. Buat token baru dengan izin pages_manage_posts, lalu hubungkan ulang.",
  restricted: "Facebook membatasi posting di Halaman ini untuk sementara.",
  limit: "Batas posting lewat API Facebook tercapai; dicoba lagi otomatis.",
  unreachable: "Facebook (API Meta) tidak bisa dihubungi; dicoba lagi otomatis.",
  unclear: "Facebook tidak menjawab jelas setelah perintah tayang. Cek Halaman sebelum mencoba lagi.",
  processing: "Facebook sudah menerima video ini tetapi belum selesai memprosesnya. Cek Halaman sebelum mencoba lagi.",
  fileGone: "File media post ini tidak ditemukan di server; belum ada yang dikirim.",
  stuck: "Facebook belum selesai menerima video; belum ada yang tayang. Coba lagi.",
  carouselVideo: "Carousel berisi video belum bisa dikirim ke Facebook. Pakai foto semua, atau kirim videonya sendiri.",
};

/** A call that carries a file may take this long. */
const UPLOAD_TIMEOUT_MS = 10 * 60_000;
const POLL_MS = 10_000;
/** Status reads that may fail in a row once the video is accepted, before a person has to look. */
const MAX_STATUS_MISSES = 6;

/**
 * Whether a video can go out as a Facebook Reels (Reels Publishing guide, read 2026-12-22: "3 to 90
 * seconds", ratios "between 16x9 and 9x16", at least 540 × 960, 24–60 fps). Others are normal videos.
 */
export function facebookReelFits(media: FacebookMedia): boolean {
  const { duration, width, height, fps } = media;
  if (!duration || duration < 3 || duration > 90) return false;
  if (width && height) {
    const aspect = width / height;
    if (aspect < 9 / 16 - 0.005 || aspect > 16 / 9 + 0.005 || Math.min(width, height) < 540) return false;
  }
  return !fps || (fps >= 23.9 && fps <= 60.5);
}

/** A problem Facebook (or the media) states plainly: nothing was posted. */
class FacebookProblem extends Error {}

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80001]);
/** "An unknown error occurred" and "Service temporarily unavailable": says nothing about the post. */
const UNKNOWN_CODES = new Set([-1, 1, 2]);

/**
 * What an error means. `sent`: the call that makes the post visible went out. A clear refusal is
 * still a refusal then; silence or an unknown error is "uncertain", so nothing is posted twice.
 */
export function classifyFacebookError(error: unknown, sent: boolean): MetaPublishResult {
  if (error instanceof FacebookProblem) return { outcome: "failed", message: error.message };
  if (error instanceof MetaNetworkError) return sent ? { outcome: "uncertain", message: FACEBOOK_COPY.unclear } : { outcome: "retry", message: FACEBOOK_COPY.unreachable };
  if (error instanceof MetaGraphError) {
    const graphError = error.body;
    if (error.code === 190 || (error.type === "OAuthException" && error.code === 102)) return { outcome: "account", accountStatus: "needs_login", message: FACEBOOK_COPY.tokenEnded, graphError };
    if (error.code === 10 || (error.code >= 200 && error.code <= 299)) return { outcome: "account", accountStatus: "needs_login", message: FACEBOOK_COPY.noPermission, graphError };
    if (error.code === 368) return { outcome: "account", accountStatus: "restricted", message: FACEBOOK_COPY.restricted, graphError };
    if (RATE_LIMIT_CODES.has(error.code)) return { outcome: "retry", message: FACEBOOK_COPY.limit, graphError };
    if (UNKNOWN_CODES.has(error.code) || error.httpStatus >= 500) {
      return sent ? { outcome: "uncertain", message: FACEBOOK_COPY.unclear, graphError } : { outcome: "retry", message: FACEBOOK_COPY.unreachable, graphError };
    }
    return { outcome: "failed", message: `Facebook menolak post ini: ${error.userMessage || error.message}`, graphError };
  }
  return sent
    ? { outcome: "uncertain", message: FACEBOOK_COPY.unclear }
    : { outcome: "failed", message: `Post belum bisa disiapkan untuk Facebook: ${error instanceof Error ? error.message : String(error)}` };
}

interface VideoStatus {
  video_status?: string;
  uploading_phase?: { status?: string; errors?: Array<{ message?: string }>; error?: { message?: string } };
  processing_phase?: { status?: string; errors?: Array<{ message?: string }>; error?: { message?: string } };
  publishing_phase?: { status?: string; publish_status?: string; errors?: Array<{ message?: string }>; error?: { message?: string } };
}
const done = (status?: string) => status === "complete" || status === "completed";

/** The reason Facebook gives for a video that will never go out, or null while it may. */
function videoProblem(status: VideoStatus): string | null {
  const phases = [status.uploading_phase, status.processing_phase, status.publishing_phase];
  const broken = phases.find((phase) => phase?.status === "error");
  if (!broken && !["error", "upload_failed", "expired"].includes(status.video_status || "")) return null;
  const reason = broken?.error?.message || broken?.errors?.[0]?.message || phases.map((phase) => phase?.error?.message || phase?.errors?.[0]?.message).find(Boolean);
  return `Facebook gagal memproses video: ${reason || status.video_status || "alasan tidak disebut"}`;
}

/** The file as Facebook gets it: read from disk while it is sent, under its bare name. */
async function openFile(media: FacebookMedia): Promise<MetaFile> {
  const blob = await openAsBlob(media.path, { type: media.type === "video" ? "video/mp4" : "image/jpeg" }).catch(() => null);
  if (!blob?.size) throw new FacebookProblem(FACEBOOK_COPY.fileGone);
  return { blob, name: basename(media.path) };
}

/** Publishes one post. Never throws: every outcome is a MetaPublishResult. */
export async function publishToFacebook(secret: MetaSecret, input: FacebookPublishInput, deps: MetaDeps & { pollTimeoutMs?: number } = {}): Promise<MetaPublishResult> {
  const env = deps.env ?? process.env;
  const shared: MetaDeps = { ...deps, env: { ...env, META_GRAPH_API_VERSION: env.META_GRAPH_API_VERSION || secret.graphVersion } };
  const token = secret.pageAccessToken;
  const graph = metaGraph(token, shared);
  // Calls that carry a file; long videos have a host of their own.
  const slow = metaGraph(token, { ...shared, callTimeoutMs: UPLOAD_TIMEOUT_MS });
  const videos = metaGraph(token, { ...shared, callTimeoutMs: UPLOAD_TIMEOUT_MS }, "graph-video.facebook.com");
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = deps.pollTimeoutMs ?? 900_000;
  const page = `/${secret.pageId}`;

  /** The whole file in one request; the token goes only to Meta's own upload host. */
  async function upload(uploadUrl: string, file: MetaFile) {
    let host = "";
    try { const url = new URL(uploadUrl); host = url.protocol === "https:" ? url.hostname : ""; } catch { /* refused below */ }
    if (host !== "rupload.facebook.com") throw new FacebookProblem("Facebook memberi alamat unggah yang tidak dikenal; belum ada yang dikirim.");
    let response: Response;
    try {
      response = await (deps.fetch ?? fetch)(uploadUrl, {
        method: "POST", body: file.blob, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(file.blob.size), "Content-Type": "application/octet-stream" },
      });
    } catch (error) {
      throw new MetaNetworkError(String(masked(error instanceof Error ? error.message : String(error), token)));
    }
    const body = masked(await response.json().catch(() => null), token) as any;
    if (response.ok && body?.success !== false && !body?.error) return;
    if (body?.error?.code != null) throw new MetaGraphError(String(body.error.message || "Unggah ditolak"), Number(body.error.code), null, body.error.type ?? null, response.status, body, body.error.error_user_msg ?? null);
    if (response.status >= 500) throw new MetaNetworkError(`rupload HTTP ${response.status}`);
    throw new FacebookProblem(`Facebook gagal menerima video: ${body?.debug_info?.message || `HTTP ${response.status}`}`);
  }

  /**
   * A long video in the pieces Facebook asks for (from start_offset to end_offset), so it is never
   * whole in memory. Nothing is posted before "finish".
   */
  async function uploadLong(file: MetaFile): Promise<{ id: string; session: string }> {
    type Piece = { start_offset?: string; end_offset?: string };
    const start = await videos.post<Piece & { upload_session_id: string; video_id: string }>(`${page}/videos`, { upload_phase: "start", file_size: String(file.blob.size) });
    const session = String(start.upload_session_id);
    let from = Number(start.start_offset), to = Number(start.end_offset);
    while (from < to) {
      const next = await videos.post<Piece>(`${page}/videos`, { upload_phase: "transfer", upload_session_id: session, start_offset: String(from) }, { video_file_chunk: { blob: file.blob.slice(from, to), name: file.name } });
      if (!(Number(next.start_offset) > from)) throw new FacebookProblem(FACEBOOK_COPY.stuck);
      from = Number(next.start_offset);
      to = Number(next.end_offset);
    }
    return { id: String(start.video_id), session };
  }

  const readStatus = async (id: string) => (await graph.get<{ status?: VideoStatus }>(`/${id}`, { fields: "status" })).status || {};

  /** Until Facebook has the whole file (nothing is posted yet, so any error ends the attempt). */
  async function untilUploaded(id: string) {
    const deadline = now().getTime() + timeoutMs;
    for (;;) {
      const status = await readStatus(id);
      const problem = videoProblem(status);
      if (problem) throw new FacebookProblem(problem);
      if (done(status.uploading_phase?.status) || status.video_status === "upload_complete" || status.video_status === "ready") return;
      if (now().getTime() + POLL_MS > deadline) throw new FacebookProblem(FACEBOOK_COPY.stuck);
      await sleep(POLL_MS);
    }
  }

  /** After the video was accepted: true once it is out, false when that can't be told. */
  async function untilLive(id: string): Promise<boolean> {
    const deadline = now().getTime() + timeoutMs;
    for (let misses = 0; ;) {
      let status: VideoStatus | null = null;
      try { status = await readStatus(id); misses = 0; } catch { if (++misses >= MAX_STATUS_MISSES) return false; }
      if (status) {
        const problem = videoProblem(status);
        if (problem) throw new FacebookProblem(problem);
        const publishing = status.publishing_phase;
        // Without a publishing phase, "ready" is all Facebook says.
        if (publishing ? done(publishing.status) || publishing.publish_status === "published" : status.video_status === "ready") return true;
      }
      if (now().getTime() + POLL_MS > deadline) return false;
      await sleep(POLL_MS);
    }
  }

  /** The post's address: Facebook's own when it can be read, else the one its id gives. */
  async function permalink(id: string, fallback: string): Promise<string> {
    try {
      const link = (await graph.get<{ permalink_url?: string }>(`/${id}`, { fields: "permalink_url" })).permalink_url;
      return link ? new URL(link, "https://www.facebook.com").toString() : fallback;
    } catch { return fallback; }
  }
  async function storyLink(postId: string): Promise<string> {
    try {
      const { data } = await graph.get<{ data?: Array<{ post_id?: string; url?: string }> }>(`${page}/stories`, { fields: "post_id,url" });
      return data?.find((story) => String(story.post_id) === postId)?.url || "";
    } catch { return ""; }
  }

  let sent = false;
  try {
    const [first] = input.media;
    if (!first) throw new FacebookProblem("Tidak ada media untuk dikirim.");
    const caption = input.caption;

    if (input.kind === "carousel") {
      if (input.media.some((item) => item.type === "video")) throw new FacebookProblem(FACEBOOK_COPY.carouselVideo);
      const files = await Promise.all(input.media.map(openFile));
      const ids: string[] = [];
      for (const source of files) ids.push((await slow.post<{ id: string }>(`${page}/photos`, { published: "false" }, { source })).id);
      sent = true;
      const post = await graph.post<{ id: string }>(`${page}/feed`, { message: caption, ...Object.fromEntries(ids.map((id, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: id })])) });
      return { outcome: "published", result: { id: String(post.id), url: await permalink(post.id, `https://www.facebook.com/${post.id}`) } };
    }

    const source = await openFile(first);
    if (first.type === "image") {
      if (input.kind === "story") {
        const photo = await slow.post<{ id: string }>(`${page}/photos`, { published: "false" }, { source });
        sent = true;
        const story = await graph.post<{ post_id?: string }>(`${page}/photo_stories`, { photo_id: String(photo.id) });
        const id = String(story.post_id || photo.id);
        return { outcome: "published", result: { id, url: await storyLink(id) } };
      }
      sent = true;
      const photo = await slow.post<{ id: string; post_id?: string }>(`${page}/photos`, { caption }, { source });
      const id = String(photo.post_id || photo.id);
      return { outcome: "published", result: { id, url: await permalink(id, `https://www.facebook.com/${id}`) } };
    }

    const story = input.kind === "story";
    if (!story && !facebookReelFits(first)) {
      const { id, session } = await uploadLong(source);
      sent = true;
      const finished = await videos.post<{ success?: boolean }>(`${page}/videos`, { upload_phase: "finish", upload_session_id: session, description: caption });
      if (finished.success === false) throw new FacebookProblem("Facebook tidak menerima video ini.");
      if (!(await untilLive(id))) return { outcome: "uncertain", message: FACEBOOK_COPY.processing };
      return { outcome: "published", result: { id, url: await permalink(id, `https://www.facebook.com/watch/?v=${id}`) } };
    }
    const edge = `${page}/${story ? "video_stories" : "video_reels"}`;
    const start = await graph.post<{ video_id: string; upload_url: string }>(edge, { upload_phase: "start" });
    const videoId = String(start.video_id);
    await upload(String(start.upload_url), source);
    await untilUploaded(videoId);
    sent = true;
    const finished = await graph.post<{ success?: boolean; post_id?: string }>(edge, { upload_phase: "finish", video_id: videoId, ...(story ? {} : { video_state: "PUBLISHED", description: caption }) });
    if (finished.success === false) throw new FacebookProblem("Facebook tidak menerima video ini.");
    if (!(await untilLive(videoId))) return { outcome: "uncertain", message: FACEBOOK_COPY.processing };
    if (story) {
      const id = String(finished.post_id || videoId);
      return { outcome: "published", result: { id, url: await storyLink(id) } };
    }
    return { outcome: "published", result: { id: videoId, url: await permalink(videoId, `https://www.facebook.com/reel/${videoId}`) } };
  } catch (error) {
    return classifyFacebookError(error, sent);
  }
}
