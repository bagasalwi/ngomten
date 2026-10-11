import { expect, test } from "bun:test";
import { alignClipToSong, textGrams, containment, timePlainLyrics, normalizeForMatch } from "../packages/lyrics/src";
import type { TimedLine } from "../packages/shared/src";

const verses = [
  "沈むように溶けてゆくように", "二人だけの空が広がる夜に", "さよならだけだった", "その一言で全てが分かった",
  "日が沈み出した空と君の姿", "フェンス越しに重なっていた", "初めて会った日から", "僕の心の全てを奪った",
  "Take my hand and run into the night", "騒がしい日々に笑えない君に", "思い付く限り眩しい明日を", "明けない夜に落ちてゆく前に",
  "涙が零れそうでも", "I will hold you till the morning light", "どこか儚い空気を纏う君は", "寂しい目をしてたんだ",
  "いつだってチックタックと", "鳴る世界で何度だってさ", "触れる心無い言葉うるさい声に", "涙が零れそうでも",
  "ありきたりな喜びきっと二人なら見つけられる", "Dancing in the city lights tonight", "君の手を取って", "夜に駆けていく",
];
// Song timeline: one line every 4.1 s from 3 s; the chorus (indexes 9-11) comes back at 24-26.
const songTexts = [...verses, "騒がしい日々に笑えない君に", "思い付く限り眩しい明日を", "明けない夜に落ちてゆく前に", "最後の言葉はさよなら"];
const song: TimedLine[] = songTexts.map((text, i) => ({ start: 3 + i * 4.1, end: 3 + (i + 1) * 4.1, text }));

/** What a speech engine hears in a clip that starts `offset` s into the song (segments drift a bit, words misheard). */
function hear(offset: number, from: number, to: number, mishear: (text: string, i: number) => string = t => t): TimedLine[] {
  return song.slice(from, to).map((line, i) => ({ start: line.start - offset + (i % 2 ? 0.2 : -0.1), end: line.end - offset - 0.3, text: mishear(line.text, i) }));
}

test("finds the clip offset on a synthetic transcript despite misheard words and JP/EN mixes", () => {
  const offset = 47.3;
  const transcript = hear(offset, 12, 18, (text, i) => i === 1 ? "I will hold you till the mourning lie" : i === 3 ? text.replace("寂しい", "さびしい") : i === 4 ? text.slice(0, -2) : text);
  const result = alignClipToSong(song, transcript, { clipDuration: 25 });
  expect(Math.abs(result.offset - offset)).toBeLessThan(0.3);
  expect(result.lowConfidence).toBe(false);
  expect(result.ambiguous).toBe(false);
  expect(result.confidence).toBeGreaterThan(0.6);
  expect(result.matchedLines).toBeGreaterThanOrEqual(4);
});

test("an unrelated transcript is flagged as low confidence", () => {
  const transcript: TimedLine[] = [
    { start: 0.5, end: 3, text: "Halo semuanya selamat datang di kanal kami" },
    { start: 3.2, end: 6, text: "hari ini kita bahas berita anime terbaru" },
    { start: 6.5, end: 9, text: "jangan lupa like dan subscribe ya" },
  ];
  const result = alignClipToSong(song, transcript, { clipDuration: 10 });
  expect(result.lowConfidence).toBe(true);
  expect(result.confidence).toBeLessThan(0.45);
});

test("a clip of a repeated chorus is reported as ambiguous", () => {
  const result = alignClipToSong(song, hear(song[9].start - 1, 9, 12), { clipDuration: 14 });
  expect(result.lowConfidence).toBe(false);
  expect(result.ambiguous).toBe(true);
});

test("no transcript or no lyrics means no alignment", () => {
  expect(alignClipToSong(song, []).lowConfidence).toBe(true);
  expect(alignClipToSong([], hear(10, 0, 3)).confidence).toBe(0);
});

test("fuzzy text helpers tolerate kana/width differences", () => {
  expect(normalizeForMatch("ＴＡＫＥ my hand!")).toBe("take my hand");
  expect(containment(textGrams("カタカナ"), textGrams("かたかな"))).toBe(1);
});

test("plain lyrics borrow transcript timing in order", () => {
  const plain = ["沈むように溶けてゆくように", "二人だけの空が広がる夜に", "さよならだけだった"];
  const transcript: TimedLine[] = [
    { start: 1, end: 4, text: "しずむように溶けてゆくように" },
    { start: 4.5, end: 5, text: "(拍手)" },
    { start: 5.2, end: 8, text: "二人だけの空が広がる夜に" },
  ];
  const { lines, confidence } = timePlainLyrics(plain, transcript);
  expect(lines).toEqual([{ start: 1, end: 4, text: plain[0] }, { start: 5.2, end: 8, text: plain[1] }]);
  expect(confidence).toBeGreaterThan(0.45);
});
