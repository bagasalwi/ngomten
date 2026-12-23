import { sourcePostFromFxtwitter, type SourcePost } from "@ngomten/shared/src/source-post";
import { forThisMachine, isWindows, killTree, spawnTool, toolPath } from "@ngomten/shared/src/platform";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import os from "node:os";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import ffprobeInstaller from "@ffprobe-installer/ffprobe";
import { DISABLED_VIDEO_PLATFORM_MESSAGE, isVideoPlatformDisabled, parseVideoLink } from "@ngomten/shared";
import { publicFetch } from "@ngomten/shared/src/public-fetch";
export { rankVideoFormats, resolveVideoExportQuality } from "./quality";
export * from "./video-frames";
export * from "./browser-preview";

export interface MediaMetadata {
  width?: number;
  height?: number;
  duration?: number;
  format?: string;
  mimeType: string;
  codec?: string;
  fps?: number;
  bitrate?: number;
  rotation?: number;
  hasAudio?: boolean;
  pixelFormat?: string;
  colorSpace?: string;
}

export interface DownloadedXMedia {
  type: "video" | "image";
  buffer: Buffer;
  filename: string;
  contentType: string;
  width?: number;
  height?: number;
  duration?: number;
  metadata?: Record<string, any>;
}

export interface DownloadXResult {
  tweetText: string;
  authorName: string;
  authorUsername: string;
  media: DownloadedXMedia[];
  metadata: Record<string, any>;
}

export interface DownloadVideoResult {
  externalId?: string;
  title: string;
  text: string;
  authorName?: string;
  media: DownloadedXMedia[];
}

export interface DownloadedMediaFile extends Omit<DownloadedXMedia, "buffer"> {
  filePath: string;
  size: number;
}

export interface DownloadVideoFileResult extends Omit<DownloadVideoResult, "media"> {
  media: DownloadedMediaFile[];
  /** Release temporary files after storing or processing every media item. */
  cleanup(): Promise<void>;
}

export interface DownloadXFilesResult extends Omit<DownloadXResult, "media"> {
  media: DownloadedMediaFile[];
  cleanup(): Promise<void>;
  /** The post with its account, the video's source account and replies (null when fxtwitter gave none). */
  post?: SourcePost | null;
}

export interface DownloadedRemoteMediaFile {
  filePath: string;
  size: number;
  filename: string;
  contentType: string;
  cleanup(): Promise<void>;
}

async function bufferMediaFiles(media: DownloadedMediaFile[]): Promise<DownloadedXMedia[]> {
  return Promise.all(media.map(async ({ filePath, size, ...item }) => ({
    ...item, buffer: await fs.readFile(filePath),
  })));
}

/** yt-dlp is not on this server: links from TikTok, Facebook and X videos need it. */
export const YT_DLP_MISSING_MESSAGE = "yt-dlp belum terpasang di server, jadi video dari link ini tidak bisa di-download. App Admin: jalankan deploy/install-yt-dlp.sh atau isi YT_DLP_PATH (lihat Status sistem).";

export class VideoImportRejection extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VideoImportRejection";
  }
}

/**
 * The link gave no usable video or photo (the post could not be opened, or its video could not be
 * downloaded). Nothing is saved and nothing stands in: the content page asks the person to upload
 * the media and say what the content is (askForSource in the import_failed audit details).
 */
export class SourceMediaMissing extends VideoImportRejection {
  readonly askForSource = true;
  constructor(message: string) {
    super(message);
    this.name = "SourceMediaMissing";
  }
}

const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
const MAX_VIDEO_DURATION = 20 * 60;

/**
 * Optional browser impersonation for sites that block data-centre requests (TikTok).
 * Needs a yt-dlp build with curl_cffi (the standalone `yt-dlp_linux`), so it is opt-in:
 * YT_DLP_IMPERSONATE=chrome.
 */
export function ytDlpImpersonateArgs(env: Record<string, string | undefined> = process.env): string[] {
  const target = (env.YT_DLP_IMPERSONATE || "").trim();
  return /^[a-z0-9][a-z0-9.:-]{0,40}$/i.test(target) ? ["--impersonate", target] : [];
}

