/**
 * Local Japanese → romaji (Hepburn) for lyric lines, without AI.
 *
 * kuromoji splits the line into words and gives each word's reading (katakana, including the
 * readings of kanji); wanakana turns readings into romaji. Particles are written as they are
 * pronounced (は → wa, へ → e, を → o) and verb endings stay attached to their verb, so lines
 * read like "Tada surikomareta bijon". Latin words and numbers pass through unchanged.
 *
 * Readings come from a general dictionary, so a few song-specific readings (e.g. 宇宙 sung as
 * "sora") can differ; every line stays editable in the editor.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { toRomaji } from "wanakana";

type Token = { surface_form: string; pos: string; pos_detail_1: string; reading?: string };
type Tokenizer = { tokenize(text: string): Token[] };

let building: Promise<Tokenizer> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
/** The dictionary takes ~190 MB once loaded; let it go after a while without use. */
const IDLE_RELEASE_MS = 5 * 60 * 1000;

function scheduleRelease() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { building = null; idleTimer = null; }, IDLE_RELEASE_MS);
  (idleTimer as any).unref?.();
}

function loadTokenizer(): Promise<Tokenizer> {
  scheduleRelease();
  building ??= new Promise<Tokenizer>((resolve, reject) => {
    const require = createRequire(import.meta.url);
    const kuromoji = require("kuromoji");
    const dicPath = join(dirname(require.resolve("kuromoji/package.json")), "dict");
    kuromoji.builder({ dicPath }).build((error: Error | null, tokenizer: Tokenizer) => (error ? reject(error) : resolve(tokenizer)));
  }).catch((error) => {
    building = null;
    throw error;
  });
  return building;
}

const KANA = /[぀-ヿ]/;
const JAPANESE = /[぀-ヿ㐀-䶿一-鿿]/;
const HANGUL = /[가-힯ᄀ-ᇿ㄰-㆏]/;

/**
 * Whether a line should get Japanese romaji. Kanji-only lines count as Japanese only when the
 * song is Japanese (so Chinese lyrics are not read with Japanese readings).
 */
export function isJapaneseLine(text: string, language?: string): boolean {
  if (!text || HANGUL.test(text) || !JAPANESE.test(text)) return false;
  if (language && language !== "ja") return KANA.test(text) && !/^zh/.test(language);
  return true;
}

const OPENING = new Set(["「", "『", "（", "(", "【", "〈", "《", "\""]);
const CLOSING = new Set(["」", "』", "）", ")", "】", "〉", "》", "、", "。", "！", "？", "!", "?", ",", ".", "…", "〜", "～"]);
const PUNCTUATION: Record<string, string> = { "、": ",", "。": ".", "！": "!", "？": "?", "「": "\"", "」": "\"", "『": "\"", "』": "\"", "・": " ", "〜": "~", "～": "~", "…": "...", "　": " ", "（": "(", "）": ")" };

/** Words that belong to the previous word (verb endings, auxiliaries, suffixes, the て/で form, prefixes). */
function attaches(token: Token, previous: Token | undefined): boolean {
  if (!previous || previous.pos === "記号") return false;
  if (previous.pos === "接頭詞") return true; // 非 + 現実 → higenjitsu
  const verbLike = previous.pos === "動詞" || previous.pos === "形容詞" || previous.pos === "助動詞";
  const teForm = previous.pos === "助詞" && previous.pos_detail_1 === "接続助詞" && /^[てで]$/.test(previous.surface_form);
  if (token.pos === "助動詞") return verbLike; // 刷り込ま+れ+た, but マイノリティ de (copula stays apart)
  if (token.pos === "助詞" && token.pos_detail_1 === "接続助詞" && /^[てでば]$/.test(token.surface_form)) return verbLike;
  if (token.pos_detail_1 === "接尾") return true;
  if (token.pos_detail_1 === "非自立") return previous.pos === "動詞" || teForm; // 呼んで+い+た
  if (token.pos === "動詞" && previous.pos === "動詞") return true; // 走り+出す
  return false;
}

