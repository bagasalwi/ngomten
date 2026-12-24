/**
 * "Gabung video & foto" (Gambar / Video in the Reels editor): source videos and photos of one
 * content, one after another, as one new source video. Everything that works on a video (every
 * design, subtitles, the cover, Potong and Belah) then works on it unchanged. The first part sets the
 * frame (its size, at most 1920 on the longer side); a part of another shape is fitted inside it over
 * a blurred copy of itself. A photo is held for its seconds and moves as asked (tahap 3: zoom in or
 * out toward its focus, slide across, stand still; whole over its blur or cropped to fill), and the
 * parts follow each other with a cut or a short crossfade (docs/foto-jadi-video.md). 30 fps,
 * H.264 + AAC; a part without sound is joined with silence.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { blurBackdropFilter } from "@ngomten/template-engine";
import { ON_THE_PICTURE } from "@ngomten/template-engine/src/reel-audio";
import {
  JOIN_TRANSITIONS, JOIN_VIDEOS_MAX_SECONDS, joinFadeSeconds, joinedFileName, joinedLength, joinedStarts, joinListProblem, joinPhotoSeconds, photoPartProblem, resolvePhotoPart,
  type JoinKind, type JoinTransition, type PhotoPart, type ResolvedPhotoPart,
} from "@ngomten/shared/src/join-videos";
import { removeDir } from "@ngomten/shared/src/platform";

/** A part to join; `photo` is a still shown for `duration` seconds, moving as its `part` says. */
export interface JoinClip { path: string; width: number; height: number; duration: number; hasAudio: boolean; photo?: boolean; part?: ResolvedPhotoPart }

/** How far a photo zooms in or out over its seconds (8%). */
export const PHOTO_ZOOM = 0.08;
/** How much larger a photo is drawn to slide across when it has no room of its own (15%). */
export const PHOTO_PAN_ZOOM = 0.15;
/** A photo's motion once "auto" is decided. */
export type PhotoMove = Exclude<ResolvedPhotoPart["motion"], "auto">;

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
const n = (value: number) => String(Math.round(value * 1000) / 1000);

/** The joined video's frame: the first video's, its longer side at most 1920. */
export function joinFrame(first: Pick<JoinClip, "width" | "height">): { width: number; height: number } {
  const scale = Math.min(1, 1920 / Math.max(first.width, first.height));
  return { width: even(first.width * scale), height: even(first.height * scale) };
}

/**
 * A photo as `frames` frames of video, drawn at twice the size so the motion is smooth. Its first
 * frame only (a GIF stays still). "fit" puts it whole over its own blur (or scales it when the shape
 * is the frame's); "fill" crops it to the frame at its focus. Zooms go toward the focus; a slide goes
 * left to right (top to bottom for a photo taller than the frame) across what the crop left out, or
 * across a 15% larger picture when nothing was left out.
 */
