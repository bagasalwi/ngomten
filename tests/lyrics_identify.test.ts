import { expect, test } from "bun:test";
import { buildIdentifyMessages, extractJson, guessSongFromTitle, identifySong, parseSongIdentification } from "../packages/lyrics/src";

test("parseSongIdentification reads fenced JSON after reasoning and normalizes fields", () => {
  const raw = `<think>Probably YOASOBI {not json}</think>Berikut hasilnya:\n\`\`\`json\n{"title":"Idol","artist":"YOASOBI","album":"アイドル","originalTitle":"アイドル","label":"© Sony Music Entertainment (Japan) Inc.","language":"JA","confidence":1.7}\n\`\`\``;
  expect(parseSongIdentification(raw)).toEqual({
    title: "Idol", artist: "YOASOBI", album: "アイドル", originalTitle: "アイドル",
    label: "Sony Music Entertainment (Japan) Inc.", language: "ja", confidence: 1, method: "ai",
  });
});

test("parseSongIdentification returns null for unknown songs and garbage", () => {
  expect(parseSongIdentification('{"title": null, "artist": null, "confidence": 0}')).toBeNull();
  expect(parseSongIdentification('{"title": "Unknown", "artist": "YOASOBI"}')).toBeNull();
  expect(parseSongIdentification("Saya tidak tahu lagu ini.")).toBeNull();
  expect(parseSongIdentification("")).toBeNull();
  const partial = parseSongIdentification('{"title":"Lemon","artist":"Kenshi Yonezu","album":null,"language":"english please"}');
  expect(partial).toMatchObject({ title: "Lemon", artist: "Kenshi Yonezu", confidence: 0.5 });
  expect(partial?.album).toBeUndefined();
  expect(partial?.language).toBeUndefined();
});

test("extractJson handles braces inside strings and finds arrays", () => {
  expect(extractJson('x {"a":"b}c","n":{"m":1}} y', "object")).toEqual({ a: "b}c", n: { m: 1 } });
  expect(extractJson('ok: [{"i":0,"t":"[satu]"}] done', "array")).toEqual([{ i: 0, t: "[satu]" }]);
});

test("guessSongFromTitle handles common upload titles", () => {
  expect(guessSongFromTitle("YOASOBI「夜に駆ける」 Official Music Video")).toMatchObject({ artist: "YOASOBI", title: "夜に駆ける", method: "heuristic" });
  expect(guessSongFromTitle("Kenshi Yonezu - Lemon (Official MV) #jpop")).toMatchObject({ artist: "Kenshi Yonezu", title: "Lemon" });
  expect(guessSongFromTitle("Konser seru di Jakarta malam ini")).toBeNull();
});

test("identifySong asks the AI gateway with source context and falls back to the title heuristic", async () => {
  const bodies: any[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    bodies.push({ url, body: JSON.parse(String(init?.body)) });
    return Response.json({ choices: [{ message: { content: '{"title":"夜に駆ける","artist":"YOASOBI","label":"Sony Music Entertainment (Japan) Inc.","language":"ja","confidence":0.9}' } }] });
  };
  const ai = { apiBase: "https://gateway.test/v1/", apiKey: "k", model: "m" };
  const song = await identifySong({ title: "Cover viral di TikTok", heardLyrics: "沈むように溶けてゆくように" }, { ai, fetch: fetch as any });
  expect(song).toMatchObject({ title: "夜に駆ける", artist: "YOASOBI", method: "ai", confidence: 0.9 });
  expect(bodies[0].url).toBe("https://gateway.test/v1/chat/completions");
  expect(bodies[0].body.temperature).toBe(0);
  expect(bodies[0].body.messages[1].content).toContain("沈むように溶けてゆくように");
  const failing = async () => new Response("no", { status: 401 });
  expect(await identifySong({ title: "YOASOBI - Idol (Official Video)" }, { ai, fetch: failing as any })).toMatchObject({ title: "Idol", artist: "YOASOBI", method: "heuristic" });
  expect(await identifySong({ title: "YOASOBI - Idol" })).toMatchObject({ method: "heuristic" });
});

test("identify prompt marks editor-confirmed songs and never asks the model to guess", () => {
  const [, user] = buildIdentifyMessages({ title: "Klip", known: { title: "Lemon", artist: "Kenshi Yonezu" } });
  expect(user.content).toContain('"Lemon" oleh Kenshi Yonezu');
  expect(user.content).toContain("jangan menebak");
});
