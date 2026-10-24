/**
 * ffmpeg graph of the reels designs. Input 0 is the main clip (or a looped photo), 1 the under layer,
 * 2 the over layer, then the design's extra inputs (reelsDesignInputs): Compare's media B, the clip
 * masks (rounded corners) and one looped image per animated unit. Each clip is cropped to its frame
 * around the focus point and zoomed (CSS object-fit: cover + object-position + scale about the same
 * point) and placed on even pixels. Animated parts:
 *  - Quote: the clip's blurred copy as the background (or a colour, drawn by the under layer); each
 *    word (unit) fades in at its time;
 *  - Compare: Bersamaan plays both clips (audio from A, B holds its last frame); Bergantian plays A,
 *    then B (each holds a frame and is darkened while the other plays; audio A then B);
 *  - Facts: the fact contents fade out and the next one fades in over the card.
 * The video graph ends in [out] (audio chains come first), so auto subtitles can append.
 */
import { comparePlayback, reelsClips, reelsDesignKind, reelsUnitAnimations, resolveReelsDesign, validateReelsDesign, type ReelsBox, type ReelsClip, type ReelsDesignConfig, type ReelsMediaInfo } from "./reels-designs";
import { blurBackdropFilter } from "./blur-backdrop";

export type ReelsDesignInput = "secondary" | "mask-a" | "mask-b" | `unit-${number}`;
export interface ReelsDesignPlan {
  /** Output length (reelsDesignDuration). */
  duration: number;
  a: ReelsMediaInfo;
  /** Compare's media B. */
  b?: ReelsMediaInfo | null;
}

/** Extra inputs after the clip, the under layer and the over layer, in input order. */
export function reelsDesignInputs(config: ReelsDesignConfig, unitCount: number): ReelsDesignInput[] {
  const c = resolveReelsDesign(config);
  const clips = reelsClips(c);
  return [
    ...(reelsDesignKind(c) === "compare" ? ["secondary" as const] : []),
    ...clips.filter((clip) => clip.radius > 0).map((clip) => `mask-${clip.id}` as ReelsDesignInput),
    ...Array.from({ length: unitCount }, (_, index) => `unit-${index}` as ReelsDesignInput),
  ];
}

/** Crop to the frame's aspect around the focus point (percent), zoom into it, then scale to the frame. */
export function reelsCoverCrop(width: number, height: number, focusX: number, focusY: number, zoom = 1): string {
  const aspect = (width / height).toFixed(6);
  const z = zoom === 1 ? "" : `/${zoom.toFixed(4)}`;
  return `crop=w='min(iw,ih*${aspect})${z}':h='min(ih,iw/${aspect})${z}':x='(iw-ow)*${(focusX / 100).toFixed(4)}':y='(ih-oh)*${(focusY / 100).toFixed(4)}',scale=${width}:${height}:flags=lanczos,setsar=1`;
}

const seconds = (value: number) => String(Math.round(value * 1000) / 1000);

/**
 * The graph. `units` are the captured unit images' boxes (even), in unit order; `audio` says
 * whether A and B carry sound (Compare's Bergantian concatenates them).
 */
