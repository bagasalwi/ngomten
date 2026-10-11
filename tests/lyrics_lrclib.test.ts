import { expect, test } from "bun:test";
import { LRCLIB_USER_AGENT, parsePlainLyrics, parseSyncedLyrics, scoreLrclibTrack, searchLrclib } from "../packages/lyrics/src";

const english = { id: 1, trackName: "Idol", artistName: "YOASOBI", albumName: "Idol", duration: 213, instrumental: false, plainLyrics: "Couldn't beat her smile", syncedLyrics: "[00:00.58] Couldn't beat her smile" };
const japanese = { id: 2, trackName: "アイドル", artistName: "YOASOBI", albumName: "推しの子", duration: 212, instrumental: false, plainLyrics: "無敵の笑顔で荒らすメディア", syncedLyrics: "[00:00.50] 無敵の笑顔で荒らすメディア\n[00:03.40] 知りたいその秘密ミステリアス" };
const plainOnly = { id: 3, trackName: "Idol", artistName: "YOASOBI", albumName: null, duration: 213, instrumental: false, plainLyrics: "line", syncedLyrics: null };
const instrumental = { id: 4, trackName: "Idol (Instrumental)", artistName: "YOASOBI", instrumental: true, plainLyrics: null, syncedLyrics: null };
const unrelated = { id: 5, trackName: "Racing into the Night", artistName: "Someone Else", plainLyrics: "x", syncedLyrics: "[00:01.00] x" };

function mockFetch(routes: Record<string, (url: URL) => Response>) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    calls.push({ url: input, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
    const handler = routes[url.pathname];
    return handler ? handler(url) : new Response("{}", { status: 404 });
  };
  return { fetch, calls };
}

test("searchLrclib queries get + search with a descriptive User-Agent and ranks synced lyrics in the hinted script first", async () => {
  const { fetch, calls } = mockFetch({
    "/api/get": () => Response.json(english),
    "/api/search": url => Response.json(url.searchParams.get("track_name") === "アイドル" ? [japanese, instrumental] : [english, plainOnly, unrelated, instrumental]),
  });
  const tracks = await searchLrclib({ title: "Idol", artist: "YOASOBI", altTitles: ["アイドル"], language: "ja" }, { fetch });
  expect(tracks.map(t => t.id)).toEqual([2, 1, 3]);
  expect(calls.every(c => c.headers["user-agent"] === LRCLIB_USER_AGENT)).toBe(true);
  expect(calls.map(c => new URL(c.url).pathname)).toEqual(["/api/get", "/api/search", "/api/search", "/api/search"]);
  expect(new URL(calls[0].url).searchParams.get("artist_name")).toBe("YOASOBI");
  expect(new URL(calls[3].url).searchParams.get("q")).toBe("YOASOBI Idol");
  // Without a language hint the English match on title wins.
  const english1 = await searchLrclib({ title: "Idol", artist: "YOASOBI" }, { fetch });
  expect(english1[0].id).toBe(1);
});

test("searchLrclib treats 404 as not found, tolerates single failures and throws only when LRCLIB is unreachable", async () => {
  const notFound = mockFetch({ "/api/get": () => Response.json({ code: 404 }, { status: 404 }), "/api/search": () => Response.json([]) });
  expect(await searchLrclib({ title: "Nope", artist: "Nobody" }, { fetch: notFound.fetch })).toEqual([]);
  const flaky = mockFetch({ "/api/get": () => new Response("boom", { status: 500 }), "/api/search": () => Response.json([japanese]) });
  expect((await searchLrclib({ title: "アイドル", artist: "YOASOBI" }, { fetch: flaky.fetch }))[0].id).toBe(2);
  const down = async () => { throw new Error("ECONNREFUSED"); };
  await expect(searchLrclib({ title: "x", artist: "y" }, { fetch: down as any })).rejects.toThrow("LRCLIB");
});

test("scoreLrclibTrack rejects instrumental and empty entries", () => {
  expect(scoreLrclibTrack(instrumental as any, { title: "Idol", artist: "YOASOBI" })).toBe(-1);
  expect(scoreLrclibTrack(english as any, { title: "Idol", artist: "YOASOBI" })).toBeGreaterThan(scoreLrclibTrack(plainOnly as any, { title: "Idol", artist: "YOASOBI" }));
});

test("parseSyncedLyrics reads word tags and caps lines before long instrumentals", () => {
  const lines = parseSyncedLyrics("[ar:YOASOBI]\n[00:10.00] <00:10.00> 沈む <00:10.80> ように <00:11.60>\n[00:12.00] short line\n[00:40.00] after a long break");
  expect(lines[0].text).toBe("沈む ように");
  expect(lines[0].words).toEqual([{ start: 10, end: 10.8, text: "沈む" }, { start: 10.8, end: 11.6, text: "ように" }]);
  expect(lines[1].start).toBe(12);
  expect(lines[1].end).toBe(18); // capped at 6 s instead of lasting until 40 s
  expect(lines[2]).toMatchObject({ start: 40, end: 44 });
});

test("parsePlainLyrics drops section markers and blank lines", () => {
  expect(parsePlainLyrics("[Chorus]\nFirst line\n\n (backing vocals) \nLast")).toEqual(["First line", "(backing vocals)", "Last"]);
});
