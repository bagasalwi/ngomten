import { expect, test } from "bun:test";
import { resolveLyrics, parseTranslation, addRomanizationAndTranslation } from "../packages/lyrics/src";

const lrc = [
  "[00:00.90] 沈むように溶けてゆくように", "[00:07.73] 二人だけの空が広がる夜に", "[00:14.49]",
  "[00:30.40] 「さよなら」だけだった", "[00:33.23] その一言で全てが分かった", "[00:36.93] 日が沈み出した空と君の姿",
  "[00:41.34] フェンス越しに重なっていた", "[00:45.24] 初めて会った日から", "[00:48.21] 僕の心の全てを奪った",
].join("\n");
const track = { id: 37176193, trackName: "夜に駆ける", artistName: "YOASOBI", albumName: "THE BOOK", duration: 267, instrumental: false, plainLyrics: "x", syncedLyrics: lrc };

/** LRCLIB + AI gateway in one fake fetch; records AI prompts. */
function fakeNetwork(opts: { lrclib?: any[]; translate?: boolean } = {}) {
  const prompts: string[] = [];
  const fetch = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "lrclib.net") {
      if (url.pathname === "/api/get") return opts.lrclib?.length ? Response.json(opts.lrclib[0]) : new Response("{}", { status: 404 });
      return Response.json(opts.lrclib ?? []);
    }
    const body = JSON.parse(String(init?.body));
    const user = body.messages[1].content as string;
    prompts.push(user);
    if (user.includes("Baris:")) {
      const lines = JSON.parse(user.slice(user.indexOf("Baris:\n") + 7, user.indexOf("\n\nJawab"))) as { i: number; text: string }[];
      return Response.json({ choices: [{ message: { content: JSON.stringify(lines.map(l => ({ i: l.i, r: `romaji ${l.i}`, t: `terjemahan ${l.i}` }))) } }] });
    }
    return Response.json({ choices: [{ message: { content: '{"title":"夜に駆ける","artist":"YOASOBI","album":"THE BOOK","label":"Sony Music Entertainment (Japan) Inc.","language":"ja","confidence":0.95}' } }] });
  };
  return { fetch: fetch as any, prompts };
}
const ai = { apiBase: "https://gateway.test/v1", apiKey: "k", model: "m" };

test("synced lyrics + transcript: aligned, sliced to the clip window only, romanized and translated, credited", async () => {
  const net = fakeNetwork({ lrclib: [track] });
  // Clip starts 29 s into the song and lasts 12 s; the transcript heard two lines.
  const speech = [{ start: 1.5, end: 4, text: "さよならだけだった" }, { start: 4.3, end: 7.5, text: "その一言ですべてが分かった" }, { start: 8, end: 12, text: "日が沈み出した空と君の姿" }];
  const result = await resolveLyrics({ context: { title: "Cover viral" }, clipDuration: 12, speech }, { fetch: net.fetch, ai });
  expect(result.found).toBe(true);
  expect(result.alignment).toBe("aligned");
  expect(Math.abs(result.clipOffsetSeconds - 28.9)).toBeLessThan(0.3);
  // Only the lines inside the 12 s window, on the clip timeline (copyright: no full song).
  expect(result.lines.map(l => l.text)).toEqual(["「さよなら」だけだった", "その一言で全てが分かった", "日が沈み出した空と君の姿"]);
  expect(result.lines.every(l => l.start >= 0 && l.end <= 12)).toBe(true);
  // Japanese romaji is made locally (the model's "romaji 0" is not used); translation comes from the model.
  expect(result.lines[0]).toMatchObject({ romanized: "\"Sayonara\" dake datta", translation: "terjemahan 0" });
  // Translation is cached in the song lines for later re-slicing; lines outside the clip stay untranslated.
  expect(result.fullLines.find(l => l.text.startsWith("「さよなら」"))?.translation).toBe("terjemahan 0");
  expect(result.fullLines[0].translation).toBeUndefined();
  expect(result.song).toMatchObject({ title: "夜に駆ける", artist: "YOASOBI", album: "THE BOOK", credit: "© Sony Music Entertainment (Japan) Inc.", lyricsSource: "LRCLIB" });
  expect(net.prompts.some(p => p.includes("沈むように溶けてゆくように"))).toBe(false);
});

