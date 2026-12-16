/**
 * AI helpers of the reels designs, with the global AI config (getAiConfig) through the lyrics
 * package's OpenAI-compatible chat call:
 *  - Quote "Saran terjemahan": one short dialogue line into Indonesian;
 *  - Facts "Saran AI": up to three draft facts from the content's own material (source text,
 *    context, caption, verified metadata, the speech transcript). Drafts never carry a source: the
 *    editor fills it in, and a draft blocks the render until it is marked as checked.
 * Pure prompt/parse functions plus runners that take the chat function, so tests need no network.
 */
import { extractJson } from "@ngomten/lyrics";
import { REELS_TEXT_LIMITS, type ReelsFact } from "@ngomten/template-engine";
import { editorRole } from "@ngomten/shared";

export type ChatFn = (messages: { role: "system" | "user"; content: string }[]) => Promise<string | null>;

export const QUOTE_TRANSLATE_MAX = 300;

export function buildQuoteTranslateMessages(text: string, language?: string) {
  return [
    { role: "system" as const, content: "Kamu penerjemah subtitle anime dan film ke Bahasa Indonesia. Balas hanya JSON yang valid." },
    {
      role: "user" as const,
      content: [
        `Terjemahkan satu baris dialog berikut ke Bahasa Indonesia yang wajar dan singkat${language ? ` (bahasa asal: ${language})` : ""}.`,
        "Terjemahkan apa adanya: jangan menambah, menjelaskan, atau mengubah makna.",
        `Baris: ${JSON.stringify(text)}`,
        'Jawab JSON saja: {"t":"..."}',
      ].join("\n\n"),
    },
  ];
}

/** The translation, or null when the reply has none (declined, empty, or the line unchanged). */
export function parseQuoteTranslation(raw: string | null | undefined, original: string): string | null {
  if (!raw) return null;
  const value = extractJson(raw, "object") as { t?: unknown; translation?: unknown } | undefined;
  const text = typeof value?.t === "string" ? value.t : typeof value?.translation === "string" ? value.translation : "";
  const clean = text.replace(/\s+/g, " ").trim().slice(0, REELS_TEXT_LIMITS.quoteText);
  return clean && clean !== original.trim() ? clean : null;
}

export type QuoteTranslateResult = { translation: string } | { translation: null; message: string };
export async function translateQuote(text: string, language: string | undefined, chat: ChatFn | null): Promise<QuoteTranslateResult> {
  if (!chat) return { translation: null, message: "AI belum diatur. Ketik terjemahannya sendiri." };
  const translation = parseQuoteTranslation(await chat(buildQuoteTranslateMessages(text, language)), text);
  return translation ? { translation } : { translation: null, message: "AI tidak memberi terjemahan untuk baris ini. Ketik terjemahannya sendiri." };
}

export interface FactsMaterial {
  /** The workspace's topic (Brand → Topik konten). */
  topic?: string | null;
  title?: string | null;
  sourceText?: string | null;
  context?: string | null;
  caption?: { headline?: string; hook?: string; body?: string } | null;
  /** Verified metadata lines, e.g. "Studio: CloverWorks". */
  metadata?: string[];
  /** What is said in the clip (speech transcript). */
  transcript?: string | null;
}

const clip = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The material block, or "" when there is nothing to draw facts from. */
export function factsMaterialText(material: FactsMaterial): string {
  const parts = [
    material.title ? `Judul konten: ${clip(material.title, 300)}` : "",
    material.sourceText ? `Teks sumber:\n${clip(material.sourceText, 4000)}` : "",
    material.context ? `Konteks editorial:\n${clip(material.context, 2000)}` : "",
    material.caption && (material.caption.headline || material.caption.body) ? `Caption:\n${[material.caption.headline, material.caption.hook, material.caption.body].map((v) => clip(v, 2000)).filter(Boolean).join("\n")}` : "",
    material.metadata?.length ? `Metadata terverifikasi:\n${material.metadata.map((line) => clip(line, 200)).join("\n")}` : "",
    material.transcript ? `Ucapan di video:\n${clip(material.transcript, 2000)}` : "",
  ].filter(Boolean);
  return parts.join("\n\n");
}

export function buildFactsMessages(material: string, count = 3, topic?: string | null) {
  return [
    { role: "system" as const, content: `Kamu ${editorRole(topic)} yang teliti. Kamu tidak pernah mengarang fakta. Balas hanya JSON yang valid.` },
    {
      role: "user" as const,
      content: [
        `Tulis paling banyak ${count} fakta menarik yang singkat dalam Bahasa Indonesia, HANYA dari BAHAN di bawah.`,
        "Aturan: setiap fakta harus tertulis atau tersirat jelas di bahan. Jangan menambah nama, angka, tanggal, atau klaim yang tidak ada di bahan. Jika bahan tidak cukup, tulis lebih sedikit fakta atau array kosong. Jangan menulis sumber atau tautan.",
        `Judul fakta maksimal 80 karakter; isi maksimal 220 karakter.`,
        `BAHAN:\n${material}`,
        'Jawab JSON saja: [{"title":"...","body":"..."}]',
      ].join("\n\n"),
    },
  ];
}

/** Draft facts from the reply: titled, trimmed to the limits, marked as drafts, never with a source. */
export function parseFactDrafts(raw: string | null | undefined, count = 3): ReelsFact[] {
  if (!raw) return [];
  const value = extractJson(raw, "array");
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item: any) => ({ title: clip(item.title, REELS_TEXT_LIMITS.factTitle), body: clip(item.body ?? item.isi, REELS_TEXT_LIMITS.factBody) }))
    .filter((fact) => fact.title)
    .slice(0, count)
    .map((fact) => ({ ...fact, source: "", seconds: null, draft: true }));
}

export type FactsSuggestResult = { drafts: ReelsFact[]; message?: string };
export async function suggestFacts(material: FactsMaterial, chat: ChatFn | null, count = 3): Promise<FactsSuggestResult> {
  const text = factsMaterialText(material);
  if (!text) return { drafts: [], message: "Belum ada bahan untuk fakta (teks sumber, konteks, caption, atau transkrip). Tulis faktanya sendiri." };
  if (!chat) return { drafts: [], message: "AI belum diatur. Tulis faktanya sendiri." };
  const drafts = parseFactDrafts(await chat(buildFactsMessages(text, count, material.topic)), count);
  return drafts.length ? { drafts } : { drafts: [], message: "AI tidak menemukan fakta yang bisa dipastikan dari bahan konten ini. Tulis faktanya sendiri." };
}
