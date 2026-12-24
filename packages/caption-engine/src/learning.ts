import { cleanHeadline, titleFromHeadline } from "@ngomten/shared/src/content-title";
import type { ContentTypeId } from "./content-types";
import type { WorkKindId } from "./work-kinds";
import { markedHeadline } from "./headline-marks";
import { pickExamples, type CaptionExample } from "./style-rules";

/**
 * Learning from finished work (24 Dec 2026). In 45 days 111 of 209 titles were written again by
 * hand and 155 contents had a second caption asked for, always in the same few ways: the concrete
 * news instead of "Momen … Bikin …", key words in bold, about 100 characters. The next draft takes
 * the workspace's own finished titles and captions as examples, without anybody marking them
 * ("Tandai contoh bagus" still comes first). Read from what was rendered; nothing is stored. Pure.
 */
export interface FinishedWork {
  contentId: string;
  type: ContentTypeId | null;
  kind?: WorkKindId | null;
  /** The title the AI proposed with its first caption, "" when it had none. */
  proposed: string;
  /** The title on the rendered design, with its bold parts. */
  title: string;
  /** The caption in use, "" when there is none. */
  caption: string;
  captionId?: string;
  /** Words in its opening and body, without the data lines and tags. */
  words?: number;
  /** A person picked, asked for or edited the caption: a stronger sign than one left as it came. */
  chosen: boolean;
  at: string;
}
export interface LearnedTitle { title: string; proposed: string; type: ContentTypeId | null; kind?: WorkKindId | null; at: string }
export interface LearnedStyle { titles: LearnedTitle[]; captions: CaptionExample[]; /** The usual length of a finished caption's opening and body, in words; null with too few to say. */ words?: number | null }

/** Titles shown, rewritten proposals shown, and how many finished titles make a style. */
const SHOWN = 8, REWRITES = 5, AT_LEAST = 3;
/** A shorter caption shows no voice. */
const CAPTION_MIN = 80;
const EXAMPLES = 3;

