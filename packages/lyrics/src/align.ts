import type { TimedLine } from "@mokusocial/shared";
import { containment, dice, textGrams } from "./text";

/**
 * Finds where a clip sits inside a song: `songTime = clipTime + offset`.
 * Every (transcript line, lyric line) pair that looks alike proposes an offset; each proposal is
 * scored by how much of the whole transcript reappears in the lyrics around the shifted times.
 * Fuzzy n-gram matching keeps misheard words and Japanese/English mixes usable.
 */
export interface AlignmentResult {
  /** Seconds into the song where the clip starts. */
  offset: number;
  /** 0–1: share of transcript text found in the lyrics at that offset. */
  confidence: number;
  lowConfidence: boolean;
  /** Another offset (e.g. a repeated chorus) fits almost as well. */
  ambiguous: boolean;
  /** Transcript lines that matched a lyric line well. */
  matchedLines: number;
}

export const LOW_CONFIDENCE = 0.45;

interface Prepared { start: number; end: number; grams: Set<string> }

const prepare = (lines: TimedLine[]): Prepared[] =>
  lines.map(line => ({ start: line.start, end: line.end, grams: textGrams(line.text) })).filter(line => line.grams.size > 0);

function windowGrams(song: Prepared[], from: number, to: number): Set<string> {
  const grams = new Set<string>();
  for (const line of song) if (line.end > from && line.start < to) for (const gram of line.grams) grams.add(gram);
  return grams;
}

function scoreOffset(transcript: Prepared[], song: Prepared[], offset: number, slack = 1.25) {
  let weighted = 0, weight = 0, matched = 0;
  for (const line of transcript) {
    const share = containment(line.grams, windowGrams(song, line.start + offset - slack, line.end + offset + slack));
    weighted += share * line.grams.size;
    weight += line.grams.size;
    if (share >= 0.5) matched++;
  }
  return { score: weight ? weighted / weight : 0, matched };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export function alignClipToSong(songLines: TimedLine[], transcriptLines: TimedLine[], options: { clipDuration?: number; songDuration?: number } = {}): AlignmentResult {
  const song = prepare(songLines);
  const transcript = prepare(transcriptLines);
  const none: AlignmentResult = { offset: 0, confidence: 0, lowConfidence: true, ambiguous: false, matchedLines: 0 };
  if (!song.length || !transcript.length) return none;
  const songEnd = options.songDuration ?? Math.max(...song.map(line => line.end));
  const minOffset = -(options.clipDuration ?? 60);

  // 1. Offset proposals from similar line pairs.
  const proposals = new Map<number, number>();
  for (const t of transcript) {
    for (const s of song) {
      const similarity = Math.max(dice(t.grams, s.grams), Math.min(containment(t.grams, s.grams), containment(s.grams, t.grams)) * 0.9);
      if (similarity < 0.3) continue;
      const offset = Math.round((s.start - t.start) * 10) / 10;
      if (offset < minOffset || offset > songEnd) continue;
      proposals.set(offset, Math.max(proposals.get(offset) ?? 0, similarity));
    }
  }
  if (!proposals.size) return none;

  // 2. Score each proposal against the whole transcript.
  const scored = [...proposals.keys()].map(offset => ({ offset, ...scoreOffset(transcript, song, offset) }))
    .sort((a, b) => b.score - a.score || b.matched - a.matched);
  const best = scored[0];

  // 3. Refine: median of the pair offsets that agree with the best proposal.
  const agreeing: number[] = [];
  for (const t of transcript) {
    let bestPair: { similarity: number; offset: number } | null = null;
    for (const s of song) {
      const offset = s.start - t.start;
      if (Math.abs(offset - best.offset) > 3) continue;
      const similarity = dice(t.grams, s.grams);
      if (similarity >= 0.35 && (!bestPair || similarity > bestPair.similarity)) bestPair = { similarity, offset };
    }
    if (bestPair) agreeing.push(bestPair.offset);
  }
  const refined = agreeing.length ? Math.round(median(agreeing) * 100) / 100 : best.offset;
  const final = scoreOffset(transcript, song, refined);
  const offset = final.score >= best.score - 0.05 ? refined : best.offset;
  const confidence = Math.round(Math.max(final.score, best.score) * 100) / 100;

  const rival = scored.find(item => Math.abs(item.offset - best.offset) > 4);
  const ambiguous = !!rival && rival.score >= best.score * 0.92 && best.score > 0;
  const enoughLines = transcript.length < 2 || Math.max(final.matched, best.matched) >= 2;
  return { offset, confidence, lowConfidence: confidence < LOW_CONFIDENCE || !enoughLines, ambiguous, matchedLines: Math.max(final.matched, best.matched) };
}

/**
 * Plain (untimed) lyrics: borrow timings from the transcript with a monotonic best-match
 * alignment, so each transcript segment shows the official line it most resembles.
 */
export function timePlainLyrics(plainLines: string[], transcriptLines: TimedLine[]): { lines: TimedLine[]; confidence: number } {
  const plain = plainLines.map(text => textGrams(text));
  const transcript = transcriptLines.map(line => textGrams(line.text));
  const n = transcript.length, m = plain.length;
  if (!n || !m) return { lines: [], confidence: 0 };
  const sim = (i: number, j: number) => Math.max(dice(transcript[i], plain[j]), containment(plain[j], transcript[i]) * 0.9);
  // dp[i][j]: best total using transcript[0..i) and plain[0..j).
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const s = sim(i - 1, j - 1);
      dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1] + (s >= 0.3 ? s : -Infinity));
    }
  }
  const pairs: [number, number, number][] = [];
  for (let i = n, j = m; i > 0 && j > 0;) {
    const s = sim(i - 1, j - 1);
    if (s >= 0.3 && Math.abs(dp[i][j] - (dp[i - 1][j - 1] + s)) < 1e-9) { pairs.push([i - 1, j - 1, s]); i--; j--; }
    else if (dp[i][j] === dp[i - 1][j]) i--;
    else j--;
  }
  pairs.reverse();
  const lines = pairs.map(([i, j]) => ({ start: transcriptLines[i].start, end: transcriptLines[i].end, text: plainLines[j] }));
  const confidence = pairs.length ? Math.round((pairs.reduce((sum, [, , s]) => sum + s, 0) / n) * 100) / 100 : 0;
  return { lines, confidence };
}
