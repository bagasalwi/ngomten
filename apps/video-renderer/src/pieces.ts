import { ON_THE_PICTURE } from "@ngomten/template-engine/src/reel-audio";

/**
 * Belah klip in the render (media-pieces.ts): the main video read in several pieces, joined in play
 * order in front of the design's own graph. One step over the finished command, like the auto
 * subtitles, so no design knows about it and nothing is encoded twice.
 *
 * The design's builder already reads the first piece as input 0 (videoCutInputArgs). The others are
 * further inputs of the same file, after the design's own, so its input numbers stay right.
 */
export interface PiecesInput {
  /** Input 0: the main video. */
  input: string;
  pieces: Array<{ start: number; end: number }>;
  hasAudio: boolean;
}

const n = (value: number) => String(Math.round(value * 1000) / 1000);
/** Sound fades this long (seconds) at each joint, so a cut never clicks. */
const JOINT_FADE = 0.01;

export function withPieces(args: string[], { input, pieces, hasAudio }: PiecesInput): string[] {
  if (pieces.length < 2) return args;
  const graphAt = args.indexOf("-filter_complex");
  if (graphAt < 0) throw new Error("Perintah ffmpeg tidak memiliki -filter_complex.");
  const inputs = args.filter((arg) => arg === "-i").length;
  if (args[args.indexOf("-i") + 1] !== input) throw new Error("Video utama harus input pertama.");

  const label = (index: number) => (index === 0 ? 0 : inputs + index - 1);
  const graph = args[graphAt + 1];
  const mapAt = args.findIndex((arg, i) => arg === "-map" && args[i + 1] === "0:a?");
  const uses = { v: graph.split("[0:v]").length - 1, a: graph.split("[0:a]").length - 1 };
  const sound = hasAudio && (uses.a > 0 || mapAt >= 0);

  const steps = pieces.map((piece, index) => {
    const length = piece.end - piece.start;
    const video = `[${label(index)}:v]setpts=PTS-STARTPTS[pcv${index}]`;
    // Padded and cut to the piece: sound that ends early must not pull the next piece's forward.
    const audio = `[${label(index)}:a]${ON_THE_PICTURE},apad=whole_dur=${n(length)},atrim=0:${n(length)},afade=t=in:st=0:d=${JOINT_FADE},afade=t=out:st=${n(Math.max(0, length - JOINT_FADE))}:d=${JOINT_FADE}[pca${index}]`;
    return sound ? `${video};${audio}` : video;
  });
  const parts = pieces.map((_, index) => (sound ? `[pcv${index}][pca${index}]` : `[pcv${index}]`)).join("");
  steps.push(`${parts}concat=n=${pieces.length}:v=1:a=${sound ? 1 : 0}[pcv]${sound ? "[pca]" : ""}`);

  // A graph may read the video more than once (a blurred copy behind it): each reading gets its own copy.
  let joined = graph;
  const feed = (kind: "v" | "a", readers: number, split: string) => {
    if (readers < 2) { joined = joined.replace(`[0:${kind}]`, `[pc${kind}]`); return; }
    steps.push(`[pc${kind}]${split}=${readers}${Array.from({ length: readers }, (_, i) => `[pc${kind}c${i}]`).join("")}`);
    for (let i = 0; i < readers; i++) joined = joined.replace(`[0:${kind}]`, `[pc${kind}c${i}]`);
  };
  feed("v", uses.v, "split");
  if (sound && uses.a > 0) feed("a", uses.a, "asplit");

  const more = pieces.slice(1).flatMap((piece) => ["-ss", n(piece.start), "-t", n(piece.end - piece.start), "-i", input]);
  const out = [...args.slice(0, graphAt), ...more, ...args.slice(graphAt)];
  out[graphAt + more.length + 1] = `${steps.join(";")};${joined}`;
  if (mapAt >= 0) {
    const at = out.findIndex((arg, i) => arg === "-map" && out[i + 1] === "0:a?");
    if (sound) out[at + 1] = "[pca]";
    else out.splice(at, 2);
  }
  return out;
}
