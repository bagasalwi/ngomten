/**
 * What the reference text itself says about the work (12 Nov 2026): the desk writes the anime and
 * the tipe konten in the reference instead of filling Identitas, so a line like "Anime: Frieren",
 * a quoted title beside the kind word (Anime "Bocchi The Rock", "Fool Night" anime series) and
 * "Tipe: berita" are read from it. A title read this way is looked up like Identitas's; the kind
 * sets how the caption is written. Prose without such a marker names no title (the kind is then
 * only a guess from its words). Pure: the editor shows the reading under the box.
 */
import { DEFAULT_CONTENT_TYPES, type ContentTypeId } from "./content-types";
import { DEFAULT_WORK_KINDS, detectWorkKind, type WorkKindId } from "./work-kinds";

export interface ReferenceReading {
  title: string | null;
  /** "label": a line typed on purpose ("Anime: Frieren"); "mention": a quoted title beside the kind word in a sentence. */
  titleSource: "label" | "mention" | null;
  kind: WorkKindId | null;
  /** "written": the text says it (a label or the kind word beside a quoted title); "detected": a guess from its words. */
  kindSource: "written" | "detected" | null;
  contentType: ContentTypeId | null;
}

/** The words a label or a kind mention may use, per kind. */
const KIND_LABELS: Array<[WorkKindId, string[]]> = [
  ["anime", ["anime"]],
  ["film", ["film", "movie"]],
  ["series", ["serial", "series", "drama", "dorama"]],
  ["game", ["game", "gim"]],
  ["music", ["musik", "music", "lagu", "penyanyi", "artis", "band"]],
  ["person", ["tokoh"]],
  ["event", ["event", "acara"]],
];
const KIND_BY_WORD = new Map(KIND_LABELS.flatMap(([kind, words]) => words.map((word) => [word, kind] as const)));
const LABEL_WORDS = [...KIND_BY_WORD.keys()].join("|");
/** Kind words that sit beside a quoted title in a sentence (a person or an event is not quoted this way). */
const MENTION_WORDS = "anime|film|movie|serial|series|drama|game|lagu";
const OPEN = "\"“”'‘「『", CLOSE = "\"“”'’」』";

const LABEL_LINE = new RegExp(`^[ \\t]*(${LABEL_WORDS}|karya)[ \\t]*[:=][ \\t]*(.*)$`, "im");
const KIND_THEN_QUOTE = new RegExp(`(?:^|[^\\p{L}])(${MENTION_WORDS})[ \\t]+[${OPEN}]([^${OPEN}${CLOSE}\\n]{2,80})[${CLOSE}]`, "iu");
const QUOTE_THEN_KIND = new RegExp(`[${OPEN}]([^${OPEN}${CLOSE}\\n]{2,80})[${CLOSE}][ \\t]+(${MENTION_WORDS})(?![\\p{L}])`, "iu");
const TYPE_LINE = /^[ \t]*(?:tipe(?:[ \t]+konten)?|jenis[ \t]+konten)[ \t]*[:=][ \t]*(.+)$/im;

/** A title is a name, not a sentence: at most this many words. */
const TITLE_MAX_WORDS = 8;

function cleanTitle(raw: string): string | null {
  const title = raw.trim().replace(new RegExp(`^[${OPEN}]+|[${CLOSE}]+$`, "g"), "").replace(/[.,;:!?]+$/, "").replace(/\s+/g, " ").trim();
  if (title.length < 2 || title.length > 120) return null;
  return title.split(" ").length > TITLE_MAX_WORDS ? null : title;
}

function readContentType(value: string): ContentTypeId | null {
  const text = value.toLowerCase();
  if (/\b(fan|fans|fanmade|ai|penggemar)\b/.test(text)) return "fan";
  if (/\b(reupload|adegan|scene|momen)\b/.test(text)) return "reupload";
  if (/\b(berita|news|kabar)\b/.test(text)) return "news";
  return null;
}

