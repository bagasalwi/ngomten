import { reelAudioFilter, reelAudioUntouched, type ReelAudio } from "@ngomten/template-engine/src/reel-audio";

export interface ReelAudioInput {
  audio: ReelAudio;
  /** The reel's length in seconds. */
  duration: number;
  /** Whether input 0 (the main video) has sound. */
  hasAudio: boolean;
  /** The music file on disk, when `audio.music` is set. */
  musicPath?: string | null;
}

/**
 * The reel's sound settings applied to a finished ffmpeg command, whatever design made it: the sound
 * it maps is read into reelAudioFilter's graph and `[ra]` is mapped instead. Runs after withPieces,
 * so the fades follow the reel. Untouched settings return the very same command.
 */
export function withReelAudio(args: string[], { audio, duration, hasAudio, musicPath }: ReelAudioInput): string[] {
  if (reelAudioUntouched(audio)) return args;
  const graphAt = args.indexOf("-filter_complex");
  if (graphAt < 0) throw new Error("Perintah ffmpeg tidak memiliki -filter_complex.");
  const inputs = args.filter((arg) => arg === "-i").length;
  const mapAt = args.findIndex((arg, i) => arg === "-map" && args[i + 1] !== "[out]");
  const mapped = mapAt >= 0 ? args[mapAt + 1] : "";
  // "[pca]", "[aout]": a label of the graph. "0:a?": the video's own. Anything else is the silent track of a still.
  const source = mapped.startsWith("[") ? mapped : mapped === "0:a?" && hasAudio ? "[0:a]" : null;
  const music = audio.music && musicPath ? audio.music : null;
  const graph = reelAudioFilter(music ? audio : { ...audio, music: null }, duration, source, music ? `[${inputs}:a]` : null);
  const track = music ? [...(music.loop ? ["-stream_loop", "-1"] : []), ...(music.start > 0 ? ["-ss", String(Math.round(music.start * 1000) / 1000)] : []), "-i", musicPath!] : [];
  const out = [...args];
  if (mapAt >= 0) out[mapAt + 1] = "[ra]";
  out[graphAt + 1] = `${args[graphAt + 1]};${graph}`;
  if (mapAt < 0) out.splice(graphAt + 2, 0, "-map", "[ra]");
  out.splice(graphAt, 0, ...track);
  // A label nothing reads any more (the video muted, its joined sound left over) goes nowhere.
  if (source?.startsWith("[") && source !== "[0:a]" && !graph.includes(source)) out[graphAt + track.length + 1] += `;${source}anullsink`;
  return out;
}