export function photoClipFilter(input: number, clip: Pick<JoinClip, "width" | "height">, frame: { width: number; height: number }, frames: number, part: Pick<ResolvedPhotoPart, "fit" | "focusX" | "focusY"> & { motion: PhotoMove }, label: string): string[] {
  const W = frame.width * 2, H = frame.height * 2, last = Math.max(1, frames - 1);
  const fx = n(part.focusX / 100), fy = n(part.focusY / 100);
  const tail = `setsar=1,setpts=PTS-STARTPTS,format=yuv420p,settb=AVTB[${label}]`;
  const still = `[${input}:v:0]trim=end_frame=1,setpts=PTS-STARTPTS,setsar=1`;
  const photoAspect = clip.width / clip.height, frameAspect = frame.width / frame.height;
  const sameShape = Math.abs(photoAspect - frameAspect) < 0.01;
  if (part.fit === "fill" && part.motion === "pan" && !sameShape) {
    // The photo at cover size, one frame repeated, and the window travelling across its longer side.
    const wide = photoAspect > frameAspect;
    const x = wide ? `(iw-ow)*n/${last}` : `(iw-ow)*${fx}`, y = wide ? `(ih-oh)*${fy}` : `(ih-oh)*n/${last}`;
    return [`${still},scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,setsar=1,loop=loop=${frames - 1}:size=1:start=0,setpts=N/30/TB,fps=30,crop=${W}:${H}:x='${x}':y='${y}',scale=${frame.width}:${frame.height}:flags=bicubic,${tail}`];
  }
  const zoom = part.motion === "in" ? `1+${PHOTO_ZOOM}*on/${last}` : part.motion === "out" ? `${1 + PHOTO_ZOOM}-${PHOTO_ZOOM}*on/${last}` : part.motion === "pan" ? String(1 + PHOTO_PAN_ZOOM) : "1";
  const x = part.motion === "pan" ? `(iw-iw/zoom)*on/${last}` : `(iw-iw/zoom)*${fx}`;
  const move = `zoompan=z='${zoom}':x='${x}':y='(ih-ih/zoom)*${fy}':d=${frames}:s=${frame.width}x${frame.height}:fps=30,${tail}`;
  if (part.fit === "fill") return [`${still},scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}:(iw-ow)*${fx}:(ih-oh)*${fy},setsar=1,${move}`];
  if (sameShape) return [`${still},scale=${W}:${H}:flags=lanczos,setsar=1,${move}`];
  return [
    `${still},split[pa${input}][pb${input}]`,
    `[pa${input}]${blurBackdropFilter(24, 2, W, H)},setsar=1[pbg${input}]`,
    `[pb${input}]scale=${W}:${H}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,setsar=1[pfg${input}]`,
    `[pbg${input}][pfg${input}]overlay=(W-w)/2:(H-h)/2,${move}`,
  ];
}

/** The seconds a part fills in the joined video (a photo's whole frames at 30 fps). */
export const clipLength = (clip: Pick<JoinClip, "duration" | "photo">) => (clip.photo ? photoFrames(clip.duration) / 30 : clip.duration);

/** A photo's frames at 30 fps (two at least). */
export const photoFrames = (seconds: number) => Math.max(2, Math.round(seconds * 30));

const SOUND_FORMAT = "aresample=44100,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo";

export function joinVideosArgs(clips: JoinClip[], output: string, transition: JoinTransition = "cut"): string[] {
  const { width, height } = joinFrame(clips[0]);
  let photos = 0;
  const steps = clips.flatMap((clip, i) => {
    if (clip.photo) {
      const frames = photoFrames(clip.duration), length = n(frames / 30);
      const part = clip.part ?? resolvePhotoPart(null, clip.duration);
      // "Otomatis": in and out by turns, so photos in a row do not move alike.
      const motion: PhotoMove = part.motion === "auto" ? (photos % 2 === 0 ? "in" : "out") : part.motion;
      photos++;
      const video = photoClipFilter(i, clip, { width, height }, frames, { ...part, motion }, `v${i}`);
      return [...video, `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:${length},${SOUND_FORMAT}[s${i}]`];
    }
    const length = n(clip.duration), start = `[${i}:v:0]setpts=PTS-STARTPTS,fps=30,setsar=1`;
    const sameShape = Math.abs(clip.width / clip.height - width / height) < 0.01;
    // Held to its own length: a stream that ends early (or late) must not move the next video.
    const end = `tpad=stop_mode=clone:stop_duration=1,trim=0:${length},setpts=PTS-STARTPTS,format=yuv420p,settb=AVTB[v${i}]`;
    const video = sameShape ? [`${start},scale=${width}:${height}:flags=lanczos,setsar=1,${end}`]
      : [
        `${start},split[a${i}][b${i}]`,
        `[a${i}]${blurBackdropFilter(24, 2, width, height)},setsar=1[bg${i}]`,
        `[b${i}]scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,setsar=1[fg${i}]`,
        `[bg${i}][fg${i}]overlay=(W-w)/2:(H-h)/2,${end}`,
      ];
    const sound = clip.hasAudio ? `[${i}:a:0]${ON_THE_PICTURE},${SOUND_FORMAT},apad=whole_dur=${length},atrim=0:${length}`
      : `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:${length},${SOUND_FORMAT}`;
    return [...video, `${sound}[s${i}]`];
  });
  const lengths = clips.map((clip) => Number(n(clipLength(clip))));
  const fade = transition === "fade" ? joinFadeSeconds(lengths) : 0;
  if (fade >= 0.04) {
    // Pudar: each part fades into the next over `fade` seconds, picture and sound together.
    let video = "v0", sound = "s0", at = lengths[0];
    for (let i = 1; i < clips.length; i++) {
      const v = i === clips.length - 1 ? "v" : `x${i}`, a = i === clips.length - 1 ? "a" : `y${i}`;
      steps.push(`[${video}][v${i}]xfade=transition=fade:duration=${fade}:offset=${n(at - fade)}[${v}]`);
      steps.push(`[${sound}][s${i}]acrossfade=d=${fade}:c1=tri:c2=tri[${a}]`);
      video = v; sound = a; at += lengths[i] - fade;
    }
  } else steps.push(`${clips.map((_, i) => `[v${i}][s${i}]`).join("")}concat=n=${clips.length}:v=1:a=1[v][a]`);
  return [
    "-y", "-hide_banner", "-nostdin", ...clips.flatMap((clip) => ["-i", clip.path]),
    "-filter_complex", steps.join(";"), "-map", "[v]", "-map", "[a]",
    // Close to the originals: the reel's own render encodes it once more.
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output,
  ];
}