export function readReference(text: string | null | undefined): ReferenceReading {
  const source = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!source.trim()) return { title: null, titleSource: null, kind: null, kindSource: null, contentType: null };
  const type = TYPE_LINE.exec(source);
  const contentType = type ? readContentType(type[1]) : null;

  const label = LABEL_LINE.exec(source);
  if (label) {
    const kind = KIND_BY_WORD.get(label[1].toLowerCase()) ?? null;
    const title = cleanTitle(label[2]);
    const titleSource = title ? "label" as const : null;
    if (kind) return { title, titleSource, kind, kindSource: "written", contentType };
    // "Karya: …" names the work without saying what it is.
    const guess = detectWorkKind(source);
    if (title) return { title, titleSource, kind: guess, kindSource: guess ? "detected" : null, contentType };
  }
  const before = KIND_THEN_QUOTE.exec(source), after = QUOTE_THEN_KIND.exec(source);
  const mention = before ? { word: before[1], title: before[2] } : after ? { word: after[2], title: after[1] } : null;
  if (mention) {
    const title = cleanTitle(mention.title);
    if (title) return { title, titleSource: "mention", kind: KIND_BY_WORD.get(mention.word.toLowerCase()) ?? null, kindSource: "written", contentType };
  }
  const detected = detectWorkKind(source);
  return { title: null, titleSource: null, kind: detected, kindSource: detected ? "detected" : null, contentType };
}

/** The line under the reference box: what was read, or the guessed kind, or "". */
export function describeReading(reading: ReferenceReading): string {
  const type = reading.contentType ? `Tipe ${DEFAULT_CONTENT_TYPES[reading.contentType].label}` : "";
  const kind = reading.kind ? DEFAULT_WORK_KINDS[reading.kind]?.label ?? "" : "";
  if (reading.title || reading.kindSource === "written" || type) {
    const parts = [reading.title ?? "", reading.kindSource === "written" || reading.title ? kind : "", type].filter(Boolean);
    return parts.length ? `Terbaca dari referensi: ${parts.join(" · ")}` : "";
  }
  return kind ? `Jenis ditebak dari teks: ${kind}` : "";
}

/**
 * The generation input with the reference's title as its title hint when Identitas gave none
 * (the hint is what the fact lookups and the web search start from). Unchanged otherwise.
 */
export function withReferenceTitle<T extends { context?: string; sourceText?: string; titleHint?: string }>(input: T): T {
  if (input.titleHint?.trim()) return input;
  const title = readReference(input.context || input.sourceText || "").title;
  return title ? { ...input, titleHint: title } : input;
}

/**
 * Identitas from a labelled line ("Anime: Frieren"): typed on purpose, so it is stored as the
 * content's Identitas (the design's badge, Konten's Karya filter and later runs follow it). A
 * quoted mention in a sentence is only a hint for the lookup: a post's "film \"terbaik\" tahun ini"
 * must not become one. Null without a labelled title and kind.
 */
export function referenceIdentity(text: string | null | undefined): { title: string; entityType: WorkKindId; season: "" } | null {
  const reading = readReference(text);
  if (!reading.title || reading.titleSource !== "label" || reading.kindSource !== "written" || !reading.kind) return null;
  return { title: reading.title, entityType: reading.kind, season: "" };
}

/**
 * The Identitas a content has: the filled one, else the first labelled line in its texts (the
 * reference, then the pasted source text), else whatever was given (an empty one, or none).
 */
export function identityWithReference<T extends { title: string }>(given: T | null | undefined, ...texts: Array<string | null | undefined>): T | { title: string; entityType: WorkKindId; season: "" } | undefined {
  if (given?.title.trim()) return given;
  for (const text of texts) {
    const read = referenceIdentity(text);
    if (read) return read;
  }
  return given ?? undefined;
}

/** The kind the reference names outright (not the guess), for the engine's kind choice. */
export function writtenWorkKind(text: string | null | undefined): WorkKindId | null {
  const reading = readReference(text);
  return reading.kindSource === "written" ? reading.kind : null;
}
