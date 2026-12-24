/**
 * Style notes ("Catatan tambahan", e.g. "Tulis dengan gaya santai tapi kritis, soroti pro-kontra")
 * are instructions, never caption text. A model sometimes copies them anyway ("Catatan kurasi: …"):
 * every sentence that starts like a note or repeats one (eight words in a row, or the whole note)
 * is taken out of the caption before anyone sees it.
 */
import type { StructuredCaption } from "@ngomten/shared";

const NOTE_LABEL = /^\s*(?:[-*•]\s*)?(?:catatan(?:\s+(?:kurasi|khusus|gaya|redaksi|tambahan))?|instruksi(?:\s+gaya)?|style\s+notes?)\s*:/i;

const words = (value: string) => value.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Eight-word runs of each note (or the whole note when shorter), as lookups. */
function noteRuns(notes: string[]): { whole: string[]; runs: Set<string> } {
  const whole: string[] = [];
  const runs = new Set<string>();
  for (const note of notes) {
    const w = words(note);
    if (w.length < 4) continue;
    whole.push(w.join(" "));
    for (let i = 0; i + 8 <= w.length; i++) runs.add(w.slice(i, i + 8).join(" "));
  }
  return { whole, runs };
}

/** True when a sentence is a note: labelled like one, or it repeats a note. */
export function echoesNote(sentence: string, notes: string[]): boolean {
  if (NOTE_LABEL.test(sentence)) return true;
  const { whole, runs } = noteRuns(notes);
  if (!whole.length) return false;
  const w = words(sentence);
  const joined = w.join(" ");
  if (whole.some((note) => joined.includes(note))) return true;
  for (let i = 0; i + 8 <= w.length; i++) if (runs.has(w.slice(i, i + 8).join(" "))) return true;
  return false;
}

