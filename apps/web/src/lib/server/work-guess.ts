/**
 * "Cari karyanya" under an empty Sumber fakta: which work the content is about, as a suggestion
 * for Identitas karya. One short AI call names the work from the content's own material (the post
 * and its account, the reference, the caption's headline and hashtags); MyAnimeList then confirms
 * an anime or film and shows its studio and date (without it the suggestion says it is unconfirmed). Nothing is saved here: the person presses
 * "Pakai", and only the next caption looks the work up. A guess never becomes a fact by itself.
 */
import { extractJson } from "@mokusocial/lyrics";
import { isWorkIdentityType, type WorkIdentityType } from "@mokusocial/shared/src/work-identity";
import type { ChatFn } from "./reels-ai";

export interface WorkGuessMaterial {
  title?: string | null;
  context?: string | null;
  sourceText?: string | null;
  /** The imported post's account ("EvangelionShots"): often the plainest hint. */
  account?: string | null;
  caption?: { headline?: string; hashtags?: string[] } | null;
}

export interface WorkGuess {
  title: string;
  entityType: WorkIdentityType;
  /** What MyAnimeList (or the internal knowledge base) says about that title, when it knows it. */
  confirmed: { title: string; studio: string; release: string; url: string; source: string } | null;
}

export type WorkGuessResult = { guess: WorkGuess | null; message?: string };

/** Looks a title up (MyAnimeList); null when it is not there or cannot be reached. */
export type WorkLookup = (title: string) => Promise<WorkGuess["confirmed"]>;

const clip = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function workGuessMaterialText(material: WorkGuessMaterial): string {
  const caption = material.caption;
  return [
    material.title ? `Judul konten: ${clip(material.title, 300)}` : "",
    material.account ? `Akun sumber: @${clip(material.account, 80)}` : "",
    material.sourceText ? `Teks sumber:\n${clip(material.sourceText, 2000)}` : "",
    material.context ? `Referensi:\n${clip(material.context, 1500)}` : "",
    caption?.headline ? `Judul caption: ${clip(caption.headline, 300)}` : "",
    caption?.hashtags?.length ? `Hashtag caption: ${caption.hashtags.map((tag) => clip(tag, 60)).filter(Boolean).slice(0, 12).join(" ")}` : "",
  ].filter(Boolean).join("\n\n");
}

export function buildWorkGuessMessages(material: string) {
  return [
    { role: "system" as const, content: "Kamu pustakawan budaya pop (anime, film, serial, game, musik). Tugasmu mengenali karya yang dibahas sebuah konten. Kamu tidak pernah menebak tanpa petunjuk: bila bahan tidak menunjuk satu karya, jawab null. Balas JSON saja." },
    {
      role: "user" as const,
      content: [
        "Karya apa yang dibahas konten di bawah? Sebut judul resminya selengkap mungkin (judul internasional/Inggris bila ada), tepat untuk entri yang dimaksud: film, season, atau seri yang itu, bukan nama franchise-nya saja.",
        "Jenis: anime (serial TV/OVA anime), film (termasuk film anime), series (serial live action), music, game, person, event, general.",
        "Bila bahan tidak cukup untuk yakin pada satu karya, jawab {\"judul\":null}.",
        `BAHAN:\n${material}`,
        'Jawab JSON saja: {"judul":"...","jenis":"anime|film|series|music|game|person|event|general"}',
      ].join("\n\n"),
    },
  ];
}

/** The title and kind from the reply; null when the model named nothing usable. */
export function parseWorkGuess(raw: string | null | undefined): Pick<WorkGuess, "title" | "entityType"> | null {
  if (!raw) return null;
  const value = extractJson(raw, "object") as { judul?: unknown; jenis?: unknown } | undefined;
  const title = typeof value?.judul === "string" ? clip(value.judul, 160).replace(/^["“'‘]+|["”'’]+$/g, "") : "";
  if (title.length < 2 || /^(null|tidak (tahu|diketahui|ada)|unknown|n\/a|-)$/i.test(title)) return null;
  const kind = String(value?.jenis ?? "").trim().toLowerCase();
  return { title, entityType: isWorkIdentityType(kind) ? kind : "anime" };
}

export async function guessWork(material: WorkGuessMaterial, chat: ChatFn | null, lookup: WorkLookup): Promise<WorkGuessResult> {
  const text = workGuessMaterialText(material);
  if (!text) return { guess: null, message: "Belum ada bahan untuk mengenali karyanya (teks sumber, referensi, atau caption)." };
  if (!chat) return { guess: null, message: "AI belum diatur. Isi Identitas karya sendiri di Opsi lain." };
  const named = parseWorkGuess(await chat(buildWorkGuessMessages(text)));
  if (!named) return { guess: null, message: "AI tidak mengenali satu karya dari bahan ini. Isi Identitas karya sendiri di Opsi lain." };
  // Only anime and film are on MyAnimeList; the other kinds stay a plain suggestion.
  const confirmed = named.entityType === "anime" || named.entityType === "film" ? await lookup(named.title).catch(() => null) : null;
  return { guess: { ...named, confirmed } };
}
