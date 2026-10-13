/**
 * ffmpeg graph of the music layouts. Input 0 is the clip (or a looped photo), 1 the under layer,
 * 2 the over layer, then the layout's extra images (musicLayoutInputs). The clip is cropped to the
 * layout's frame around the focus point (CSS object-fit: cover + object-position), masked for
 * rounded corners or the round label, and placed on even pixels. Animated parts:
 *  - Now Playing: the progress fill (a colour source sliding in a transparent canvas) and the knob
 *    (an overlay whose x follows t), mirrored by nowPlayingProgress();
 *  - Vinyl: the record with its label turned by `rotate` (vinylAngle());
 *  - Anime Credit: the credits layer faded in on its alpha (creditsOpacity()).
 * The graph ends in [out] after the lyrics filter (libass), as the Music template's does.
 */
import { CREDITS_FADE_START, musicLayoutKind, musicLayoutMediaBox, nowPlayingPlayer, resolveMusicLayout, validateMusicLayout, vinylLabelBox, type MusicLayoutConfig } from "./music-layouts";

export type MusicLayoutInput = "mask" | "knob" | "record" | "labelMask" | "credits";
/** Extra image inputs after the clip, the under layer and the over layer, in input order. */
export function musicLayoutInputs(config: MusicLayoutConfig): MusicLayoutInput[] {
  const c = resolveMusicLayout(config);
  const kind = musicLayoutKind(c);
  const rounded = (c.boxRadius ?? 0) > 0 ? ["mask" as const] : [];
  if (kind === "now-playing") return [...rounded, ...(c.showProgress ? ["knob" as const] : [])];
  if (kind === "vinyl") return ["record", "labelMask"];
  if (kind === "anime-credit") return ["credits"];
  return rounded;
}
/** Inputs that must be a looped stream (faded), not a single repeated frame. */
export const LOOPED_INPUTS: readonly MusicLayoutInput[] = ["credits"];

const hex = (color: string) => `0x${color.replace("#", "")}`;
/** Crop to the frame's aspect around the focus point (percent), then scale to the frame. */
function coverCrop(width: number, height: number, focusX: number, focusY: number): string {
  const aspect = (width / height).toFixed(6);
  return `crop=w='min(iw,ih*${aspect})':h='min(ih,iw/${aspect})':x='(iw-ow)*${(focusX / 100).toFixed(4)}':y='(ih-oh)*${(focusY / 100).toFixed(4)}',scale=${width}:${height}:flags=lanczos,setsar=1`;
}

export function musicLayoutVideoFilter(config: MusicLayoutConfig, duration: number, lyricsFilter?: string): string {
  const c = resolveMusicLayout(config);
  const issue = validateMusicLayout(c, { duration });
  if (issue) throw new Error(issue);
  const kind = musicLayoutKind(c);
  const extras = musicLayoutInputs(c);
  const input = (name: MusicLayoutInput) => `[${3 + extras.indexOf(name)}:v]`;
  const media = musicLayoutMediaBox(c);
  const pre = "[0:v]setpts=PTS-STARTPTS,setsar=1,fps=30";
  const d = Number(duration.toFixed(3));
  const steps: string[] = [];
  /** The clip in its frame (with rounded corners when the layout has them), as [clip]. */
  const clip = (source: string) => {
    if (extras.includes("mask")) {
      steps.push(`${source}${coverCrop(media.width, media.height, c.mediaFocusX, c.mediaFocusY)},format=yuva420p[clip0]`, `${input("mask")}format=gray,scale=${media.width}:${media.height}[clipmask]`, "[clip0][clipmask]alphamerge[clip]");
    } else steps.push(`${source}${coverCrop(media.width, media.height, c.mediaFocusX, c.mediaFocusY)}[clip]`);
  };

  if (kind === "now-playing" || kind === "big-lyrics") {
    steps.push(`${pre},split[forbg][forclip]`, `[forbg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=${Math.max(1, c.blurIntensity)}:2[bg]`);
    clip("[forclip]");
    steps.push("[bg][1:v]overlay=0:0:eof_action=repeat[under]", `[under][clip]overlay=x=${media.left}:y=${media.top}:shortest=1[placed]`);
    if (kind === "now-playing" && c.showProgress) {
      const player = nowPlayingPlayer(c);
      const p = `min(1,t/${d})`;
      steps.push(
        `color=c=${hex(c.textColor)}:s=${player.fill.width}x${player.fill.height}:r=30:d=${d},format=rgba[fill]`,
        `color=c=black@0:s=${player.fill.width}x${player.fill.height}:r=30:d=${d},format=rgba[fillcanvas]`,
        `[fillcanvas][fill]overlay=x='${player.track.width}*${p}-${player.track.width}':y=0:shortest=1[bar]`,
        `[placed][bar]overlay=x=${player.fill.left}:y=${player.fill.top}:shortest=1[progress]`,
        `[progress]${input("knob")}overlay=x='${player.track.left}+${player.track.width}*${p}-${player.knobSize / 2}':y=${player.knobTop}:eof_action=repeat[placed2]`,
      );
    } else steps.push("[placed]null[placed2]");
  } else {
    steps.push(`color=c=black:s=1080x1920:r=30:d=${d}[base]`, "[base][1:v]overlay=0:0:eof_action=repeat[under]");
    if (kind === "vinyl") {
      const label = vinylLabelBox(c);
      const offset = label.left - media.left;
      steps.push(
        `${pre},${coverCrop(label.width, label.height, c.mediaFocusX, c.mediaFocusY)},format=yuva420p[label0]`,
        `${input("labelMask")}format=gray,scale=${label.width}:${label.height}[labelmask]`,
        "[label0][labelmask]alphamerge[label]",
        `color=c=black@0:s=${media.width}x${media.height}:r=30:d=${d},format=rgba[disccanvas]`,
        `[disccanvas]${input("record")}overlay=0:0:eof_action=repeat[record]`,
        `[record][label]overlay=x=${offset}:y=${offset}:shortest=1${c.secondsPerTurn > 0 ? `,rotate=a='2*PI*t/${c.secondsPerTurn}':c=none:ow=${media.width}:oh=${media.height}` : ""}[disc]`,
        `[under][disc]overlay=x=${media.left}:y=${media.top}:shortest=1[placed2]`,
      );
    } else {
      clip(`${pre},`);
      steps.push(`[under][clip]overlay=x=${media.left}:y=${media.top}:shortest=1[placed2]`);
    }
  }
  if (kind === "anime-credit") {
    steps.push(`${input("credits")}format=yuva420p${c.creditsFade > 0 ? `,fade=t=in:st=${CREDITS_FADE_START}:d=${c.creditsFade}:alpha=1` : ""}[credits]`, "[placed2][credits]overlay=0:0:eof_action=repeat[placed3]");
  } else steps.push("[placed2]null[placed3]");
  steps.push("[placed3][2:v]overlay=0:0:eof_action=repeat[branded]", `[branded]${lyricsFilter || "null"}[out]`);
  return steps.join(";");
}