/** Foreign-sound katakana that wanakana splits (ティ → "tei"); Hepburn keeps them as one syllable. */
const FOREIGN: Record<string, string> = {
  "ティ": "ti", "ディ": "di", "トゥ": "tu", "ドゥ": "du", "テュ": "tyu", "デュ": "dyu",
  "ファ": "fa", "フィ": "fi", "フェ": "fe", "フォ": "fo", "フュ": "fyu",
  "ヴァ": "va", "ヴィ": "vi", "ヴェ": "ve", "ヴォ": "vo", "ヴュ": "vyu", "ヴ": "vu",
  "ウィ": "wi", "ウェ": "we", "ウォ": "wo", "シェ": "she", "ジェ": "je", "チェ": "che",
  "ツァ": "tsa", "ツィ": "tsi", "ツェ": "tse", "ツォ": "tso", "イェ": "ye", "クァ": "kwa", "グァ": "gwa",
};

function kanaToRomaji(reading: string): string {
  const kata = reading.replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60));
  let out = "", run = "";
  for (let i = 0; i < kata.length; i++) {
    const pair = kata.slice(i, i + 2), single = kata[i];
    // ー right after a foreign syllable lengthens its vowel (ティー → tii).
    if (single === "ー" && !run && /[aeiou]$/.test(out)) { out += out.slice(-1); continue; }
    const mapped = FOREIGN[pair] ? (i++, FOREIGN[pair]) : single === "ヴ" ? FOREIGN["ヴ"] : null;
    if (mapped === null) { run += single; continue; }
    // A small ッ right before a foreign syllable doubles its first consonant.
    if (run.endsWith("ッ")) { run = run.slice(0, -1); out += toRomaji(run) + mapped[0] + mapped; }
    else out += toRomaji(run) + mapped;
    run = "";
  }
  return out + toRomaji(run);
}

function tokenRomaji(token: Token): string {
  const surface = token.surface_form;
  if (token.pos === "記号") return PUNCTUATION[surface] ?? surface;
  if (token.pos === "助詞") {
    if (surface === "は") return "wa";
    if (surface === "へ") return "e";
    if (surface === "を") return "o";
  }
  if (!JAPANESE.test(surface)) return surface; // Latin, digits, emoji
  const reading = token.reading && token.reading !== "*" ? token.reading : surface;
  // Unknown kanji without a reading stay as written rather than being guessed.
  return KANA.test(reading) ? kanaToRomaji(reading) : reading;
}

/** Romaji for one Japanese line; "" when the line has nothing to romanize. */
export async function romanizeJapanese(text: string): Promise<string> {
  const tokenizer = await loadTokenizer();
  const tokens = tokenizer.tokenize(text);
  let out = "";
  let sokuon = false; // a word ending in っ doubles the next word's first consonant (撮っ+た → totta)
  tokens.forEach((token, index) => {
    const surface = token.surface_form;
    const reading = token.reading && token.reading !== "*" ? token.reading : surface;
    const endsSmallTsu = JAPANESE.test(surface) && /[っッ]$/.test(reading) && token.pos !== "記号";
    let part = endsSmallTsu ? tokenRomaji({ ...token, reading: reading.slice(0, -1) }) : tokenRomaji(token);
    if (sokuon && /^[b-df-hj-np-tv-z]/i.test(part)) part = (part.startsWith("ch") ? "t" : part[0]) + part;
    sokuon = endsSmallTsu;
    if (!part) return;
    const previous = tokens[index - 1];
    const closingMark = token.pos === "記号" && CLOSING.has(surface);
    const afterOpeningMark = previous?.pos === "記号" && OPENING.has(previous.surface_form);
    const glue = !out || /\s$/.test(out) || closingMark || afterOpeningMark || attaches(token, previous);
    out += glue ? part : ` ${part}`;
  });
  const clean = out.replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").trim();
  // Capitalise the first letter (after any opening quote).
  return clean.replace(/^([^A-Za-z]*)([a-z])/, (_, lead: string, letter: string) => lead + letter.toUpperCase());
}

/**
 * Fills `romanized` for Japanese lines that lack it. Lines the user already romanized, and
 * non-Japanese lines, are returned unchanged.
 */
export async function addLocalRomaji<T extends { text: string; romanized?: string }>(lines: T[], language?: string, options: { overwrite?: boolean } = {}): Promise<T[]> {
  if (!lines.some((line) => isJapaneseLine(line.text, language) && (options.overwrite || !line.romanized))) return lines;
  const out: T[] = [];
  for (const line of lines) {
    if (!isJapaneseLine(line.text, language) || (line.romanized && !options.overwrite)) { out.push(line); continue; }
    const romanized = (await romanizeJapanese(line.text)).slice(0, 300);
    out.push(romanized ? { ...line, romanized } : line);
  }
  return out;
}
