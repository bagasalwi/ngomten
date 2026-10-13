import { expect, test } from "bun:test";
// DB access is replaced by an in-memory LyricsStore; the real database is never queried.
import { handleLyricsResolve, TRANSCRIPT_WAIT_SECONDS, type LyricsStore, type SpeechTranscript } from "../apps/worker/src/lyrics";
import { resolveMusicLyrics } from "../packages/template-engine/src";
import { JobType } from "../packages/shared/src";

const lrc = "[00:00.90] 沈むように溶けてゆくように\n[00:07.73] 二人だけの空が広がる夜に\n[00:30.40] 「さよなら」だけだった\n[00:33.23] その一言で全てが分かった\n[00:36.93] 日が沈み出した空と君の姿";
const lrclib = async (input: string) => {
  const url = new URL(input);
  const track = { id: 7, trackName: "夜に駆ける", artistName: "YOASOBI", albumName: "THE BOOK", duration: 267, instrumental: false, plainLyrics: "x", syncedLyrics: lrc };
  return url.pathname === "/api/get" ? Response.json(track) : Response.json([track]);
};

function memoryStore(opts: { config?: Record<string, any>; speech?: SpeechTranscript | null; queued?: boolean } = {}) {
  const state = {
    config: resolveMusicLyrics({ mediaAssetId: "ast_1", ...opts.config }),
    jobs: [] as { type: string; payload: Record<string, any>; scheduledAt?: Date }[],
    transcripts: new Map<string, any>(),
    speech: opts.speech ?? null,
  };
  const store: LyricsStore = {
    loadOutput: async id => (id === "out_1" ? { id, contentId: "cnt_1", config: state.config } : null),
    loadContext: async () => ({ title: "YOASOBI「夜に駆ける」 Official Music Video" }),
    loadAsset: async () => ({ id: "ast_1", duration: 12, originalFilename: "clip.mp4" }),
    loadSpeech: async () => state.speech,
    transcriptionQueued: async () => !!opts.queued,
    enqueue: async (type, payload, scheduledAt) => { state.jobs.push({ type, payload, scheduledAt }); },
    loadCache: async id => {
      const row = state.transcripts.get(`lyr_${id}`);
      return row ? { song: row.result.song, fullLines: row.result.fullLines, synced: row.result.synced, language: row.result.language } : null;
    },
    saveTranscript: async row => { state.transcripts.set(row.id, row); },
    updateConfig: async (_id, update) => { const next = update(state.config); if (next) state.config = next; },
  };
  return { store, state };
}
const now = () => new Date("2026-10-12T10:00:00.000Z");

test("without a transcript: queues media.transcribe, stores unaligned lyrics and schedules a follow-up", async () => {
  const { store, state } = memoryStore({ config: { lyrics: { status: "pending", requestId: "r1", lines: [] } } });
  await handleLyricsResolve({ contentId: "cnt_1", outputId: "out_1", requestId: "r1" }, { store, fetch: lrclib as any, now });
  expect(state.jobs[0]).toMatchObject({ type: JobType.MEDIA_TRANSCRIBE, payload: { contentId: "cnt_1", assetId: "ast_1" } });
  expect(state.jobs[1]).toMatchObject({ type: JobType.LYRICS_RESOLVE, payload: { outputId: "out_1", requestId: "r1", waitForTranscript: 1 } });
  expect(state.jobs[1].scheduledAt!.getTime() - now().getTime()).toBe(TRANSCRIPT_WAIT_SECONDS * 1000);
  expect(state.config.lyrics).toMatchObject({ status: "ready", requestId: "r1", alignment: "pending_transcript" });
  expect(state.config.lyrics.lines.map((l: any) => l.text)).toEqual(["沈むように溶けてゆくように", "二人だけの空が広がる夜に"]);
  expect(state.config).toMatchObject({ songTitle: "夜に駆ける", songArtist: "YOASOBI", creditLine: "© YOASOBI · Lirik: LRCLIB" });
  expect(state.transcripts.get("lyr_out_1")).toMatchObject({ contentId: "cnt_1", assetId: "ast_1", outputId: "out_1" });

  // Follow-up while the transcript is still pending: nothing changes, another wait is scheduled.
  const before = state.config;
  await handleLyricsResolve({ contentId: "cnt_1", outputId: "out_1", requestId: "r1", waitForTranscript: 1 }, { store, fetch: lrclib as any, now });
  expect(state.config).toBe(before);
  expect(state.jobs.at(-1)).toMatchObject({ type: JobType.LYRICS_RESOLVE, payload: { waitForTranscript: 2 } });

  // Transcript ready: the follow-up aligns the clip (it starts ~29 s into the song).
  state.speech = { status: "ready", lines: [{ start: 1.5, end: 4, text: "さよならだけだった" }, { start: 4.3, end: 7.5, text: "その一言で全てが分かった" }] };
  await handleLyricsResolve({ contentId: "cnt_1", outputId: "out_1", requestId: "r1", waitForTranscript: 2 }, { store, fetch: lrclib as any, now });
  expect(state.config.lyrics.alignment).toBe("aligned");
  expect(state.config.lyrics.lines[0].text).toBe("「さよなら」だけだった");
  expect(Math.abs(state.config.lyrics.song.clipOffsetSeconds - 28.9)).toBeLessThan(0.3);
});