export interface JoinPayload {
  contentId: string; assetIds: string[]; joinedId: string; userId?: string;
  /** "Lama tiap foto": a photo's length when its part does not say. */
  photoSeconds?: number;
  /** Tahap 3: each position's photo settings (null for a video or the defaults), as long as assetIds. */
  parts?: Array<PhotoPart | null>;
  transition?: JoinTransition;
}
interface JoinAsset { id: string; contentId: string; type: string; role?: string | null; storageKey: string; originalFilename?: string | null }
export interface JoinDeps {
  findAsset(id: string): Promise<JoinAsset | undefined>;
  materialize(storageKey: string): Promise<{ filePath: string; cleanup(): Promise<void> }>;
  probe(file: string): Promise<Omit<JoinClip, "path"> | null>;
  /** A photo's size, or null when it cannot be read. */
  probeImage(file: string): Promise<{ width: number; height: number } | null>;
  run(args: string[]): Promise<void>;
  putFile(storageKey: string, file: string, mimeType: string): Promise<unknown>;
  insertAsset(row: Record<string, unknown>): Promise<unknown>;
}

/** A photo that may be joined: the content's own picture, not a render, its cover or a video's frame. */
export const joinablePhoto = (asset: { type: string; role?: string | null }) => asset.type === "image" && !["render", "cover", "frame"].includes(asset.role || "");

