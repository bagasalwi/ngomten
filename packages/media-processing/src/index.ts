import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import os from "node:os";

export interface MediaMetadata {
  width?: number;
  height?: number;
  duration?: number;
  format?: string;
  mimeType: string;
}

export interface DownloadedXMedia {
  type: "video" | "image";
  buffer: Buffer;
  filename: string;
  contentType: string;
  width?: number;
  height?: number;
  duration?: number;
}

export interface DownloadXResult {
  tweetText: string;
  authorName: string;
  authorUsername: string;
  media: DownloadedXMedia[];
  metadata: Record<string, any>;
}

export class MediaProcessingService {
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
                  contentType: "video/mp4",
                  width: probed.width || vid.width || 1080,
                  height: probed.height || vid.height || 1920,
                  duration: probed.duration || vid.duration || 10,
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
                  width: probed.width || photo.width,
                  height: probed.height || photo.height,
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

    // 2. If no media was found yet via API, try yt-dlp (great for embedded videos)
    if (media.length === 0) {
      const tmpDir = path.join(os.tmpdir(), `ytdl-${Date.now()}`);
      await fs.mkdir(tmpDir, { recursive: true });
      const outTemplate = path.join(tmpDir, "%(id)s.%(ext)s");

      try {
        const standardPaths = [
          process.env.YT_DLP_PATH,
          "/home/bagas/.local/bin/yt-dlp",
          "/usr/local/bin/yt-dlp",
          "/usr/bin/yt-dlp",
          "yt-dlp",
        ].filter(Boolean) as string[];

        let ytDlpBin = "yt-dlp";
        for (const p of standardPaths) {
          if (p === "yt-dlp" || fsSync.existsSync(p)) {
            ytDlpBin = p;
            break;
          }
        }
        await this.runCommand(ytDlpBin, [
          "-f",
          "bestvideo+bestaudio/best",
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
            media.push({
              type: isVid ? "video" : "image",
              buffer,
              filename: `x-dl-${tweetId}-${file}`,
              contentType: isVid ? "video/mp4" : "image/jpeg",
              width: probed.width,
              height: probed.height,
              duration: probed.duration,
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

  /**
   * Probe video or image metadata using ffmpeg
   */
  async probeMedia(inputPathOrBuffer: string | Buffer, extHint: string = "mp4"): Promise<MediaMetadata> {
    let tmpFile: string | null = null;
    let filePath: string;

    if (Buffer.isBuffer(inputPathOrBuffer)) {
      tmpFile = path.join(os.tmpdir(), `probe-${Date.now()}.${extHint}`);
      await fs.writeFile(tmpFile, inputPathOrBuffer);
      filePath = tmpFile;
    } else {
      filePath = inputPathOrBuffer;
    }

    try {
      const output = await this.runCommand("ffmpeg", ["-i", filePath, "-hide_banner"]);
      return this.parseFfmpegOutput(output, filePath);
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
    const fps = options.fps || 30;

    const scaleFilter = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`;

    await this.runCommand("ffmpeg", [
      "-y",
      "-i",
      inputPath,
      "-vf",
      scaleFilter,
      "-r",
      String(fps),
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "23",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-pix_fmt",
      "yuv420p",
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
