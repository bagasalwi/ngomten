import { extractJson } from "@mokusocial/lyrics";
import type { TimedLine } from "@mokusocial/shared";
import type { ChatFn } from "./reels-ai";

/**
 * "Buat CC Indonesia": the speech transcript's lines translated to Indonesian, timings untouched,
 * in batches of 40 lines (one AI call each). Each translated line replaces the subtitle's text;
 * the original stays on the transcript row (Transkrip ulang brings it back) and in `original`.
 * A line the model leaves out keeps its text. Pure except for the chat function, so tests need no network.
 */
export const TRANSLATE_BATCH = 40;

export interface TranslatedLine extends TimedLine { original?: string }

export function buildSubtitleTranslateMessages(lines: Array<{ i: number; text: string }>, language?: string | null) {
  return [
    { role: "system" as const, content: "Kamu penerjemah subtitle film dan anime ke Bahasa Indonesia. Balas hanya JSON yang valid." },
    {
      role: "user" as const,
      content: [
        `Terjemahkan baris subtitle berikut ke Bahasa Indonesia yang wajar, singkat, dan enak dibaca di layar${language ? ` (bahasa asal: ${language})` : ""}. Satu baris masuk, satu baris keluar, nomor yang sama.`,
        "Terjemahkan apa adanya: jangan menambah, menjelaskan, menggabungkan, atau mengubah makna. Nama tokoh dan istilah tetap. Baris yang hanya musik atau tanpa ucapan: kosongkan.",
        `Baris:\n${lines.map((line) => `${line.i}: ${JSON.stringify(line.text)}`).join("\n")}`,
        'Jawab JSON saja: {"lines":[{"i":1,"t":"..."}]}',
      ].join("\n\n"),
    },
  ];
}

/** The translations by line number from a reply; empty when it holds none. */
export function parseSubtitleTranslation(raw: string | null | undefined): Map<number, string> {
  const out = new Map<number, string>();
  if (!raw) return out;
  const value = extractJson(raw, "object") as { lines?: unknown } | undefined;
  const list = Array.isArray(value?.lines) ? value!.lines : (extractJson(raw, "array") as unknown[] | undefined) ?? [];
  for (const item of list) {
    const i = Number((item as any)?.i);
    const text = typeof (item as any)?.t === "string" ? (item as any).t : typeof (item as any)?.text === "string" ? (item as any).text : "";
    if (Number.isInteger(i) && i > 0) out.set(i, text.replace(/\s+/g, " ").trim().slice(0, 300));
  }
  return out;
}

/** The lines with Indonesian text (timings and words kept); `translated` counts the lines the model answered. */
export async function translateSubtitleLines(lines: TimedLine[], chat: ChatFn, language?: string | null): Promise<{ lines: TranslatedLine[]; translated: number }> {
  const out: TranslatedLine[] = lines.map((line) => ({ ...line }));
  let translated = 0;
  for (let start = 0; start < lines.length; start += TRANSLATE_BATCH) {
    const batch = lines.slice(start, start + TRANSLATE_BATCH).map((line, offset) => ({ i: start + offset + 1, text: String(line.text ?? "").trim() })).filter((line) => line.text);
    if (!batch.length) continue;
    const answers = parseSubtitleTranslation(await chat(buildSubtitleTranslateMessages(batch, language)));
    for (const { i, text } of batch) {
      const next = answers.get(i);
      if (next === undefined || next === text) continue;
      // Words carry the original timing per word; they stay for karaoke but the shown text is the translation.
      out[i - 1] = { ...out[i - 1], text: next, original: text };
      translated++;
    }
  }
  return { lines: out, translated };
}