test("manual song + manual offset skip identification guesses and auto alignment", async () => {
  const net = fakeNetwork({ lrclib: [track] });
  const result = await resolveLyrics({ context: {}, clipDuration: 10, override: { title: "夜に駆ける", artist: "YOASOBI" }, clipOffsetSeconds: 0, translate: false }, { fetch: net.fetch });
  expect(result.identifyMethod).toBe("manual");
  expect(result.alignment).toBe("manual");
  expect(result.lines.map(l => l.text)).toEqual(["沈むように溶けてゆくように", "二人だけの空が広がる夜に"]);
  expect(result.lines[1]).toMatchObject({ start: 7.73, end: 10 });
});

test("no transcript yet: lyrics start at the song start and the result waits for the transcript", async () => {
  const result = await resolveLyrics({ context: { title: "YOASOBI「夜に駆ける」" }, clipDuration: 15, translate: false }, { fetch: fakeNetwork({ lrclib: [track] }).fetch });
  expect(result.alignment).toBe("pending_transcript");
  expect(result.clipOffsetSeconds).toBe(0);
  expect(result.notice).toContain("Menunggu transkrip");
});

test("lyrics not on LRCLIB: falls back to the transcript and marks the source", async () => {
  const speech = [{ start: 0.5, end: 3, text: "lagu daerah yang belum ada liriknya" }];
  const result = await resolveLyrics({ context: { title: "Penyanyi - Lagu Langka" }, clipDuration: 5, speech }, { fetch: fakeNetwork({ lrclib: [] }).fetch, ai });
  expect(result.found).toBe(false);
  expect(result.alignment).toBe("transcript_only");
  expect(result.song.lyricsSource).toBe("Transkripsi otomatis");
  expect(result.lines[0].text).toBe("lagu daerah yang belum ada liriknya");
});

test("plain lyrics only: timing comes from the transcript", async () => {
  const plain = { ...track, id: 9, syncedLyrics: null, plainLyrics: "「さよなら」だけだった\nその一言で全てが分かった" };
  const speech = [{ start: 1, end: 3, text: "さよならだけだった" }, { start: 3.5, end: 6, text: "その一言で全てが分かった" }];
  const result = await resolveLyrics({ context: {}, override: { title: "夜に駆ける", artist: "YOASOBI" }, clipDuration: 8, speech, translate: false }, { fetch: fakeNetwork({ lrclib: [plain] }).fetch });
  expect(result.synced).toBe(false);
  expect(result.alignment).toBe("aligned");
  expect(result.lines).toEqual([{ start: 1, end: 3, text: "「さよなら」だけだった" }, { start: 3.5, end: 6, text: "その一言で全てが分かった" }]);
});

test("translation parsing ignores extra/malformed entries and never touches the lyric text", async () => {
  expect(parseTranslation('[{"i":1,"r":"","t":"Dua"},{"i":7,"t":"x"},"bad",{"i":0,"r":"satu","t":"Satu"}]', 2)).toEqual([{ romanized: "satu", translation: "Satu" }, { romanized: undefined, translation: "Dua" }]);
  const lines = [{ start: 0, end: 1, text: "Hello" }, { start: 1, end: 2, text: "君の手を取って" }];
  const fetch = async () => Response.json({ choices: [{ message: { content: '[{"i":0,"r":"herou","t":"Halo"},{"i":1,"r":"kimi no te wo totte","t":"Kuraih tanganmu"}]' } }] });
  const out = await addRomanizationAndTranslation(lines, { title: "t" }, { ai, fetch: fetch as any });
  expect(out[0]).toEqual({ start: 0, end: 1, text: "Hello", translation: "Halo" });
  // Local romaji wins over the model's ("wo" → Hepburn "o").
  expect(out[1]).toMatchObject({ text: "君の手を取って", romanized: "Kimi no te o totte", translation: "Kuraih tanganmu" });
  // Already Indonesian songs are not sent to the model (local romaji still applies to Japanese lines).
  const indonesian = await addRomanizationAndTranslation(lines, { language: "id" }, { ai, fetch: (() => { throw new Error("no call"); }) as any });
  expect(indonesian.map(line => line.text)).toEqual(lines.map(line => line.text));
  expect(indonesian.every(line => !line.translation)).toBe(true);
});