test("does not queue a second transcription and ignores stale requests", async () => {
  const { store, state } = memoryStore({ queued: true, config: { lyrics: { status: "pending", requestId: "newer", lines: [] } } });
  await handleLyricsResolve({ contentId: "cnt_1", outputId: "out_1", requestId: "older" }, { store, fetch: lrclib as any, now });
  expect(state.jobs).toEqual([]);
  expect(state.config.lyrics.requestId).toBe("newer");
  await handleLyricsResolve({ contentId: "cnt_1", outputId: "out_1", requestId: "newer" }, { store, fetch: lrclib as any, now });
  expect(state.jobs.map(j => j.type)).toEqual([JobType.LYRICS_RESOLVE]);
});

test("follow-up runs never replace hand-edited lyrics", async () => {
  const edited = { status: "ready", requestId: "r1", alignment: "pending_transcript", edited: true, lines: [{ start: 0, end: 2, text: "ditulis editor" }] };
  const { store, state } = memoryStore({ speech: { status: "ready", lines: [{ start: 1, end: 3, text: "さよならだけだった" }] }, config: { lyrics: edited } });
  await handleLyricsResolve({ contentId: "cnt_1", outputId: "out_1", requestId: "r1", waitForTranscript: 3 }, { store, fetch: lrclib as any, now });
  expect(state.config.lyrics.lines[0].text).toBe("ditulis editor");
});

test("a missing song becomes a failed state with an Indonesian message instead of a crashed job", async () => {
  const notFound = async (input: string) => new URL(input).pathname === "/api/get" ? new Response("{}", { status: 404 }) : Response.json([]);
  const { store, state } = memoryStore({ speech: { status: "failed", lines: [] }, config: { lyrics: { status: "pending", requestId: "r9", lines: [] } } });
  await handleLyricsResolve({ contentId: "cnt_1", outputId: "out_1", requestId: "r9", song: { title: "Lagu Tak Dikenal", artist: "Anon" } }, { store, fetch: notFound as any, now });
  expect(state.config.lyrics).toMatchObject({ status: "failed", requestId: "r9" });
  expect(state.config.lyrics.error).toContain("LRCLIB");
  expect(state.jobs).toEqual([]);
});

test("a headline typed as the song title: lyrics found by the cleaned title, the headline stays on the card", async () => {
  const headline = "夜に駆ける, lagu yang bikin merinding..";
  // Like LRCLIB: only the real title matches.
  const strict = async (input: string) => {
    const url = new URL(input);
    const title = url.searchParams.get("track_name") ?? url.searchParams.get("q") ?? "";
    const hit = title === "夜に駆ける" || title === "YOASOBI 夜に駆ける";
    if (url.pathname === "/api/get") return hit ? lrclib(input) : new Response("{}", { status: 404 });
    return hit ? lrclib(input) : Response.json([]);
  };
  const speech = { status: "ready", lines: [{ start: 1.5, end: 4, text: "さよならだけだった" }, { start: 4.3, end: 7.5, text: "その一言で全てが分かった" }] };
  const { store, state } = memoryStore({ speech, config: { songTitle: headline, songArtist: "YOASOBI", lyrics: { status: "pending", requestId: "r2", lines: [] } } });
  await handleLyricsResolve({ contentId: "cnt_1", outputId: "out_1", requestId: "r2", song: { title: headline, artist: "YOASOBI" } }, { store, fetch: strict as any, now });
  expect(state.config.lyrics).toMatchObject({ status: "ready", alignment: "aligned", titleFallback: { typed: headline, used: "夜に駆ける", via: "cleaned" } });
  expect(state.config.songTitle).toBe("夜に駆ける");
  expect(state.config.cardTitle).toBe(headline);
  expect(state.config.lyrics.lines[0].text).toBe("「さよなら」だけだった");
});
