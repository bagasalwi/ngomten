/**
 * "Saran AI" for Judul: three alternative headlines from the content's own material (the post or
 * source text, the clip's speech when transcribed, context, the caption, the Bedah brief), in forms
 * the editor actually writes (Bagas, 4 Nov 2026): one "dua ketukan" headline that reads the moment
 * — a setup clause, "..", then the payoff in **bold** ("Selama Ini Vision Denial Tentang Kehilangan
 * Keluarganya.. **Karena Ia Tau Luka Itu Tidak Akan Sembuh..**") — plus one in the content type's
 * own form (Berita: factual; Reupload: who and what happens, or "Masih Ingat …?"; Fan / AI: "Seorang
 * fan membuat …") and one short. Headlines the workspace approved ("Tandai contoh bagus") or finished
 * a design with show the voice. The same chat function as the other editor helpers, so tests need no network. Nothing is
 * saved: the editor shows them and the person picks one.
 */
import { extractJson } from "@ngomten/lyrics";
import type { ChatFn } from "./reels-ai";
import { editorRole } from "@ngomten/shared";

export interface TitleMaterial {
  /** The workspace's topic (Brand → Topik konten): who the AI writes as. */
  topic?: string | null;
  title?: string | null;
  sourceText?: string | null;
  context?: string | null;
  caption?: { headline?: string; hook?: string; body?: string } | null;
  brief?: { headline?: string; summary?: string; points?: string[] } | null;
  /** What is said in the clip (the speech transcript), when there is one. */
  transcript?: string | null;
  /** The content's type: its label and headline pattern (caption-engine/content-types.ts). */
  type?: { id: string; label: string; headline: string } | null;
  /** The content's origin, when it must be named (fan made, AI). */
  origin?: string | null;
  /** Headlines the workspace approved, as the voice to follow. */
  examples?: string[];
  /** The title in the field now: the ideas should differ from it. */
  current?: string | null;
}

export interface TitleRules {
  /** Characters the field takes. */
  maxLength: number;
  /** Whether the field marks text with **…** (Tebalkan). */
  emphasis: boolean;
}

