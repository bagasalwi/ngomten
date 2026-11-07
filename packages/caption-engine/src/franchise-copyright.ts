import { normalizeCaptionText } from "./render";

/**
 * Copyright lines a workspace confirms per franchise (Profil caption → Hak cipta per franchise),
 * stored with the caption rules (caption_rules:<workspace>, `franchises`). A caption's © line comes
 * only from the work's verified facts, from a preset whose words match the work's title, or from a
 * web result about the work itself; otherwise it is left empty, never guessed (7 Nov 2026: a
 * Hatsune Miku song got "© Pokémon/Nintendo"). Pure: the editor imports it too.
 */

export interface FranchiseCopyright {
  id: string;
  /** Words that name the franchise in a work's title ("Pokémon", "Pokemon"); any one matches. */
  match: string[];
  /** The line written in the caption ("© Pokémon/Nintendo/Creatures/GAME FREAK"). */
  copyright: string;
}

/** Starts empty: a preset is a rights notice the workspace has checked, not something to guess. */
export const DEFAULT_FRANCHISE_COPYRIGHTS: readonly FranchiseCopyright[] = [];
export const MAX_FRANCHISES = 60;
const MAX_MATCH_WORDS = 8;

/** Lower case, accents and punctuation folded: "Pokémon: Horizons" → "pokemon horizons". */
export function foldTitle(value: string): string {
  return String(value ?? "").normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase()
    .replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

/** "© …" with one space after the sign; empty stays empty. */
export function copyrightLine(value: string): string {
  const text = normalizeCaptionText(String(value ?? "").replace(/\s+/g, " ")).replace(/^\(c\)\s*/i, "");
  if (!text) return "";
  return text.startsWith("©") ? `© ${text.slice(1).trim()}` : `© ${text}`;
}

/** Stored presets as the engine takes them: trimmed, each with words and a line, at most MAX_FRANCHISES. */
export function normalizeFranchises(stored: unknown): FranchiseCopyright[] {
  if (!Array.isArray(stored)) return [...DEFAULT_FRANCHISE_COPYRIGHTS];
  const out: FranchiseCopyright[] = [];
  for (const item of stored) {
    if (!item || typeof item !== "object") continue;
    const raw = (item as Record<string, unknown>).match;
    const words = (Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [])
      .map((word) => String(word ?? "").replace(/\s+/g, " ").trim().slice(0, 80)).filter((word) => foldTitle(word).length >= 2);
    // Each word once (case-insensitive); "Pokémon" and "Pokemon" both stay as typed.
    const match = words.filter((word, index) => words.findIndex((other) => other.toLowerCase() === word.toLowerCase()) === index).slice(0, MAX_MATCH_WORDS);
    const copyright = copyrightLine(String((item as Record<string, unknown>).copyright ?? "").slice(0, 300));
    if (!match.length || copyright.length < 3) continue;
    const id = String((item as Record<string, unknown>).id ?? "").trim().slice(0, 40) || `fr_${foldTitle(match[0]).replace(/ /g, "-").slice(0, 24)}_${out.length + 1}`;
    out.push({ id, match, copyright });
    if (out.length >= MAX_FRANCHISES) break;
  }
  return out;
}

/**
 * The preset for a work: one whose word stands as whole words in one of the work's titles (the
 * verified title, Identitas, the title the sources name). The longest word wins when several
 * match ("Pokémon Horizons" over "Pokémon"). Null when none does; free text is never searched.
 */
export function matchFranchiseCopyright(presets: readonly FranchiseCopyright[] | null | undefined, titles: Array<string | null | undefined>): FranchiseCopyright | null {
  const folded = [...new Set(titles.map((title) => foldTitle(title ?? "")).filter(Boolean))];
  if (!presets?.length || !folded.length) return null;
  let best: { preset: FranchiseCopyright; length: number } | null = null;
  for (const preset of presets) {
    for (const word of preset.match) {
      const needle = foldTitle(word);
      if (needle.length < 2) continue;
      if (folded.some((title) => ` ${title} `.includes(` ${needle} `)) && (!best || needle.length > best.length)) best = { preset, length: needle.length };
    }
  }
  return best?.preset ?? null;
}
