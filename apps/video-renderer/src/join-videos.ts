/**
 * "Gabung video" (Gambar / Video in the Reels editor): several source videos of one content, one
 * after another, as one new source video. Everything that works on a video (every design, subtitles,
 * the cover, Potong and Belah) then works on it unchanged. The first video sets the frame (its size,
 * at most 1920 on the longer side); a video of another shape is fitted inside it over a blurred copy
 * of itself. 30 fps, H.264 + AAC; a video without sound is joined with silence.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { blurBackdropFilter } from "@ngomten/template-engine";
import { ON_THE_PICTURE } from "@ngomten/template-engine/src/reel-audio";
import { JOIN_VIDEOS_MAX, JOIN_VIDEOS_MAX_SECONDS, JOIN_VIDEOS_MIN } from "@ngomten/shared/src/join-videos";
import { removeDir } from "@ngomten/shared/src/platform";

export interface JoinClip { path: string; width: number; height: number; duration: number; hasAudio: boolean }

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
const n = (value: number) => String(Math.round(value * 1000) / 1000);

/** The joined video's frame: the first video's, its longer side at most 1920. */
export function joinFrame(first: Pick<JoinClip, "width" | "height">): { width: number; height: number } {
  const scale = Math.min(1, 1920 / Math.max(first.width, first.height));
  return { width: even(first.width * scale), height: even(first.height * scale) };
}

export function joinVideosArgs(clips: JoinClip[], output: string): string[] {
  const { width, height } = joinFrame(clips[0]);
  const steps = clips.flatMap((clip, i) => {
    const length = n(clip.duration), start = `[${i}:v:0]setpts=PTS-STARTPTS,fps=30,setsar=1`;
    const sameShape = Math.abs(clip.width / clip.height - width / height) < 0.01;
    // Held to its own length: a stream that ends early (or late) must not move the next video.
    const end = `tpad=stop_mode=clone:stop_duration=1,trim=0:${length},setpts=PTS-STARTPTS,format=yuv420p[v${i}]`;
    const video = sameShape ? [`${start},scale=${width}:${height}:flags=lanczos,setsar=1,${end}`]
      : [
        `${start},split[a${i}][b${i}]`,
        `[a${i}]${blurBackdropFilter(24, 2, width, height)},setsar=1[bg${i}]`,
        `[b${i}]scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,setsar=1[fg${i}]`,
        `[bg${i}][fg${i}]overlay=(W-w)/2:(H-h)/2,${end}`,
      ];
    const sound = clip.hasAudio ? `[${i}:a:0]${ON_THE_PICTURE},aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${length},atrim=0:${length}`
      : `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:${length},aformat=sample_fmts=fltp:channel_layouts=stereo`;
    return [...video, `${sound}[s${i}]`];
  });
  steps.push(`${clips.map((_, i) => `[v${i}][s${i}]`).join("")}concat=n=${clips.length}:v=1:a=1[v][a]`);
  return [
    "-y", "-hide_banner", "-nostdin", ...clips.flatMap((clip) => ["-i", clip.path]),
    "-filter_complex", steps.join(";"), "-map", "[v]", "-map", "[a]",
    // Close to the originals: the reel's own render encodes it once more.
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output,
  ];
}

export interface JoinPayload { contentId: string; assetIds: string[]; joinedId: string; userId?: string }
interface JoinAsset { id: string; contentId: string; type: string; role?: string | null; storageKey: string; originalFilename?: string | null }
export interface JoinDeps {
  findAsset(id: string): Promise<JoinAsset | undefined>;
  materialize(storageKey: string): Promise<{ filePath: string; cleanup(): Promise<void> }>;
  probe(file: string): Promise<Omit<JoinClip, "path"> | null>;
  run(args: string[]): Promise<void>;
  putFile(storageKey: string, file: string, mimeType: string): Promise<unknown>;
  insertAsset(row: Record<string, unknown>): Promise<unknown>;
}

/** Joins the payload's videos into the asset `joinedId`; a job that runs again finds it made and stops. */
export async function joinVideos(payload: JoinPayload, deps: JoinDeps): Promise<{ assetId: string; created: boolean }> {
  if (await deps.findAsset(payload.joinedId)) return { assetId: payload.joinedId, created: false };
  if (payload.assetIds.length < JOIN_VIDEOS_MIN || payload.assetIds.length > JOIN_VIDEOS_MAX) throw new Error(`Pilih ${JOIN_VIDEOS_MIN}–${JOIN_VIDEOS_MAX} video untuk digabung.`);
  const work = await fs.mkdtemp(path.join(os.tmpdir(), "ngomten-join-"));
  const files: Array<{ filePath: string; cleanup(): Promise<void> }> = [];
  try {
    const clips: JoinClip[] = [];
    const names: string[] = [];
    // The same video may be joined twice: its file is fetched once.
    const local = new Map<string, JoinClip>();
    for (const id of payload.assetIds) {
      const asset = await deps.findAsset(id);
      if (!asset || asset.contentId !== payload.contentId || asset.type !== "video" || asset.role === "render") throw new Error("Salah satu video tidak ditemukan di konten ini. Muat ulang halaman lalu pilih lagi.");
      let clip = local.get(id);
      if (!clip) {
        const file = await deps.materialize(asset.storageKey);
        files.push(file);
        const probed = await deps.probe(file.filePath);
        if (!probed) throw new Error(`Video "${asset.originalFilename || asset.id}" tidak dapat dibaca.`);
        clip = { path: file.filePath, ...probed };
        local.set(id, clip);
      }
      clips.push(clip);
      names.push(asset.originalFilename || asset.id);
    }
    const seconds = clips.reduce((sum, clip) => sum + clip.duration, 0);
    if (seconds > JOIN_VIDEOS_MAX_SECONDS) throw new Error(`Total video maksimal ${JOIN_VIDEOS_MAX_SECONDS / 60} menit.`);
    const output = path.join(work, "joined.mp4");
    await deps.run(joinVideosArgs(clips, output));
    const made = await deps.probe(output);
    if (!made) throw new Error("Video gabungan tidak berhasil dibuat.");
    const storageKey = `content/${payload.contentId}/source/${payload.joinedId}.mp4`;
    await deps.putFile(storageKey, output, "video/mp4");
    let at = 0;
    await deps.insertAsset({
      id: payload.joinedId, contentId: payload.contentId, role: "source", type: "video", mimeType: "video/mp4", storageKey,
      originalFilename: `Gabungan ${clips.length} video.mp4`, width: made.width, height: made.height, duration: made.duration,
      metadata: {
        hasAudio: true, uploadedBy: payload.userId, browserPreview: { status: "native", codec: "h264" },
        // Where each video starts in the joined one, for the editor's labels.
        joined: clips.map((clip, i) => { const part = { assetId: payload.assetIds[i], name: names[i], start: Math.round(at * 1000) / 1000 }; at += clip.duration; return part; }),
      },
    });
    return { assetId: payload.joinedId, created: true };
  } finally {
    await Promise.all(files.map((file) => file.cleanup().catch(() => {})));
    await removeDir(work).catch(() => {});
  }
}
