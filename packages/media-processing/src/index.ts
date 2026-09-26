import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import os from "node:os";
import ffprobeInstaller from "@ffprobe-installer/ffprobe";
import { parseVideoLink } from "@mokusocial/shared";
export { rankVideoFormats, resolveVideoExportQuality } from "./quality";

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

export class VideoImportRejection extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VideoImportRejection";
  }
}

const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
const MAX_VIDEO_DURATION = 20 * 60;

function ytDlpPath(): string {
  const paths = [process.env.YT_DLP_PATH, path.resolve(process.cwd(), ".tools/yt-dlp-2026.08.19"), "/usr/local/bin/yt-dlp", "/usr/bin/yt-dlp", "yt-dlp"];
  return paths.find((candidate) => candidate && (candidate === "yt-dlp" || fsSync.existsSync(candidate))) || "yt-dlp";
}

export class MediaProcessingService {
  async downloadVideoFromUrl(url: string): Promise<DownloadVideoResult> {
    const source = parseVideoLink(url);
    if (!source || source.platform === "x") throw new VideoImportRejection("Link video tidak didukung.");
    url = source.url;
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-video-"));
    const binary = ytDlpPath();
    const commonArgs = ["--ignore-config", "--no-playlist", "--no-warnings", "--js-runtimes", "node:/usr/bin/node"];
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
      if (!downloadedPath || !downloadedPath.startsWith(`${tempDir}${path.sep}`)) throw new Error("Video tidak dapat diunduh dari link ini.");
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
        externalId,
        title,
        text: [usableTitle, description].filter(Boolean).join("\n\n"),
        authorName: typeof metadata.uploader === "string" ? metadata.uploader : undefined,
        media: [{
          type: "video",
          buffer: await fs.readFile(downloadedPath),
          filename: `video-${externalId || "source"}-${Date.now()}${extension}`.replace(/[^a-zA-Z0-9._-]/g, "_"),
          contentType: extension === ".webm" ? "video/webm" : extension === ".mov" ? "video/quicktime" : extension === ".mkv" ? "video/x-matroska" : "video/mp4",
          width: probed.width,
          height: probed.height,
          duration: probed.duration,
          metadata: { provider: "yt-dlp", sourceUrl: url, byteSize: stat.size, probe: probed },
        }],
      };
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  }

  private runBoundedYtDlp(binary: string, args: string[], tempDir: string, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn(binary, args, { detached: true });
      let stdout = "";
      let stderr = "";
      let limitError = "";
      const stop = (reason: string) => {
        limitError = reason;
        if (proc.pid) {
          try { process.kill(-proc.pid, "SIGKILL"); } catch { proc.kill("SIGKILL"); }
        }
      };
      const timeout = setTimeout(() => stop("Unduhan video melewati batas waktu."), timeoutMs);
      const sizeCheck = setInterval(async () => {
        try {
          const files = await fs.readdir(tempDir);
          const sizes = await Promise.all(files.map(async (name) => (await fs.stat(path.join(tempDir, name))).size));
          if (sizes.reduce((total, size) => total + size, 0) > MAX_VIDEO_BYTES * 2) stop("Video terlalu besar. Batas impor adalah 300 MB.");
        } catch { /* A completed download may remove temporary fragments. */ }
      }, 2000);
      const finish = () => { clearTimeout(timeout); clearInterval(sizeCheck); };
      proc.stdout.on("data", (chunk) => {
        stdout += chunk.toString();
        if (stdout.length > 8 * 1024 * 1024) stop("Metadata video terlalu besar.");
      });
      proc.stderr.on("data", (chunk) => { stderr = (stderr + chunk.toString()).slice(-16_000); });
      proc.on("error", (error) => { finish(); reject(error); });
      proc.on("close", (code) => {
        finish();
        if (code === 0 && !limitError) resolve(stdout);
        else if (limitError) reject(new VideoImportRejection(limitError));
        else reject(new Error(stderr.trim().split("\n").at(-1) || "Video tidak dapat diunduh dari sumber ini."));
      });
    });
  }

  /**
   * Download highest resolution media from X / Twitter URL using yt-dlp and direct fallbacks
   */
  async downloadMediaFromX(url: string): Promise<DownloadXResult> {
    const trimmed = url.trim();
    const match = trimmed.match(/(?:twitter\.com|x\.com)\/([a-zA-Z0-9_]+)\/status\/(\d+)/i);
    const username = match ? match[1] : "twitter_user";
    const tweetId = match ? match[2] : String(Date.now());

    let tweetText = "";
    let authorName = username;
    let authorUsername = username;
    const media: DownloadedXMedia[] = [];
    let metadata: Record<string, any> = {};

    // 1. Fetch metadata from fxtwitter
    try {
      const fxRes = await fetch(`https://api.fxtwitter.com/${username}/status/${tweetId}`, {
        headers: { "User-Agent": "Mokusocial/1.0" },
      });
      if (fxRes.ok) {
        const data = (await fxRes.json()) as any;
        if (data.tweet) {
          tweetText = data.tweet.text || "";
          authorName = data.tweet.author?.name || username;
          authorUsername = data.tweet.author?.screen_name || username;
          metadata = {
            likes: data.tweet.likes,
            retweets: data.tweet.retweets,
            replies: data.tweet.replies,
            createdAt: data.tweet.created_at,
          };

          // Try downloading videos from fxtwitter metadata if available
          if (data.tweet.media?.videos && data.tweet.media.videos.length > 0) {
            for (let i = 0; i < data.tweet.media.videos.length; i++) {
              const vid = data.tweet.media.videos[i];
              try {
                const dl = await this.downloadRemoteMedia(vid.url);
                const probed = await this.probeMedia(dl.buffer, "mp4");
                media.push({
                  type: "video",
                  buffer: dl.buffer,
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
                const dl = await this.downloadRemoteMedia(photoUrl);
                const probed = await this.probeMedia(dl.buffer, "jpg");
                media.push({
                  type: "image",
                  buffer: dl.buffer,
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
      }
    } catch (err) {
      console.warn("fxtwitter metadata fetch error:", err);
    }

    // 2. If no video was found via the API, try yt-dlp. Photos should not
    // prevent a video fallback, and a direct API failure must not lose media.
    if (!media.some((item) => item.type === "video")) {
      const tmpDir = path.join(os.tmpdir(), `ytdl-${Date.now()}`);
      await fs.mkdir(tmpDir, { recursive: true });
      const outTemplate = path.join(tmpDir, "%(id)s.%(ext)s");

      try {
        await this.runCommand(ytDlpPath(), [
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
        ]);

        const files = await fs.readdir(tmpDir);
        for (const file of files) {
          const filePath = path.join(tmpDir, file);
          const stat = await fs.stat(filePath);
          if (stat.isFile()) {
            const buffer = await fs.readFile(filePath);
            const ext = path.extname(file).toLowerCase();
            const isVid = [".mp4", ".mov", ".webm", ".mkv"].includes(ext);
            const probed = await this.probeMedia(filePath, ext.replace(".", ""));
            const stat = await fs.stat(filePath);
            media.push({
              type: isVid ? "video" : "image",
              buffer,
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
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    }

    return {
      tweetText: tweetText || `X Post from @${username}`,
      authorName,
      authorUsername,
      media,
      metadata,
    };
  }

  /**
   * Download a remote URL into a buffer and detect mime-type
   */
  async downloadRemoteMedia(url: string): Promise<{
    buffer: Buffer;
    contentType: string;
    filename: string;
  }> {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });

    if (!res.ok) {
      throw new Error(`Failed to download media from ${url}: ${res.status} ${res.statusText}`);
    }

    const contentType = res.headers.get("content-type") || "application/octet-stream";
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // derive filename
    let filename = path.basename(new URL(url).pathname);
    if (!filename || filename.length < 3) {
      const ext = contentType.includes("png")
        ? "png"
        : contentType.includes("jpeg") || contentType.includes("jpg")
        ? "jpg"
        : contentType.includes("mp4")
        ? "mp4"
        : contentType.includes("webp")
        ? "webp"
        : "bin";
      filename = `media-${Date.now()}.${ext}`;
    }

    return { buffer, contentType, filename };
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
        const output = await this.runCommand(process.env.FFPROBE_PATH || ffprobeInstaller.path || "ffprobe", [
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
      const proc = spawn(cmd, args);
      let stdout = "";
      let stderr = "";

      proc.stdout.on("data", (data) => (stdout += data.toString()));
      proc.stderr.on("data", (data) => (stderr += data.toString()));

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