/** Joins the payload's videos and photos into the asset `joinedId`; a job that runs again finds it made and stops. */
export async function joinVideos(payload: JoinPayload, deps: JoinDeps): Promise<{ assetId: string; created: boolean }> {
  if (await deps.findAsset(payload.joinedId)) return { assetId: payload.joinedId, created: false };
  const photoSeconds = joinPhotoSeconds(payload.photoSeconds);
  if (photoSeconds === null) throw new Error("Lama tiap foto tidak valid.");
  if (!payload.assetIds.length) throw new Error("Pilih video atau foto.");
  if (payload.parts !== undefined && (!Array.isArray(payload.parts) || payload.parts.length !== payload.assetIds.length)) throw new Error("Pengaturan foto tidak cocok dengan urutannya.");
  const partProblem = (payload.parts || []).map(photoPartProblem).find(Boolean);
  if (partProblem) throw new Error(partProblem);
  const transition = payload.transition ?? "cut";
  if (!JOIN_TRANSITIONS.some((item) => item.value === transition)) throw new Error("Transisi tidak valid.");
  const work = await fs.mkdtemp(path.join(os.tmpdir(), "ngomten-join-"));
  const files: Array<{ filePath: string; cleanup(): Promise<void> }> = [];
  try {
    const clips: JoinClip[] = [];
    const names: string[] = [];
    const kinds: JoinKind[] = [];
    // The same video or photo may be joined twice (a photo with other settings): its file is fetched once.
    const local = new Map<string, Omit<JoinClip, "part">>();
    for (const [index, id] of payload.assetIds.entries()) {
      const asset = await deps.findAsset(id);
      const photo = Boolean(asset && joinablePhoto(asset));
      if (!asset || asset.contentId !== payload.contentId || !(photo || (asset.type === "video" && asset.role !== "render"))) throw new Error("Salah satu video atau foto tidak ditemukan di konten ini. Muat ulang halaman lalu pilih lagi.");
      let clip = local.get(id);
      if (!clip) {
        const file = await deps.materialize(asset.storageKey);
        files.push(file);
        if (photo) {
          const size = await deps.probeImage(file.filePath);
          if (!size) throw new Error(`Foto "${asset.originalFilename || asset.id}" tidak dapat dibaca.`);
          clip = { path: file.filePath, ...size, duration: 0, hasAudio: false, photo: true };
        } else {
          const probed = await deps.probe(file.filePath);
          if (!probed) throw new Error(`Video "${asset.originalFilename || asset.id}" tidak dapat dibaca.`);
          clip = { path: file.filePath, ...probed };
        }
        local.set(id, clip);
      }
      if (photo) {
        const part = resolvePhotoPart(payload.parts?.[index], photoSeconds);
        clips.push({ ...clip, duration: photoFrames(part.seconds) / 30, part });
      } else clips.push(clip);
      names.push(asset.originalFilename || asset.id);
      kinds.push(photo ? "image" : "video");
    }
    const problem = joinListProblem(kinds);
    if (problem) throw new Error(problem);
    const lengths = clips.map(clipLength);
    if (joinedLength(lengths, transition) > JOIN_VIDEOS_MAX_SECONDS) throw new Error(`Total video maksimal ${JOIN_VIDEOS_MAX_SECONDS / 60} menit.`);
    const output = path.join(work, "joined.mp4");
    await deps.run(joinVideosArgs(clips, output, transition));
    const made = await deps.probe(output);
    if (!made) throw new Error("Video gabungan tidak berhasil dibuat.");
    const storageKey = `content/${payload.contentId}/source/${payload.joinedId}.mp4`;
    await deps.putFile(storageKey, output, "video/mp4");
    const starts = joinedStarts(lengths, transition);
    await deps.insertAsset({
      id: payload.joinedId, contentId: payload.contentId, role: "source", type: "video", mimeType: "video/mp4", storageKey,
      originalFilename: joinedFileName(kinds), width: made.width, height: made.height, duration: made.duration,
      metadata: {
        hasAudio: true, uploadedBy: payload.userId, browserPreview: { status: "native", codec: "h264" },
        // Where each video starts in the joined one, for the editor's labels.
        // A photo keeps its settings, so the list can be opened again as it was.
        joined: clips.map((clip, i) => ({ assetId: payload.assetIds[i], name: names[i], start: starts[i], ...(clip.photo ? { kind: "photo", part: clip.part } : {}) })),
        ...(transition === "fade" ? { transition } : {}),
        // Made from photos only: no sound of its own (tahap 4 offers music for it).
        ...(kinds.every((kind) => kind === "image") ? { fromPhotos: true } : {}),
      },
    });
    return { assetId: payload.joinedId, created: true };
  } finally {
    await Promise.all(files.map((file) => file.cleanup().catch(() => {})));
    await removeDir(work).catch(() => {});
  }
}