const clip = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The material block, or "" when there is nothing to write a title from. */
export function titleMaterialText(material: TitleMaterial): string {
  const brief = material.brief;
  return [
    material.title ? `Judul konten: ${clip(material.title, 300)}` : "",
    material.sourceText ? `Teks sumber:\n${clip(material.sourceText, 3500)}` : "",
    material.transcript ? `Ucapan di dalam klip (transkrip):\n${clip(material.transcript, 2500)}` : "",
    material.context ? `Konteks editorial:\n${clip(material.context, 1500)}` : "",
    brief && (brief.summary || brief.points?.length) ? `Bahan dari artikel:\n${[brief.headline, brief.summary, ...(brief.points || []).map((point) => `- ${point}`)].map((line) => clip(line, 600)).filter(Boolean).join("\n")}` : "",
    material.caption && (material.caption.headline || material.caption.body) ? `Caption:\n${[material.caption.headline, material.caption.hook, material.caption.body].map((line) => clip(line, 1500)).filter(Boolean).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

/** The editor's own form, shown to the model as the first angle. */
export const DUA_KETUKAN_EXAMPLE = "Selama Ini Vision Denial Tentang Kehilangan Keluarganya.. **Karena Ia Tau Luka Itu Tidak Akan Sembuh..**";

const ORIGIN_LINE: Record<string, string> = {
  ai_generated: "Konten ini DIBUAT DENGAN AI oleh fan: setiap judul harus menyebutnya (\"video AI\"), tanpa menyiratkan resmi atau canon.",
  fan_made: "Konten ini BUATAN FAN: setiap judul harus menyebutnya (\"Seorang fan membuat …\", \"Fans membuat …\"), tanpa menyiratkan resmi.",
};

export function buildTitleIdeasMessages(material: string, rules: TitleRules, current = "", extra: Pick<TitleMaterial, "type" | "origin" | "examples" | "topic"> = {}) {
  const typeLine = extra.type
    ? `Tipe konten: ${extra.type.label}. Pola judulnya: ${clip(extra.type.headline, 600)}`
    : "Tipe konten belum dipilih: perlakukan sebagai momen dari sebuah klip.";
  const angleTwo = extra.type?.id === "news" ? "lugas seperti judul berita: karya, apa yang terjadi, kapan"
    : extra.type?.id === "fan" ? "menyebut pembuatnya di depan (\"Seorang fan membuat …\")"
    : "konkret: siapa atau karya apa dan apa yang terjadi di adegannya (boleh \"Masih Ingat …?\", jangan pola \"Momen … Bikin …\"), tanpa kata \"kembali\" atau kesan ada rilis baru";
  const examples = (extra.examples || []).map((item) => clip(item, 200)).filter(Boolean).slice(0, 5);
  return [
    { role: "system" as const, content: `Kamu ${editorRole(extra.topic)}. ` + "Judulmu membaca adegan dan perasaan di dalamnya, bukan hanya mengulang kabarnya; jelas, tidak menipu, dan tidak pernah mengarang fakta. Balas hanya JSON yang valid." },
    {
      role: "user" as const,
      content: [
        "Tulis 3 alternatif judul untuk post media sosial ini, dalam Bahasa Indonesia, HANYA dari BAHAN di bawah. Pakai kapital di awal tiap kata (Title Case), seperti contoh.",
        typeLine,
        [
          "Bentuk tiap judul:",
          `(1) DUA KETUKAN: satu kalimat yang membaca momen dan perasaannya, dua bagian; bagian pertama situasinya, lalu "..", lalu bagian kedua = kejutan atau alasannya${rules.emphasis ? " ditebalkan dengan **…** (seluruh bagian kedua, bukan satu kata), ditutup \"..\"" : ", ditutup \"..\""}. Contoh bentuknya: ${rules.emphasis ? DUA_KETUKAN_EXAMPLE : DUA_KETUKAN_EXAMPLE.replace(/\*\*/g, "")}`,
          `(2) ${angleTwo}.`,
          "(3) pendek dan nendang, maksimal 7 kata.",
        ].join("\n"),
        `Aturan: maksimal ${rules.maxLength} karakter per judul. Nama karya, tokoh, studio, dan angka harus sama persis dengan bahan. Jangan menambah klaim yang tidak ada di bahan; perasaan boleh dibaca dari adegan dan ucapannya. Tanpa tanda pagar, tanpa emoji.`,
        rules.emphasis ? "Tebalkan dengan **…** tepat SATU bagian di tiap judul (sebuah frasa, boleh beberapa kata)." : "Jangan memakai tanda bintang atau format apa pun.",
        extra.origin && ORIGIN_LINE[extra.origin] ? ORIGIN_LINE[extra.origin] : "",
        examples.length ? `Judul yang disetujui redaksi sebelumnya (tiru nada dan bentuknya, bukan isinya):\n${examples.map((item) => `- ${item}`).join("\n")}` : "",
        current ? `Judul sekarang (jangan diulang): ${clip(current, 300)}` : "",
        `BAHAN:\n${material}`,
        'Jawab JSON saja: {"titles":["...","...","..."]}',
      ].filter(Boolean).join("\n\n"),
    },
  ];
}

/** Up to three titles from the reply: trimmed, one **frasa** at most (none when the field has no emphasis), not the current title. */
export function parseTitleIdeas(raw: string | null | undefined, rules: TitleRules, current = ""): string[] {
  if (!raw) return [];
  const value = extractJson(raw, "object") as { titles?: unknown } | undefined;
  const list = Array.isArray(value?.titles) ? value!.titles : (extractJson(raw, "array") as unknown[] | undefined) ?? [];
  const seen = new Set([normal(current)]);
  const titles: string[] = [];
  for (const item of list) {
    let title = clip(typeof item === "string" ? item : (item as any)?.title, 400).replace(/^["“'‘]+|["”'’]+$/g, "").replace(/^#+\s*/, "");
    // One **frasa** at most (the first; none when the field has no emphasis); stray stars go.
    const key = rules.emphasis ? title.match(/\*\*([^*]+?)\*\*/)?.[1]?.trim() : undefined;
    title = title.replace(/\*/g, "").replace(/\s+/g, " ").trim();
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
  const titles = parseTitleIdeas(await chat(buildTitleIdeasMessages(text, rules, material.current || "", material)), rules, material.current || "");
  return titles.length ? { titles } : { titles: [], message: "AI belum memberi judul yang pas. Coba lagi." };
}