export function reelsDesignVideoFilter(config: ReelsDesignConfig, plan: ReelsDesignPlan, units: ReelsBox[] = []): { graph: string; audio: "main" | "silent" | "mixed" } {
  const c = resolveReelsDesign(config);
  const issue = validateReelsDesign(c, { duration: plan.duration });
  if (issue) throw new Error(issue);
  const kind = reelsDesignKind(c);
  const extras = reelsDesignInputs(c, units.length);
  const input = (name: ReelsDesignInput) => `[${3 + extras.indexOf(name)}:v]`;
  const d = seconds(plan.duration);
  const pre = (label: string) => `${label}setpts=PTS-STARTPTS,setsar=1,fps=30`;
  const steps: string[] = [];
  const audio: string[] = [];
  const clips = reelsClips(c);

  /** One clip in its frame as [clip-<id>]: crop, optional holds and darkening, optional rounded mask. */
  const clip = (item: ReelsClip, source: string, extra = "") => {
    const crop = reelsCoverCrop(item.box.width, item.box.height, item.focusX, item.focusY, item.zoom);
    if (item.radius > 0) {
      steps.push(`${source}${crop}${extra},format=yuva420p[clip-${item.id}0]`, `${input(`mask-${item.id}`)}format=gray,scale=${item.box.width}:${item.box.height}[mask-${item.id}]`, `[clip-${item.id}0][mask-${item.id}]alphamerge[clip-${item.id}]`);
    } else steps.push(`${source}${crop}${extra}[clip-${item.id}]`);
  };

  if (kind === "quote") {
    const [a] = clips;
    // A colour background is opaque in the under layer: the copy below needs no blur then.
    const back = c.bgMode !== "color" && c.blurIntensity > 0 ? blurBackdropFilter(c.blurIntensity) : "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920";
    steps.push(`${pre("[0:v]")},split[forbg][forclip]`, `[forbg]${back}[bg]`);
    clip(a, "[forclip]");
    steps.push("[bg][1:v]overlay=0:0:eof_action=repeat[under]", `[under][clip-a]overlay=x=${a.box.left}:y=${a.box.top}:shortest=1[s0]`);
  } else if (kind === "facts") {
    const [a] = clips;
    steps.push(`color=c=black:s=1080x1920:r=30:d=${d}[base]`, "[base][1:v]overlay=0:0:eof_action=repeat[under]");
    clip(a, `${pre("[0:v]")},`);
    steps.push(`[under][clip-a]overlay=x=${a.box.left}:y=${a.box.top}:eof_action=repeat[s0]`);
  } else {
    const [a, b] = clips;
    const playback = comparePlayback(c, plan.a, plan.b ?? null);
    const at = seconds(playback.switchAt);
    const darken = (when: string) => c.dimInactive > 0 ? `,colorchannelmixer=rr=${(1 - c.dimInactive).toFixed(4)}:gg=${(1 - c.dimInactive).toFixed(4)}:bb=${(1 - c.dimInactive).toFixed(4)}:enable='${when}'` : "";
    steps.push(`color=c=black:s=1080x1920:r=30:d=${d}[base]`, "[base][1:v]overlay=0:0:eof_action=repeat[under]");
    if (playback.sequence) {
      // A plays, then holds its last frame darkened; B holds its first frame darkened, then plays.
      clip(a, `${pre("[0:v]")},`, `${plan.a.isVideo ? `,tpad=stop_mode=clone:stop_duration=${seconds(plan.duration)}` : ""}${darken(`gte(t,${at})`)}`);
      clip(b, `${pre(input("secondary"))},`, `${plan.b?.isVideo ? `,tpad=start_mode=clone:start_duration=${at}` : ""}${darken(`lt(t,${at})`)}`);
    } else {
      clip(a, `${pre("[0:v]")},`);
      clip(b, `${pre(input("secondary"))},`);
    }
    steps.push(`[under][clip-a]overlay=x=${a.box.left}:y=${a.box.top}:eof_action=repeat[pa]`, `[pa][clip-b]overlay=x=${b.box.left}:y=${b.box.top}:eof_action=repeat[s0]`);
    if (playback.sequence) {
      const part = (label: string, has: boolean | undefined, start: number, length: number, out: string) => has
        ? `${label}atrim=0:${seconds(length)},asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${seconds(length)}${out}`
        : `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:${seconds(length)},aformat=sample_fmts=fltp:channel_layouts=stereo${out}`;
      audio.push(
        part("[0:a]", plan.a.isVideo && plan.a.hasAudio, 0, playback.switchAt, "[aa]"),
        part(`[${3 + extras.indexOf("secondary")}:a]`, plan.b?.isVideo && plan.b?.hasAudio, 0, plan.duration - playback.switchAt, "[ab]"),
        "[aa][ab]concat=n=2:v=0:a=1[aout]",
      );
    }
  }

  // The over layer, then each unit fading in/out where the capture put it.
  steps.push("[s0][2:v]overlay=0:0:eof_action=repeat[t0]");
  const animations = reelsUnitAnimations(c, plan.duration);
  units.forEach((box, index) => {
    const animation = animations[index];
    if (!animation) throw new Error("Lapisan animasi tidak cocok dengan konfigurasi.");
    const fades = [
      animation.inStart !== null && animation.inDuration > 0 ? `fade=t=in:st=${seconds(animation.inStart)}:d=${seconds(animation.inDuration)}:alpha=1` : "",
      animation.outStart !== null && animation.outDuration > 0 ? `fade=t=out:st=${seconds(animation.outStart)}:d=${seconds(animation.outDuration)}:alpha=1` : "",
    ].filter(Boolean);
    const enable = [
      animation.inStart !== null && animation.inDuration <= 0 ? `gte(t,${seconds(animation.inStart)})` : "",
      animation.outStart !== null && animation.outDuration <= 0 ? `lt(t,${seconds(animation.outStart)})` : "",
    ].filter(Boolean).join("*");
    steps.push(`${input(`unit-${index}`)}format=rgba${fades.map((fade) => `,${fade}`).join("")}[u${index}]`, `[t${index}][u${index}]overlay=x=${box.left}:y=${box.top}:eof_action=repeat${enable ? `:enable='${enable}'` : ""}[t${index + 1}]`);
  });
  steps.push(`[t${units.length}]null[out]`);
  const mixed = audio.length > 0;
  return {
    graph: [...audio, ...steps].join(";"),
    audio: mixed ? "mixed" : plan.a.isVideo ? "main" : "silent",
  };
}
