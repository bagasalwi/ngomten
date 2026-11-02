/**
 * Style notes ("Catatan tambahan", e.g. "Tulis dengan gaya santai tapi kritis, soroti pro-kontra")
 * are instructions, never caption text. A model sometimes copies them anyway ("Catatan kurasi: …"):
 * every sentence that starts like a note or repeats one (eight words in a row, or the whole note)
 * is taken out of the caption before anyone sees it.
 */
import type { StructuredCaption } from "@mokusocial/shared";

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

/** The text without these sentences (a sentence matches when it holds one, or one holds it). */
export function removeSentences(text: string, sentences: string[]): string {
  const targets = sentences.map(norm).filter((sentence) => sentence.length >= 12);
  if (!text || !targets.length) return text;
  return text.split("\n").map((line) => {
    const parts = line.match(/[^.!?…]+[.!?…]*\s*/g) ?? [line];
    const kept = parts.filter((part) => { const n = norm(part); return !n || !targets.some((target) => n.includes(target) || (n.length >= 12 && target.includes(n))); });
    return kept.length === parts.length ? line : kept.join("").trim() || null;
  }).filter((line): line is string => line !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * The caption without the claims nobody confirmed (unverified_claim warnings): its hook, body and
 * engagement; the headline stays (the person edits it). `changed` when anything was taken out.
 */
export function withoutClaims<T extends Pick<StructuredCaption, "hook" | "body" | "engagement">>(caption: T, sentences: string[]): { caption: T; changed: boolean } {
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
export const unverifiedClaims = (warnings: Array<{ code: string; modelValue?: string }> | null | undefined): string[] =>
  (warnings ?? []).filter((warning) => warning.code === "unverified_claim" && warning.modelValue).map((warning) => warning.modelValue!);
