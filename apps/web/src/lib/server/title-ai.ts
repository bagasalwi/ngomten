/**
 * "Saran AI" for Judul: three alternative headlines from the content's own material (source text,
 * context, the caption, the Bedah brief), each from another angle (straight news, curiosity, short
 * and punchy). The same chat function as the other editor helpers (reels-ai.ts), so tests need no
 * network. Nothing is saved: the editor shows them and the person picks one.
 */
import { extractJson } from "@mokusocial/lyrics";
import type { ChatFn } from "./reels-ai";

export interface TitleMaterial {
  title?: string | null;
  sourceText?: string | null;
  context?: string | null;
  caption?: { headline?: string; hook?: string; body?: string } | null;
  brief?: { headline?: string; summary?: string; points?: string[] } | null;
  /** The title in the field now: the ideas should differ from it. */
  current?: string | null;
}

export interface TitleRules {
  /** Characters the field takes. */
  maxLength: number;
  /** Whether the field marks one key word with **…** (Tebalkan). */
  emphasis: boolean;
}

const clip = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The material block, or "" when there is nothing to write a title from. */
export function titleMaterialText(material: TitleMaterial): string {
  const brief = material.brief;
  return [
    material.title ? `Judul konten: ${clip(material.title, 300)}` : "",
    material.sourceText ? `Teks sumber:\n${clip(material.sourceText, 3500)}` : "",
    material.context ? `Konteks editorial:\n${clip(material.context, 1500)}` : "",
    brief && (brief.summary || brief.points?.length) ? `Bahan dari artikel:\n${[brief.headline, brief.summary, ...(brief.points || []).map((point) => `- ${point}`)].map((line) => clip(line, 600)).filter(Boolean).join("\n")}` : "",
    material.caption && (material.caption.headline || material.caption.body) ? `Caption:\n${[material.caption.headline, material.caption.hook, material.caption.body].map((line) => clip(line, 1500)).filter(Boolean).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

export function buildTitleIdeasMessages(material: string, rules: TitleRules, current = "") {
  return [
    { role: "system" as const, content: "Kamu editor media budaya pop Indonesia (film, anime, game, musik, internet). Judulmu jelas, menarik, tidak menipu, dan tidak pernah mengarang fakta. Balas hanya JSON yang valid." },
    {
      role: "user" as const,
      content: [
        "Tulis 3 alternatif judul untuk post media sosial ini, dalam Bahasa Indonesia, HANYA dari BAHAN di bawah.",
        "Sudut tiap judul berbeda: (1) lugas seperti judul berita, (2) memancing rasa penasaran tanpa clickbait palsu, (3) pendek dan nendang.",
        `Aturan: maksimal ${rules.maxLength} karakter dan 10 kata per judul. Nama judul karya, tokoh, studio, dan angka harus sama persis dengan bahan. Jangan menambah klaim yang tidak ada di bahan. Tanpa tanda pagar, tanpa emoji.`,
        rules.emphasis ? "Di setiap judul, apit tepat SATU kata kunci dengan dua bintang, contoh: Season 2 **Frieren** Resmi Diumumkan." : "Jangan memakai tanda bintang atau format apa pun.",
        current ? `Judul sekarang (jangan diulang): ${clip(current, 300)}` : "",
        `BAHAN:\n${material}`,
        'Jawab JSON saja: {"titles":["...","...","..."]}',
      ].filter(Boolean).join("\n\n"),
    },
  ];
}

/** Up to three titles from the reply: trimmed, one **kata** at most (none when the field has no emphasis), not the current title. */
export function parseTitleIdeas(raw: string | null | undefined, rules: TitleRules, current = ""): string[] {
  if (!raw) return [];
  const value = extractJson(raw, "object") as { titles?: unknown } | undefined;
  const list = Array.isArray(value?.titles) ? value!.titles : (extractJson(raw, "array") as unknown[] | undefined) ?? [];
  const seen = new Set([normal(current)]);
  const titles: string[] = [];
  for (const item of list) {
    let title = clip(typeof item === "string" ? item : (item as any)?.title, 400).replace(/^["“'‘]+|["”'’]+$/g, "").replace(/^#+\s*/, "");
    // One **kata** at most (none when the field has no emphasis); stray stars go.
    const key = rules.emphasis ? title.match(/\*\*([^*]+?)\*\*/)?.[1] : undefined;
    title = title.replace(/\*/g, "").trim();
    if (key && title.includes(key)) title = title.replace(key, `**${key}**`);
    if (!title || title.replace(/\*\*/g, "").length > rules.maxLength || seen.has(normal(title))) continue;
    seen.add(normal(title));
    titles.push(title);
    if (titles.length === 3) break;
  }
  return titles;
}

const normal = (text: string) => text.replace(/\*\*/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export type TitleIdeasResult = { titles: string[]; message?: string };
export async function suggestTitles(material: TitleMaterial, rules: TitleRules, chat: ChatFn | null): Promise<TitleIdeasResult> {
  const text = titleMaterialText(material);
  if (!text) return { titles: [], message: "Belum ada bahan untuk judul (teks sumber, konteks, atau caption)." };
  if (!chat) return { titles: [], message: "AI belum diatur. Tulis judulnya sendiri." };
  const titles = parseTitleIdeas(await chat(buildTitleIdeasMessages(text, rules, material.current || "")), rules, material.current || "");
  return titles.length ? { titles } : { titles: [], message: "AI belum memberi judul yang pas. Coba lagi." };
}
