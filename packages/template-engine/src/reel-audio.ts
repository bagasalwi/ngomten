/**
 * A reel's sound (tahap 7, `config.audio`): the source video's volume, mute and fades, and one music
 * track from an uploaded file, which can step back while somebody speaks. Absent or untouched, the
 * reel sounds exactly as its video, and its render command does not change. Seconds of the fades are
 * the reel's own. Read by the panel, the preview (gains at a moment) and the renderer (an ffmpeg
 * graph); pure.
 */
export interface ReelMusic {
  assetId: string;
  /** Percent. */
  volume: number;
  /** The song's second the reel starts at. */
  start: number;
  /** Starts again when the song is shorter than the reel. */
  loop: boolean;
  /** Steps back while the video itself has sound. */
  duck: boolean;
  fadeIn: number;
  fadeOut: number;
}
export interface ReelAudio {
  /** Percent; above 100 is louder than the file. */
  volume: number;
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  music: ReelMusic | null;
}

export const REEL_AUDIO_DEFAULTS: ReelAudio = { volume: 100, muted: false, fadeIn: 0, fadeOut: 0, music: null };
export const REEL_MUSIC_DEFAULTS: Omit<ReelMusic, "assetId"> = { volume: 30, start: 0, loop: true, duck: true, fadeIn: 0.5, fadeOut: 1.5 };
export const REEL_VOLUME_MAX = 200;
export const REEL_FADE_MAX = 10;
const START_MAX = 3600;
const ASSET_ID = /^[\w-]{1,128}$/;

const finite = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

/** An Indonesian message, or null when the sound settings are valid (or absent). */
export function validateReelAudio(input: unknown): string | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== "object" || Array.isArray(input)) return "Pengaturan audio tidak valid.";
  const audio = input as Record<string, unknown>;
  const check = (value: Record<string, unknown>, name: string): string | null => {
    if (value.volume !== undefined && !finite(value.volume, 0, REEL_VOLUME_MAX)) return `Volume ${name} harus 0–${REEL_VOLUME_MAX}%.`;
    for (const key of ["fadeIn", "fadeOut"]) if (value[key] !== undefined && !finite(value[key], 0, REEL_FADE_MAX)) return `Fade ${name} harus 0–${REEL_FADE_MAX} detik.`;
    return null;
  };
  const issue = check(audio, "video");
  if (issue) return issue;
  if (audio.muted !== undefined && typeof audio.muted !== "boolean") return "Pengaturan audio tidak valid.";
  if (audio.music === undefined || audio.music === null) return null;
  if (typeof audio.music !== "object" || Array.isArray(audio.music)) return "Musik tidak valid. Pilih ulang musiknya.";
  const music = audio.music as Record<string, unknown>;
  if (typeof music.assetId !== "string" || !ASSET_ID.test(music.assetId)) return "Musik tidak valid. Pilih ulang musiknya.";
  if (music.start !== undefined && !finite(music.start, 0, START_MAX)) return "Mulai musik harus 0 detik atau lebih.";
  for (const key of ["loop", "duck"]) if (music[key] !== undefined && typeof music[key] !== "boolean") return "Musik tidak valid. Pilih ulang musiknya.";
  return check(music, "musik");
}

/** The settings with their defaults; anything invalid reads as untouched. */
export function resolveReelAudio(input: unknown): ReelAudio {
  if (!input || validateReelAudio(input)) return REEL_AUDIO_DEFAULTS;
  const audio = input as Partial<ReelAudio>;
  return {
    volume: audio.volume ?? 100, muted: audio.muted ?? false, fadeIn: audio.fadeIn ?? 0, fadeOut: audio.fadeOut ?? 0,
    music: audio.music ? { ...REEL_MUSIC_DEFAULTS, ...audio.music } : null,
  };
}

/** Nothing set: the reel sounds as its video. */
export const reelAudioUntouched = (audio: ReelAudio) => audio.volume === 100 && !audio.muted && audio.fadeIn === 0 && audio.fadeOut === 0 && !audio.music;

// ------------------------------------------------------------------------------------------------
// The preview: how loud each source is at a moment