const words = (title: string) => new Set(cleanHeadline(title).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
/** The words were changed, not only made bold or a name corrected. */
function rewritten({ proposed, title }: Pick<LearnedTitle, "proposed" | "title">): boolean {
  const before = words(proposed), after = words(title);
  if (!before.size) return false;
  const kept = [...before].filter((word) => after.has(word)).length;
  return kept / Math.max(before.size, after.size) < 0.8;
}
const touched = (item: Pick<LearnedTitle, "proposed" | "title">) => item.title.trim() !== item.proposed.trim();

/** The examples in a workspace's finished work, the strongest first and the newest first among equals. */
export function learnFrom(works: FinishedWork[]): LearnedStyle {
  const newest = [...works].sort((a, b) => b.at.localeCompare(a.at));
  const first = <T>(items: T[], strong: (item: T) => boolean) => [...items.filter(strong), ...items.filter((item) => !strong(item))];
  const titles = newest.filter((item) => titleFromHeadline(item.title) && words(item.title).size >= 3)
    .map(({ title, proposed, type, kind, at }) => ({ title: markedHeadline(title) || cleanHeadline(title), proposed: cleanHeadline(proposed), type, ...(kind ? { kind } : {}), at }));
  const captions = first(newest.filter((item) => item.caption.trim().length >= CAPTION_MIN), (item) => item.chosen);
  const lengths = newest.filter((item) => item.chosen && (item.words ?? 0) >= 20).map((item) => item.words!).sort((a, b) => a - b);
  return {
    words: lengths.length < 10 ? null : Math.round(lengths[Math.floor(lengths.length / 2)] / 10) * 10,
    titles: first(titles, touched),
    captions: captions.map((item) => ({
      id: `work_${item.contentId}`, type: item.type, ...(item.kind ? { kind: item.kind } : {}), headline: cleanHeadline(item.title),
      caption: item.caption.trim(), addedAt: item.at, ...(item.captionId ? { captionId: item.captionId } : {}),
    })),
  };
}

/** Same Tipe konten and Jenis karya first, then the kind, then the type, then the rest; the given order within each. */
function nearest(titles: LearnedTitle[], type: ContentTypeId | null | undefined, kind: WorkKindId | null | undefined): LearnedTitle[] {
  const rank = (item: LearnedTitle) => (type && item.type === type ? 0 : 2) + (kind && item.kind === kind ? 0 : 1);
  return titles.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map(({ item }) => item);
}

/** The prompt block: how this desk writes a title. "" before there are three finished ones. */
export function formatLearnedTitlesForPrompt(learned: LearnedStyle | null | undefined, type: ContentTypeId | null | undefined, kind: WorkKindId | null | undefined, allowed: (title: string) => boolean = () => true): string {
  const titles = nearest((learned?.titles ?? []).filter((item) => allowed(cleanHeadline(item.title))), type, kind);
  if (titles.length < AT_LEAST) return "";
  const shown = titles.slice(0, SHOWN), changed = titles.filter(rewritten).slice(0, REWRITES);
  const lengths = titles.map((item) => cleanHeadline(item.title).length).sort((a, b) => a - b);
  const length = Math.max(40, Math.round(lengths[Math.floor(lengths.length / 2)] / 10) * 10);
  const bold = titles.filter((item) => item.title.includes("**")).length * 2 >= titles.length;
  return [
    "Judul yang akhirnya dipakai redaksi ini (contoh gaya; JANGAN menyalin isi, nama, fakta, atau kalimatnya):",
    ...shown.map((item) => `- ${item.title}`),
    ...(changed.length ? ["Usulan judul yang ditulis ulang redaksi (kiri tidak dipakai => kanan yang dipakai):", ...changed.map((item) => `- "${item.proposed}" => "${item.title}"`)] : []),
    `Tulis baris judul (##) seperti yang dipakai: sebut karya atau orangnya dan apa yang terjadi, dengan panjang sekitar ${length} karakter, memakai kata-katamu sendiri.${bold ? " Tebalkan bagian intinya dengan **…**: satu atau dua bagian, kira-kira separuh judul, jangan seluruhnya." : ""} Bila pola judul pada Tipe konten berbeda dari contoh ini, ikuti contoh ini.`,
  ].join("\n");
}

/** Up to three caption examples: the ones marked good, then finished captions nearest to this content. */
export function learnedExamples(approved: CaptionExample[], learned: LearnedStyle | null | undefined, type: ContentTypeId | null | undefined, kind?: WorkKindId | null): CaptionExample[] {
  const marked = pickExamples(approved, type, EXAMPLES, kind);
  const rest = (learned?.captions ?? []).filter((item) => !marked.some((own) => own.captionId && own.captionId === item.captionId));
  const rank = (item: CaptionExample) => (type && item.type === type ? 0 : 2) + (kind && item.kind === kind ? 0 : 1);
  const near = rest.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map(({ item }) => item);
  return [...marked, ...near.slice(0, EXAMPLES - marked.length)];
}

/** How many of ten finished captions open with a question; null while there are too few to say. */
export function questionOpeners(learned: LearnedStyle | null | undefined): number | null {
  const openings = (learned?.captions ?? []).map((item) => /^[^.!?…]*[.!?…]/.exec(item.caption.trim())?.[0] ?? "");
  return openings.length < 10 ? null : Math.round((openings.filter((opening) => opening.endsWith("?")).length / openings.length) * 10);
}

/** The prompt line that keeps a caption as long as the desk's; "" when that is not known. */
export function captionLengthInstruction(learned: LearnedStyle | null | undefined): string {
  return learned?.words ? `Panjang pembuka dan isi bersama-sama sekitar ${learned.words} kata, seperti caption redaksi ini sebelumnya: pilih fakta yang paling penting, jangan memuat semuanya.` : "";
}
