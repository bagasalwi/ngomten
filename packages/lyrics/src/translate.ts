import type { TimedLine } from "@ngomten/shared";
import { chatJson, extractJson, type LyricsAiConfig } from "./ai";
import { needsRomanization } from "./text";
import { addLocalRomaji } from "./romaji";
import { aiReady } from "@ngomten/shared/src/ai-chat";

export interface LineExtras { romanized?: string; translation?: string }

export function buildTranslateMessages(lines: string[], song: { title?: string; artist?: string; language?: string }) {
  const user = [
    `Lagu: ${[song.title, song.artist].filter(Boolean).join(" — ") || "tidak diketahui"}`,
    'Untuk setiap baris berikan "r" = romanisasi (romaji Hepburn untuk Jepang, Revised Romanization untuk Korea; "" bila baris sudah huruf Latin) dan "t" = terjemahan Bahasa Indonesia yang wajar ("" bila baris sudah Bahasa Indonesia).',
    "Terjemahkan per baris apa adanya. Jangan menggabung, memecah, menambah, atau mengarang lirik.",
    `Baris:\n${JSON.stringify(lines.map((text, i) => ({ i, text })))}`,
    'Jawab JSON saja: [{"i":0,"r":"...","t":"..."}]',
  ].join("\n\n");
  return [
    { role: "system" as const, content: "Kamu penerjemah lirik lagu ke Bahasa Indonesia. Balas hanya JSON yang valid." },
    { role: "user" as const, content: user },
  ];
}

/** Maps the model's array back to line indexes; ignores extra, missing or malformed entries. */
export function parseTranslation(raw: string | null | undefined, count: number): (LineExtras | undefined)[] {
  const out: (LineExtras | undefined)[] = Array.from({ length: count }, () => undefined);
  if (!raw) return out;
  const value = extractJson(raw, "array");
  if (!Array.isArray(value)) return out;
  value.forEach((item, position) => {
    if (!item || typeof item !== "object") return;
    const index = Number.isInteger((item as any).i) ? (item as any).i : position;
    if (index < 0 || index >= count) return;
    const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, 300) : undefined);
    out[index] = { romanized: text((item as any).r ?? (item as any).romanized), translation: text((item as any).t ?? (item as any).translation) };
  });
  return out;
}

/**
 * Adds `romanized` (Japanese/Korean lines only) and Indonesian `translation` to lines that lack them.
 * Lines that already carry both are left alone, so results are cached across runs.
 */
export async function addRomanizationAndTranslation(
  lines: TimedLine[],
  song: { title?: string; artist?: string; language?: string },
  deps: { ai?: LyricsAiConfig | null; fetch?: (input: string, init?: RequestInit) => Promise<Response> } = {},
): Promise<TimedLine[]> {
  // Japanese romaji is made locally (no AI): it is reliable, free, and the AI may decline to
  // reproduce whole lyrics. The AI is still asked for translations and for Korean romanization.
  lines = await addLocalRomaji(lines, song.language, { attachParts: true }).catch((error) => {
    console.warn("[lyrics] Local romaji failed:", error instanceof Error ? error.message : error);
    return lines;
  });
  if (!deps.ai || !aiReady(deps.ai.apiKey, deps.ai.apiBase) || song.language === "id") return lines;
  const pending = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !line.translation || (needsRomanization(line.text) && !line.romanized));
  if (!pending.length) return lines;
  const result = lines.map(line => ({ ...line }));
  for (let start = 0; start < pending.length; start += 30) {
    const batch = pending.slice(start, start + 30);
    const raw = await chatJson(deps.ai, buildTranslateMessages(batch.map(item => item.line.text), song), { fetch: deps.fetch, maxTokens: 4096 });
    const parsed = parseTranslation(raw, batch.length);
    if (raw && parsed.every((extras) => !extras)) console.warn("[lyrics] AI reply had no line translations (it may have declined).");
    parsed.forEach((extras, i) => {
      if (!extras) return;
      const target = result[batch[i].index];
      if (extras.romanized && needsRomanization(target.text) && !target.romanized) target.romanized = extras.romanized;
      if (extras.translation && extras.translation !== target.text) target.translation = extras.translation;
    });
  }
  return result;
}