/** The newest copy deploy/install-yt-dlp.sh put in the checkout's .tools folder, or "". */
function toolsYtDlp(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    const tools = path.join(dir, ".tools");
    try {
      const copies = fsSync.readdirSync(tools).filter((name) => /^yt-dlp-\d{4}\.\d{2}\.\d{2}$/.test(name)).sort();
      if (copies.length) return path.join(tools, copies.at(-1)!);
    } catch { /* no .tools here */ }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return "";
}

export function ytDlpPath(): string {
  // YT_DLP_PATH or the desktop app's yt-dlp.exe first (platform layer), then the server's copies.
  const resolved = toolPath("yt-dlp");
  if (resolved !== "yt-dlp") return resolved;
  const paths = [toolsYtDlp(), "/usr/local/bin/yt-dlp", "/usr/bin/yt-dlp", "yt-dlp"];
  return paths.find((candidate) => candidate && (candidate === "yt-dlp" || fsSync.existsSync(candidate))) || "yt-dlp";
}

/**
 * The JavaScript runtime yt-dlp uses for YouTube/TikTok challenges (`--js-runtimes`): YT_DLP_JS_RUNTIME,
 * else the server's /usr/bin/node, else (Windows desktop, no Node installed) the bun.exe running this app.
 */
export function ytDlpJsRuntime(env: Record<string, string | undefined> = process.env): string {
  if (env.YT_DLP_JS_RUNTIME) return env.YT_DLP_JS_RUNTIME;
  if (!isWindows && fsSync.existsSync("/usr/bin/node")) return "node:/usr/bin/node";
  return /bun(\.exe)?$/i.test(process.execPath) ? `bun:${process.execPath}` : "node";
}

export class MediaProcessingService {
  async downloadVideoFromUrl(url: string): Promise<DownloadVideoResult> {
    const { cleanup, media, ...result } = await this.downloadVideoFileFromUrl(url);
    try {
      return { ...result, media: await bufferMediaFiles(media) };
    } finally { await cleanup(); }
  }

  /** Caller must invoke result.cleanup() in a finally block after consuming the files. */
  async downloadVideoFileFromUrl(url: string): Promise<DownloadVideoFileResult> {
    const source = parseVideoLink(url);
    if (isVideoPlatformDisabled(source)) throw new VideoImportRejection(DISABLED_VIDEO_PLATFORM_MESSAGE);
    if (!source || source.platform === "x") throw new VideoImportRejection("Link video tidak didukung.");
    url = source.url;
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ngomten-video-"));
    const cleanup = () => fs.rm(tempDir, { recursive: true, force: true });
    const binary = ytDlpPath();
    const commonArgs = ["--ignore-config", "--no-playlist", "--no-warnings", "--js-runtimes", ytDlpJsRuntime(), ...ytDlpImpersonateArgs()];
    try {
      const metadataOutput = await this.runBoundedYtDlp(binary, [
        ...commonArgs, "--dump-single-json", "--skip-download", url,
      ], tempDir, 90_000);
      const metadata = JSON.parse(metadataOutput) as Record<string, any>;
      if (metadata._type === "playlist" || metadata.is_live || ["is_live", "is_upcoming"].includes(metadata.live_status)) {
        throw new VideoImportRejection("Playlist dan live stream tidak didukung. Gunakan link ke satu video yang sudah selesai.");
      }
      if (typeof metadata.duration === "number" && metadata.duration > MAX_VIDEO_DURATION) {
        throw new VideoImportRejection("Video terlalu panjang. Batas impor adalah 20 menit.");
      }
      if (Math.max(metadata.filesize || 0, metadata.filesize_approx || 0) > MAX_VIDEO_BYTES) {
        throw new VideoImportRejection("Video terlalu besar. Batas impor adalah 300 MB.");
      }

      const downloadedPath = (await this.runBoundedYtDlp(binary, [
        ...commonArgs, "--max-filesize", "300M",
        "-f", "bestvideo+bestaudio/best", "-S", "res,fps,br",
        "--merge-output-format", "mp4", "--print", "after_move:filepath",
        "-o", path.join(tempDir, "source.%(ext)s"), url,
      ], tempDir, 15 * 60_000)).trim().split("\n").at(-1)?.trim();
      if (!downloadedPath || !downloadedPath.startsWith(`${tempDir}${path.sep}`)) throw new Error("Video tidak dapat di-download dari link ini.");
      const stat = await fs.stat(downloadedPath);
      if (stat.size === 0 || stat.size > MAX_VIDEO_BYTES) throw new VideoImportRejection("Video terlalu besar atau kosong. Batas impor adalah 300 MB.");
      const extension = path.extname(downloadedPath).toLowerCase();
      if (![".mp4", ".webm", ".mkv", ".mov"].includes(extension)) throw new VideoImportRejection("Format video dari sumber tidak didukung.");
      const probed = await this.probeMedia(downloadedPath, extension.slice(1));
      if (probed.duration && probed.duration > MAX_VIDEO_DURATION) throw new VideoImportRejection("Video terlalu panjang. Batas impor adalah 20 menit.");
      if (!probed.width || !probed.height) throw new VideoImportRejection("File dari sumber tidak berisi video yang dapat diproses.");
      const externalId = typeof metadata.id === "string" ? metadata.id : undefined;
      const title = typeof metadata.title === "string" ? metadata.title.trim().slice(0, 512) : "";
      const description = typeof metadata.description === "string" ? metadata.description.trim().slice(0, 12_000) : "";
      const usableTitle = /^TikTok video #\d+$/i.test(title) ? "" : title;
      return {
        cleanup,
        externalId,
        title,
        text: [usableTitle, description].filter(Boolean).join("\n\n"),
        authorName: typeof metadata.uploader === "string" ? metadata.uploader : undefined,
        media: [{
          type: "video",
          filePath: downloadedPath,
          size: stat.size,
          filename: `video-${externalId || "source"}-${Date.now()}${extension}`.replace(/[^a-zA-Z0-9._-]/g, "_"),
          contentType: extension === ".webm" ? "video/webm" : extension === ".mov" ? "video/quicktime" : extension === ".mkv" ? "video/x-matroska" : "video/mp4",
          width: probed.width,
          height: probed.height,
          duration: probed.duration,
          metadata: { provider: "yt-dlp", sourceUrl: url, byteSize: stat.size, probe: probed },
        }],
      };
    } catch (error) {
      await cleanup();
      throw error;
    }
  }