/** 0–1 for a fade in and out over a reel of `duration` seconds. */
function fadeAt(time: number, duration: number, fadeIn: number, fadeOut: number): number {
  const up = fadeIn > 0 ? Math.min(1, Math.max(0, time / fadeIn)) : 1;
  const down = fadeOut > 0 ? Math.min(1, Math.max(0, (duration - time) / fadeOut)) : 1;
  return Math.min(up, down);
}
/** The video's gain at the reel's second `time` (1 = as recorded). */
export const sourceGainAt = (audio: ReelAudio, time: number, duration: number) => (audio.muted ? 0 : (audio.volume / 100) * fadeAt(time, duration, audio.fadeIn, audio.fadeOut));
/** How far the music steps back under sound: what the render's compressor does to it, roughly. */
export const DUCK_GAIN = 0.3;
/** The loudness (0–1 peak) from which the video counts as speaking. */
export const DUCK_PEAK = 0.06;
/** The music's gain at the reel's second `time`; `loud`: the video has sound there. */
export function musicGainAt(audio: ReelAudio, time: number, duration: number, loud: boolean): number {
  const music = audio.music;
  if (!music) return 0;
  const ducked = music.duck && loud && sourceGainAt(audio, time, duration) > 0.05 ? DUCK_GAIN : 1;
  return (music.volume / 100) * fadeAt(time, duration, music.fadeIn, music.fadeOut) * ducked;
}
/** The song's second at the reel's second `time`; null once a song that does not loop is over. */
export function musicSecond(music: ReelMusic, time: number, songSeconds: number): number | null {
  const at = music.start + time;
  if (!(songSeconds > 0) || at < songSeconds) return at;
  return music.loop ? (at - songSeconds) % songSeconds : null;
}

// ------------------------------------------------------------------------------------------------
// The render

const n = (value: number) => String(Math.round(value * 1000) / 1000);
const fades = (duration: number, fadeIn: number, fadeOut: number) => {
  // Two fades longer than the reel meet in its middle instead of crossing.
  const scale = fadeIn + fadeOut > duration ? duration / (fadeIn + fadeOut) : 1;
  const up = fadeIn * scale, down = fadeOut * scale;
  return `${up > 0 ? `,afade=t=in:st=0:d=${n(up)}` : ""}${down > 0 ? `,afade=t=out:st=${n(Math.max(0, duration - down))}:d=${n(down)}` : ""}`;
};
const STEREO = "aformat=sample_fmts=fltp:channel_layouts=stereo";
/** A video's sound on the picture's clock: a track that starts late gets silence in front, not a jump forward. */
export const ON_THE_PICTURE = "aresample=44100:async=1:first_pts=0";

/**
 * The reel's sound as one ffmpeg graph ending in `[ra]`, `duration` seconds long. `source` and
 * `music` are the labels to read ("[0:a]", "[3:a]"); null when there is none. The music's label must
 * already start at its second of the song (and repeat, when it loops).
 */
export function reelAudioFilter(audio: ReelAudio, duration: number, source: string | null, music: string | null): string {
  const length = `apad=whole_dur=${n(duration)},atrim=0:${n(duration)}`;
  const voice = source && !audio.muted && audio.volume > 0
    ? `${source}${ON_THE_PICTURE},${STEREO},${length},volume=${n(audio.volume / 100)}${fades(duration, audio.fadeIn, audio.fadeOut)}` : null;
  const track = music && audio.music && audio.music.volume > 0
    // Counted anew: a song that loops from a later second jumps back in its own clock.
    ? `${music}aresample=44100,${STEREO},asetpts=N/SR/TB,${length},volume=${n(audio.music.volume / 100)}${fades(duration, audio.music.fadeIn, audio.music.fadeOut)}` : null;
  if (voice && track) {
    const mix = "amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:level=0[ra]";
    // The compressor turns the music down by the voice's level, quickly in and slowly back.
    return audio.music!.duck
      ? `${voice},asplit[rav][rak];${track}[rat];[rat][rak]sidechaincompress=threshold=0.02:ratio=10:attack=60:release=600[rad];[rav][rad]${mix}`
      : `${voice}[rav];${track}[rat];[rav][rat]${mix}`;
  }
  const only = voice ?? track;
  if (only) return `${only},alimiter=limit=0.95:level=0[ra]`;
  return `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:${n(duration)}[ra]`;
}
