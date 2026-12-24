import { editorRole } from "@ngomten/shared/src/editor-role";

/**
 * What a caption looks up before it is written (24 Dec 2026, "faktanya kurang"). The search asked
 * the post's own first sentence: 138 of 185 times a remark like "It's such a short scene, but
 * remains one of the most accurate …", which names no work. A short AI call now says what the post
 * is about and what to look up; replayed on past contents, the planned searches found 67% of the
 * facts in the captions people chose, the raw sentence 49%. Pure: the engine makes the calls.
 */
export interface ResearchPlan {
  /** The work, person or event by its own name, "" when the post does not say. */
  subject: string;
  queries: string[];
}

const QUERIES = 3, QUERY_MAX = 120;
/** How many results the writer gets, and how much of their text the fact check reads. */
export const RESEARCH_SOURCES = 14;
export const RESEARCH_TEXT_MAX = 10_000;

const squeeze = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
/** A post's text without what is not said in it: links, accounts, tags and clip times. */
const spoken = (post: unknown) => squeeze(post).replace(/https?:\S+/gi, " ").replace(/[@#＃][\p{L}\p{N}_]+/gu, " ").replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
  // A Japanese date's month is written as a word in Indonesian.
  .replace(/\d{1,2}月/g, " ");

export function buildResearchPlanMessages(material: string, options: { title?: string | null; topic?: string | null } = {}) {
  return [
    { role: "system" as const, content: `Kamu ${editorRole(options.topic, "periset redaksi media sosial Indonesia")}. Kamu menentukan apa yang dicari sebelum sebuah kabar ditulis. Jawab hanya JSON.` },
    {
      role: "user" as const,
      content: [
        "Post di bawah akan dijadikan caption berita singkat. Tentukan karya, orang, atau acara yang dibahas (nama itu kadang hanya ada di balasan atau catatannya), lalu susun kata kunci pencarian web untuk mencari faktanya.",
        `POST:\n${material}`,
        options.title ? `Menurut redaksi ini tentang: ${options.title}` : "",
        "Kata kunci: 2 sampai 3, masing-masing 3 sampai 9 kata, menyebut nama karya, orang, atau acaranya dalam ejaan resmi (Inggris atau Jepang), tanpa kalimat opini dan tanpa tagar. Yang pertama untuk kabar atau kejadiannya (rilis, tanggal, trailer, acara); yang kedua untuk siapa di baliknya (studio, sutradara, pemeran, penulis, penerbit) atau latar kejadiannya.",
        'Jawab JSON saja: {"subjek":"nama resminya, kosong bila post tidak menyebutnya","kueri":["…","…"]}',
      ].filter(Boolean).join("\n\n"),
    },
  ];
}

/** The plan in a reply, or null when it holds no usable query. */
export function parseResearchPlan(raw: string | null | undefined): ResearchPlan | null {
  const json = String(raw ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  let value: { subjek?: unknown; kueri?: unknown };
  try { value = JSON.parse(json); } catch { return null; }
  if (!Array.isArray(value.kueri)) return null;
  const queries: string[] = [];
  for (const item of value.kueri) {
    if (typeof item !== "string") continue;
    const query = squeeze(item.replace(/https?:\S+/gi, " ").replace(/[@#＃][\p{L}\p{N}_]+/gu, " ").replace(/["“”「」]/g, " ")).slice(0, QUERY_MAX).trim();
    if (query.length < 3 || queries.some((known) => known.toLowerCase() === query.toLowerCase())) continue;
    queries.push(query);
    if (queries.length === QUERIES) break;
  }
  return queries.length ? { subject: typeof value.subjek === "string" ? squeeze(value.subjek).slice(0, 160) : "", queries } : null;
}

const plain = (number: string) => number.replace(/[.,]/g, "").replace(/^0+(?=\d)/, "");
const numbers = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];

/** The dates and counts a post states, in its order, each once (at most eight). */
export function numbersInPost(post: unknown): string[] {
  return [...new Set(numbers(spoken(post)))].slice(0, 8);
}

/** The post's numbers a text does not have. */
export function missingNumbers(post: unknown, text: string): string[] {
  const written = new Set(numbers(text).map(plain));
  return numbersInPost(post).filter((number) => !written.has(plain(number)));
}

/** The prompt block that puts facts before mood. Not for a caption that follows a written reference. */
export function factsFirstInstruction(post: unknown): string {
  const stated = numbersInPost(post);
  return [
    "Fakta dulu: fakta utamanya (karya atau orangnya, apa yang terjadi, kapan atau di mana bila ada di sumber) tertulis paling lambat di kalimat kedua, di semua pilihan.",
    "Pembuka dan isi bersama-sama memuat sedikitnya empat fakta konkret dari konteks, post, atau hasil pencarian: tanggal, tempat atau platform, angka, dan siapa di baliknya (sutradara, studio, pemeran, penulis). Fakta itu menggantikan kalimat perasaan yang umum, bukan menambah panjang. Yang tidak ada di sumber tidak ditulis.",
    stated.length ? `Angka dan tanggal dari post yang harus ikut: ${stated.join(", ")}.` : "",
  ].filter(Boolean).join("\n");
}

/** One key for the same material: the post, and what a person typed beside it. */
export function researchKey(input: { context?: string | null; sourceText?: string | null; post?: string | null; title?: string | null }): string {
  const post = squeeze(input.post || input.sourceText).toLowerCase(), typed = squeeze(input.context).toLowerCase();
  return JSON.stringify([post || typed, typed === post ? "" : post ? typed : "", squeeze(input.title).toLowerCase()]);
}

/**
 * Finished research for a while: "Buat 3 pilihan baru" comes minutes after the first caption and
 * writes from the same facts, without paying for the same searches again.
 */
export class ResearchCache<T> {
  private readonly kept = new Map<string, { at: number; value: T }>();
  constructor(private readonly forMs = 3 * 3600_000, private readonly size = 60, private readonly now: () => number = Date.now) {}
  get(key: string): T | undefined {
    const found = this.kept.get(key);
    if (found && this.now() - found.at < this.forMs) return found.value;
    this.kept.delete(key);
    return undefined;
  }
  set(key: string, value: T): void {
    this.kept.delete(key);
    this.kept.set(key, { at: this.now(), value });
    if (this.kept.size > this.size) this.kept.delete(this.kept.keys().next().value!);
  }
}