  private runBoundedYtDlp(binary: string, args: string[], tempDir: string, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawnTool(binary, args, { group: true });
      let stdout = "";
      let stderr = "";
      let limitError = "";
      const stop = (reason: string) => {
        limitError = reason;
        killTree(proc);
      };
      const timeout = setTimeout(() => stop("Download video melewati batas waktu."), timeoutMs);
      const sizeCheck = setInterval(async () => {
        try {
          const files = await fs.readdir(tempDir);
          const sizes = await Promise.all(files.map(async (name) => (await fs.stat(path.join(tempDir, name))).size));
          if (sizes.reduce((total, size) => total + size, 0) > MAX_VIDEO_BYTES * 2) stop("Video terlalu besar. Batas impor adalah 300 MB.");
        } catch { /* A completed download may remove temporary fragments. */ }
      }, 2000);
      const finish = () => { clearTimeout(timeout); clearInterval(sizeCheck); };
      proc.stdout!.on("data", (chunk) => {
        stdout += chunk.toString();
        if (stdout.length > 8 * 1024 * 1024) stop("Metadata video terlalu besar.");
      });
      proc.stderr!.on("data", (chunk) => { stderr = (stderr + chunk.toString()).slice(-16_000); });
      proc.on("error", (error: NodeJS.ErrnoException) => {
        finish();
        // Not installed: no point retrying, and the person should see what to install.
        reject(error.code === "ENOENT" ? new VideoImportRejection(YT_DLP_MISSING_MESSAGE) : error);
      });
      proc.on("close", (code) => {
        finish();
        if (code === 0 && !limitError) resolve(stdout);
        else if (limitError) reject(new VideoImportRejection(limitError));
        else reject(new Error(stderr.trim().split("\n").at(-1) || "Video tidak dapat di-download dari sumber ini."));
      });
    });
  }

  /**
   * Download highest resolution media from X / Twitter URL using yt-dlp and direct fallbacks
   */
  async downloadMediaFromX(url: string): Promise<DownloadXResult> {
    const { cleanup, media, ...result } = await this.downloadMediaFilesFromX(url);
    try {
      return { ...result, media: await bufferMediaFiles(media) };
    } finally { await cleanup(); }
  }

  async downloadMediaFilesFromX(url: string): Promise<DownloadXFilesResult> {
    const trimmed = url.trim();
    const match = trimmed.match(/(?:twitter\.com|x\.com)\/([a-zA-Z0-9_]+)\/status\/(\d+)/i);
    const username = match ? match[1] : "twitter_user";
    const tweetId = match ? match[2] : String(Date.now());

    let tweetText = "";
    let authorName = username;
    let authorUsername = username;
    const media: DownloadedMediaFile[] = [];
    const cleanups: Array<() => Promise<void>> = [];
    const cleanup = async () => { await Promise.all(cleanups.map((release) => release())); };
    try {
      let metadata: Record<string, any> = {};
      let post: SourcePost | null = null;
      // The v2 answer's post: its media is used when v1 answers 404 (20 Dec 2026, see step 1).
      let conversationStatus: any = null;

      // 0. The post with its replies (fxtwitter v2): the caption's source, the credit and origin
      // suggestions (an uploader's "Yep" to "Is this ai?"). Best effort: media never waits on it.
      try {
        const conversation = await fetch(`https://api.fxtwitter.com/2/conversation/${tweetId}`, {
          headers: { "User-Agent": "Ngomten/1.0" },
          signal: AbortSignal.timeout(20_000),
        });
        if (conversation.ok) {
          const answer = (await conversation.json()) as any;
          post = sourcePostFromFxtwitter(answer, trimmed);
          conversationStatus = answer?.status ?? null;
        }
      } catch (err) {
        console.warn("fxtwitter conversation fetch error:", err);
      }

      // 1. Fetch metadata from fxtwitter
      try {
        const fxRes = await fetch(`https://api.fxtwitter.com/${username}/status/${tweetId}`, {
          headers: { "User-Agent": "Ngomten/1.0" },
          signal: AbortSignal.timeout(90_000),
        });
        let data: any = null;
        if (fxRes.ok) {
          data = (await fxRes.json()) as any;
          if (!post) post = sourcePostFromFxtwitter(data, trimmed);
        }
        // fxtwitter's v1 answers 404 for some public posts its v2 conversation API still serves
        // (CHAINSAWMAN_PR trailer, 20 Dec 2026); v2's post has the same text, author and media fields.
        if (!data?.tweet && conversationStatus) data = { tweet: conversationStatus };
        if (data?.tweet) {
          tweetText = data.tweet.text || "";
          authorName = data.tweet.author?.name || username;
          authorUsername = data.tweet.author?.screen_name || username;
          metadata = {
            likes: data.tweet.likes,
            retweets: data.tweet.retweets ?? data.tweet.reposts,
            replies: data.tweet.replies,
            createdAt: data.tweet.created_at,
          };

          // Try downloading videos from fxtwitter metadata if available
          if (data.tweet.media?.videos && data.tweet.media.videos.length > 0) {
            for (let i = 0; i < data.tweet.media.videos.length; i++) {
              const vid = data.tweet.media.videos[i];
              try {
                const dl = await this.downloadRemoteMediaFile(vid.url);
                cleanups.push(dl.cleanup);
                const probed = await this.probeMedia(dl.filePath, "mp4");
                media.push({
                  type: "video",
                  filePath: dl.filePath,
                  size: dl.size,
                  filename: `x-video-${tweetId}-${i + 1}.mp4`,
                  contentType: dl.contentType || "video/mp4",
                  width: probed.width ?? vid.width,
                  height: probed.height ?? vid.height,
                  duration: probed.duration ?? vid.duration,
                  metadata: { provider: "fxtwitter", mediaIndex: i, sourceUrl: vid.url, probe: probed },
                });
              } catch (dlErr) {
                console.warn("Failed to download video from fxtwitter URL, will try yt-dlp", dlErr);
              }
            }
          }

          // If photos are present, download each in highest resolution (?name=orig)
          if (data.tweet.media?.photos && data.tweet.media.photos.length > 0) {
            for (let i = 0; i < data.tweet.media.photos.length; i++) {
              const photo = data.tweet.media.photos[i];
              let photoUrl = photo.url;
              if (photoUrl.includes("pbs.twimg.com") && !photoUrl.includes("name=orig")) {
                const parsed = new URL(photoUrl);
                parsed.searchParams.set("name", "orig");
                photoUrl = parsed.toString();
              }
              try {
                const dl = await this.downloadRemoteMediaFile(photoUrl);
                cleanups.push(dl.cleanup);
                const probed = await this.probeMedia(dl.filePath, "jpg");
                media.push({
                  type: "image",
                  filePath: dl.filePath,
                  size: dl.size,
                  filename: `x-photo-${tweetId}-${i + 1}.jpg`,
                  contentType: dl.contentType,
                  width: probed.width ?? photo.width,
                  height: probed.height ?? photo.height,
                  metadata: { provider: "fxtwitter", mediaIndex: i, sourceUrl: photoUrl, probe: probed },
                });
              } catch (err) {
                console.warn("Failed to download photo from X", photoUrl, err);
              }
            }
          }
        }
      } catch (err) {
        console.warn("fxtwitter metadata fetch error:", err);
      }

      // 2. If no video was found via the API, try yt-dlp. Photos should not
      // prevent a video fallback, and a direct API failure must not lose media.
      if (!media.some((item) => item.type === "video")) {
        const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ngomten-x-"));
        cleanups.push(() => fs.rm(tmpDir, { recursive: true, force: true }));
        const outTemplate = path.join(tmpDir, "%(id)s.%(ext)s");

        try {
          await this.runBoundedYtDlp(ytDlpPath(), [
            "--ignore-config", "--max-filesize", "300M", ...ytDlpImpersonateArgs(),
            "-f",
            "bestvideo+bestaudio/best",
            "-S",
            "res,fps,br",
            "--merge-output-format",
            "mp4",
            "--no-playlist",
            "--no-warnings",
            "-o",
            outTemplate,
            trimmed,
          ], tmpDir, 15 * 60_000);

          const files = await fs.readdir(tmpDir);
          for (const file of files) {
            const filePath = path.join(tmpDir, file);
            const stat = await fs.stat(filePath);
            if (stat.isFile()) {
              if (stat.size === 0 || stat.size > MAX_VIDEO_BYTES) throw new VideoImportRejection("Video terlalu besar atau kosong. Batas impor adalah 300 MB.");
              const ext = path.extname(file).toLowerCase();
              const isVid = [".mp4", ".mov", ".webm", ".mkv"].includes(ext);
              const probed = await this.probeMedia(filePath, ext.replace(".", ""));
              media.push({
                type: isVid ? "video" : "image",
                filePath,
                size: stat.size,
                filename: `x-dl-${tweetId}-${file}`,
                contentType: isVid ? this.mimeForExtension(ext) : this.mimeForExtension(ext),
                width: probed.width,
                height: probed.height,
                duration: probed.duration,
                metadata: {
                  provider: "yt-dlp",
                  sourceUrl: trimmed,
                  byteSize: stat.size,
                  probe: probed,
                },
              });
            }
          }
        } catch (ytErr) {
          console.warn("yt-dlp attempt finished:", ytErr);
        }
      }

      return {
        cleanup,
        tweetText: tweetText || `X Post from @${username}`,
        authorName,
        authorUsername,
        media,
        metadata,
        post,
      };
    } catch (error) {
      await cleanup();
      throw error;
    }
  }

  /**
   * Download a remote URL into a buffer and detect mime-type
   */
  async downloadRemoteMedia(url: string): Promise<{
    buffer: Buffer;
    contentType: string;
    filename: string;
  }> {
    const result = await this.downloadRemoteMediaFile(url);
    try {
      return { buffer: await fs.readFile(result.filePath), contentType: result.contentType, filename: result.filename };
    } finally { await result.cleanup(); }
  }

  async downloadRemoteMediaFile(url: string): Promise<DownloadedRemoteMediaFile> {
    const signal = AbortSignal.timeout(15 * 60_000);
    // Media URLs come from third-party answers (fxtwitter): public addresses only, redirects re-checked.
    const res = await publicFetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal,
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`Failed to download media from ${url}: ${res.status} ${res.statusText}`);
    }
    if (Number(res.headers.get("content-length")) > MAX_VIDEO_BYTES) {
      await res.body?.cancel();
      throw new VideoImportRejection("Media terlalu besar. Batas impor adalah 300 MB.");
    }
    if (!res.body) throw new Error("Media response has no body");
    const contentType = res.headers.get("content-type") || "application/octet-stream";
    let filename = path.basename(new URL(url).pathname);
    if (!filename || filename.length < 3) {
      const ext = contentType.includes("png") ? "png"
        : contentType.includes("jpeg") || contentType.includes("jpg") ? "jpg"
        : contentType.includes("mp4") ? "mp4" : contentType.includes("webp") ? "webp" : "bin";
      filename = `media-${Date.now()}.${ext}`;
    }
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ngomten-remote-"));
    const cleanup = () => fs.rm(tempDir, { recursive: true, force: true });
    const filePath = path.join(tempDir, `source${path.extname(filename) || ".bin"}`);
    let size = 0;
    try {
      await pipeline(
        Readable.fromWeb(res.body as import("node:stream/web").ReadableStream),
        new Transform({
          transform(chunk, _encoding, callback) {
            size += chunk.length;
            callback(size > MAX_VIDEO_BYTES
              ? new VideoImportRejection("Media terlalu besar. Batas impor adalah 300 MB.") : null, chunk);
          },
        }),
        fsSync.createWriteStream(filePath),
        { signal },
      );
      return { filePath, size, filename, contentType, cleanup };
    } catch (error) {
      await cleanup();
      throw error;
    }
  }

  /** Probe media with structured ffprobe output, retaining an ffmpeg fallback. */
  async probeMedia(inputPathOrBuffer: string | Buffer, extHint: string = "mp4"): Promise<MediaMetadata> {
    let tmpFile: string | null = null;
    let filePath: string;

    if (Buffer.isBuffer(inputPathOrBuffer)) {
      const tempPath = path.join(os.tmpdir(), `probe-${Date.now()}.${extHint}`);
      tmpFile = tempPath;
      await fs.writeFile(tempPath, inputPathOrBuffer);
      filePath = tempPath;
    } else {
      filePath = inputPathOrBuffer;
    }

    try {
      try {
        const output = await this.runCommand(toolPath("ffprobe") === "ffprobe" ? ffprobeInstaller.path || "ffprobe" : toolPath("ffprobe"), [
          "-v", "error", "-print_format", "json", "-show_format", "-show_streams", filePath,
        ]);
        return this.parseFfprobeOutput(JSON.parse(output), filePath);
      } catch {
        const output = await this.runCommand("ffmpeg", ["-i", filePath, "-hide_banner"]);
        return this.parseFfmpegOutput(output, filePath);
      }
    } catch (err: any) {
      // ffmpeg outputs file info to stderr and exits with error code 1 when no output file is provided
      const output = (err.stderr || "") + (err.stdout || "") + (err.message || "");
      return this.parseFfmpegOutput(output, filePath);
    } finally {
      if (tmpFile) {
        await fs.unlink(tmpFile).catch(() => {});
      }
    }
  }

  /**
   * Extract video thumbnail at given timestamp
   */
  async extractVideoThumbnail(
    inputPath: string,
    outputPath: string,
    timestampSeconds: number = 1
  ): Promise<string> {
    await this.runCommand("ffmpeg", [
      "-y",
      "-ss",
      String(timestampSeconds),
      "-i",
      inputPath,
      "-vframes",
      "1",
      "-q:v",
      "2",
      outputPath,
    ]);
    return outputPath;
  }

  /**
   * Normalize video to standardized MP4 H.264 / AAC format
   */
  async normalizeVideo(
    inputPath: string,
    outputPath: string,
    options: {
      width?: number;
      height?: number;
      fps?: number;
    } = {}
  ): Promise<string> {
    const width = options.width || 1080;
    const height = options.height || 1920;
    const scaleFilter = `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`;

    await this.runCommand("ffmpeg", [
      "-y",
      "-i",
      inputPath,
      "-vf",
      scaleFilter,
      ...(options.fps ? ["-r", String(options.fps)] : []),
      "-c:v",
      "libx264",
      "-preset",
      process.env.VIDEO_X264_PRESET || "medium",
      "-crf",
      process.env.VIDEO_CRF || "20",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      outputPath,
    ]);

    return outputPath;
  }

  private parseFfmpegOutput(text: string, filePath: string): MediaMetadata {
    const ext = path.extname(filePath).toLowerCase();
    const isVideo = [".mp4", ".mov", ".webm", ".mkv", ".avi"].includes(ext);

    let width: number | undefined;
    let height: number | undefined;
    let duration: number | undefined;

    // Stream #0:0... Video: ..., 1080x1920 [SAR 1:1 DAR 9:16]...
    const resMatch = text.match(/Video:.*?,\s*(\d{2,5})x(\d{2,5})/);
    if (resMatch) {
      width = parseInt(resMatch[1], 10);
      height = parseInt(resMatch[2], 10);
    }

    // Duration: 00:00:15.24, start: ...
    const durMatch = text.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}\.\d{2})/);
    if (durMatch) {
      const hours = parseInt(durMatch[1], 10);
      const minutes = parseInt(durMatch[2], 10);
      const seconds = parseFloat(durMatch[3]);
      duration = hours * 3600 + minutes * 60 + seconds;
    }

    const mimeType = isVideo
      ? ext === ".mov"
        ? "video/quicktime"
        : ext === ".webm"
        ? "video/webm"
        : "video/mp4"
      : ext === ".png"
      ? "image/png"
      : ext === ".webp"
      ? "image/webp"
      : ext === ".gif"
      ? "image/gif"
      : "image/jpeg";

    return {
      width,
      height,
      duration,
      format: ext.replace(/^\./, ""),
      mimeType,
    };
  }

  private parseFfprobeOutput(data: any, filePath: string): MediaMetadata {
    const streams = Array.isArray(data?.streams) ? data.streams : [];
    const video = streams.find((stream: any) => stream.codec_type === "video");
    const audio = streams.some((stream: any) => stream.codec_type === "audio");
    const parseRate = (value: unknown): number | undefined => {
      if (typeof value !== "string" || !value.includes("/")) return undefined;
      const [n, d] = value.split("/").map(Number);
      return Number.isFinite(n) && Number.isFinite(d) && d !== 0 ? n / d : undefined;
    };
    const duration = Number(data?.format?.duration ?? video?.duration);
    const bitrate = Number(data?.format?.bit_rate ?? video?.bit_rate);
    const rotation = Number(video?.tags?.rotate ?? video?.side_data_list?.find((x: any) => x.rotation !== undefined)?.rotation);
    const ext = path.extname(filePath).toLowerCase();
    return {
      width: Number.isFinite(video?.width) ? Number(video.width) : undefined,
      height: Number.isFinite(video?.height) ? Number(video.height) : undefined,
      duration: Number.isFinite(duration) ? duration : undefined,
      format: String(data?.format?.format_name || ext.replace(/^\./, "")),
      mimeType: this.mimeForExtension(ext),
      codec: video?.codec_name,
      fps: parseRate(video?.avg_frame_rate) ?? parseRate(video?.r_frame_rate),
      bitrate: Number.isFinite(bitrate) ? bitrate : undefined,
      rotation: Number.isFinite(rotation) ? rotation : undefined,
      hasAudio: audio,
      pixelFormat: video?.pix_fmt,
      colorSpace: video?.color_space,
    };
  }

  private mimeForExtension(extension: string): string {
    const ext = extension.toLowerCase();
    if (ext === ".webm") return "video/webm";
    if (ext === ".mov") return "video/quicktime";
    if (ext === ".png") return "image/png";
    if (ext === ".webp") return "image/webp";
    if (ext === ".gif") return "image/gif";
    return ext === ".mp4" || ext === ".mkv" ? "video/mp4" : "image/jpeg";
  }

  private runCommand(cmd: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawnTool(cmd === "ffmpeg" || cmd === "ffprobe" ? toolPath(cmd) : cmd, cmd === "ffmpeg" ? forThisMachine(args) : args);
      let stdout = "";
      let stderr = "";

      proc.stdout!.on("data", (data) => (stdout += data.toString()));
      proc.stderr!.on("data", (data) => (stderr += data.toString()));

      proc.on("close", (code) => {
        if (code === 0) {
          resolve(stdout);
        } else {
          const err: any = new Error(`Command ${cmd} exited with code ${code}`);
          err.stdout = stdout;
          err.stderr = stderr;
          reject(err);
        }
      });

      proc.on("error", (err) => reject(err));
    });
  }
}

export const mediaProcessingService = new MediaProcessingService();