/** The text without the sentences that echo a note (line breaks kept). */
export function stripNoteEcho(text: string, notes: string[]): string {
  if (!text) return text;
  return text.split("\n").map((line) => {
    if (NOTE_LABEL.test(line)) return null;
    const sentences = line.match(/[^.!?…]+[.!?…]*\s*/g) ?? [line];
    const kept = sentences.filter((sentence) => !echoesNote(sentence, notes));
    return kept.length === sentences.length ? line : kept.join("").trim() || null;
  }).filter((line): line is string => line !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The caption's written parts without note echoes; `changed` says whether anything was taken out. */
export function withoutNoteEcho<T extends Pick<StructuredCaption, "headline" | "hook" | "body" | "engagement">>(caption: T, notes: Array<string | undefined | null>): { caption: T; changed: boolean } {
  const list = notes.map((note) => (note || "").trim()).filter(Boolean);
  const next = { ...caption };
  let changed = false;
  for (const key of ["headline", "hook", "body", "engagement"] as const) {
    const value = caption[key];
    if (typeof value !== "string" || !value) continue;
    const cleaned = stripNoteEcho(value, list);
    if (cleaned !== value.trim()) { (next as any)[key] = cleaned; changed = true; }
  }
  return { caption: next, changed };
}

const norm = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

/** A sentence with a claim no source backs, and the same sentence without that claim ("" when nothing is left of it). */
export interface UnverifiedClaim { sentence: string; repaired: string }

/** Small words a sentence may need once a part of it is gone. */
const JOINING = new Set(["dan", "yang", "ini", "itu", "di", "ke", "dari", "pada", "dengan", "oleh", "serta", "juga", "adalah", "untuk", "karya", "sebagai"]);
/** Words that turn or soften what comes after them: "tidak tayang", "diduga mengira", "hampir 3 juta". */
const QUALIFIERS = new Set([
  "tidak", "tak", "bukan", "belum", "tanpa", "jangan", "nggak", "enggak", "gak", "ga", "batal", "gagal", "salah",
  "diduga", "kabarnya", "dikabarkan", "konon", "katanya", "rumor", "rumornya", "dirumorkan", "mungkin", "kemungkinan", "barangkali", "diperkirakan", "rencananya", "direncanakan", "seolah", "seakan", "disebut", "dianggap", "dinilai", "diklaim",
  "hampir", "nyaris", "sekitar", "kurang", "lebih", "setidaknya", "sedikitnya", "minimal", "maksimal",
]);
/** Words between a qualifier and what it is about: "belum pernah diumumkan", "salah satu yang terbaik". */
const PASSING = new Set(["pernah", "akan", "bakal", "bisa", "dapat", "boleh", "harus", "perlu", "sempat", "lagi", "masih", "sudah", "telah", "resmi", "secara", "benar", "hanya", "satu", "sebut", "saja"]);
const wordsOf = (value: string): string[] => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * What a checker left of a sentence, or "" unless it really is that sentence with less in it: its
 * own words in their old order (but for a joining word), so a repair adds no name or number, and no
 * "tidak" or "diduga" gone from something that stays, so it never says the opposite.
 */
export function repairedSentence(sentence: string, repaired: unknown): string {
  const text = typeof repaired === "string" ? repaired.replace(/\s+/g, " ").trim().replace(/^["“]|["”]$/g, "") : "";
  if (text.length < 25 || text.length >= sentence.trim().length) return "";
  const before = wordsOf(sentence), kept = new Set<number>();
  let from = 0;
  for (const word of wordsOf(text)) {
    if (JOINING.has(word)) continue;
    const place = before.indexOf(word, from);
    if (place < 0) return "";
    kept.add(place);
    from = place + 1;
  }
  const about = (place: number) => before.findIndex((word, index) => index > place && !JOINING.has(word) && !PASSING.has(word) && !QUALIFIERS.has(word));
  if (before.some((word, place) => QUALIFIERS.has(word) && !kept.has(place) && kept.has(about(place)))) return "";
  return /[.!?…]["”']?$/.test(text) ? text : `${text}.`;
}

/** The text without these sentences (a sentence matches when it holds one, or one holds it); a repaired one takes the old one's place. */
export function removeSentences(text: string, sentences: Array<string | UnverifiedClaim>): string {
  const targets = sentences.map((item) => (typeof item === "string" ? { text: norm(item), repaired: "" } : { text: norm(item.sentence), repaired: item.repaired })).filter((item) => item.text.length >= 12);
  if (!text || !targets.length) return text;
  const placed = new Set<string>();
  return text.split("\n").map((line) => {
    const parts = line.match(/[^.!?…]+[.!?…]*\s*/g) ?? [line];
    let changed = false;
    const kept = parts.map((part) => {
      const n = norm(part), target = n ? targets.find((item) => n.includes(item.text) || (n.length >= 12 && item.text.includes(n))) : undefined;
      if (!target) return part;
      changed = true;
      if (!target.repaired || placed.has(target.text)) return "";
      placed.add(target.text);
      return `${target.repaired} `;
    });
    return changed ? kept.join("").trim() || null : line;
  }).filter((line): line is string => line !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * The caption without the claims nobody confirmed (unverified_claim warnings): its hook, body and
 * engagement; the headline stays (the person edits it). A sentence that is only partly unconfirmed
 * keeps the rest of its facts. `changed` when anything was taken out.
 */
export function withoutClaims<T extends Pick<StructuredCaption, "hook" | "body" | "engagement">>(caption: T, sentences: Array<string | UnverifiedClaim>): { caption: T; changed: boolean } {
  const next = { ...caption };
  let changed = false;
  for (const key of ["hook", "body", "engagement"] as const) {
    const value = caption[key];
    if (typeof value !== "string" || !value) continue;
    const cleaned = removeSentences(value, sentences);
    if (cleaned !== value.trim()) { (next as any)[key] = cleaned; changed = true; }
  }
  return { caption: next, changed };
}

/** The sentences a claim check flagged on an option (StoredCaptionVariant.warnings). */
export const unverifiedClaimList = (warnings: Array<{ code: string; modelValue?: string; repaired?: string }> | null | undefined): UnverifiedClaim[] =>
  (warnings ?? []).filter((warning) => warning.code === "unverified_claim" && warning.modelValue).map((warning) => ({ sentence: warning.modelValue!, repaired: warning.repaired ?? "" }));
export const unverifiedClaims = (warnings: Array<{ code: string; modelValue?: string }> | null | undefined): string[] =>
  (warnings ?? []).filter((warning) => warning.code === "unverified_claim" && warning.modelValue).map((warning) => warning.modelValue!);
