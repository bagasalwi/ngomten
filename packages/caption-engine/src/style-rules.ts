import type { StructuredCaption } from "@mokusocial/shared";
import { isWorkKindId, type WorkKindId } from "./work-kinds";
import type { ContentTypeId } from "./content-types";
import { normalizeEditorialSwitches, type EditorialSwitches } from "./editorial-rules";
import { normalizeFranchises, type FranchiseCopyright } from "./franchise-copyright";

/**
 * Caption style the AI is held to (Bagas's spec of 2 Nov 2026, P1-2): phrases it must not write
 * (clichés, an English disclaimer, filler), emoji only when the style asks for them, and up to
 * three approved captions of the same type as examples of the voice ("Tandai contoh bagus" in the
 * editor). Workspaces edit the list on Profil caption. After generation the English disclaimer is
 * taken out and any banned phrase left is a warning on the option ("Frasa klise").
 * The same setting holds the editorial bans per Tipe konten (editorial-rules.ts: no @akun, no
 * "unggahan", no replies, no post date) and the copyright presets per franchise (franchise-copyright.ts).
 */

export const DEFAULT_BANNED_PHRASES: readonly string[] = [
  "This content is for informational and entertainment purposes only",
  "lucu sekaligus jadi pengingat",
  "manis dan nostalgik",
  "tak bisa dipungkiri",
  "siapa sangka",
  "bikin kita sadar",
  "pengingat bahwa",
  "tidak hanya sekadar",
  "lebih dari sekadar",
  "jangan lupa tonton",
  "stay tuned",
  "nantikan kelanjutannya",
];

export interface CaptionExample {
  id: string;
  type: ContentTypeId | null;
  /** Jenis karya the caption was written as (music, game, …), when known: music captions learn from music examples. */
  kind?: WorkKindId | null;
  headline: string;
  /** The rendered caption as approved (trimmed for the prompt). */
  caption: string;
  addedAt: string;
  /** The captions row it was taken from ("Tandai contoh bagus" twice replaces, not adds). */
  captionId?: string;
}

export interface CaptionStyleRules {
  banned: string[];
  examples: CaptionExample[];
  /** Editorial bans per Tipe konten (all on unless switched off). */
  editorial: EditorialSwitches;
  /** Copyright lines per franchise, matched on the work's title. */
  franchises: FranchiseCopyright[];
}

export const MAX_CAPTION_EXAMPLES = 20;
const EXAMPLE_CHARS = 700;

/** Stored rules (app_settings) as the engine takes them: the defaults when nothing is stored. */
export function normalizeStyleRules(stored: unknown): CaptionStyleRules {
  const value = stored && typeof stored === "object" ? stored as Record<string, any> : {};
  const banned = Array.isArray(value.banned)
    ? [...new Set(value.banned.map((item: unknown) => String(item ?? "").trim().slice(0, 120)).filter(Boolean))].slice(0, 60)
    : [...DEFAULT_BANNED_PHRASES];
  const examples: CaptionExample[] = (Array.isArray(value.examples) ? value.examples : [])
    .filter((item: any) => item && typeof item === "object" && typeof item.caption === "string" && item.caption.trim())
    .map((item: any) => ({
      id: String(item.id || `ex_${Math.random().toString(36).slice(2, 8)}`),
      type: ["news", "reupload", "fan"].includes(item.type) ? item.type : null,
      ...(isWorkKindId(item.kind) ? { kind: item.kind } : {}),
      headline: String(item.headline ?? "").trim().slice(0, 200),
      caption: String(item.caption).trim().slice(0, 2200),
      addedAt: typeof item.addedAt === "string" ? item.addedAt : new Date(0).toISOString(),
      ...(typeof item.captionId === "string" && item.captionId ? { captionId: item.captionId } : {}),
    }))
    .slice(-MAX_CAPTION_EXAMPLES);
  return { banned, examples, editorial: normalizeEditorialSwitches(value.editorial), franchises: normalizeFranchises(value.franchises) };
}

/**
 * Up to `count` examples, newest first within each rank: the content's type and kind, then its
 * kind, then its type, then the rest (a music news learns from music captions before anime ones).
 */
export function pickExamples(examples: CaptionExample[], type: ContentTypeId | null | undefined, count = 3, kind?: WorkKindId | null): CaptionExample[] {
  const newest = [...examples].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  const rank = (example: CaptionExample) => (type && example.type === type && kind && example.kind === kind ? 0 : kind && example.kind === kind ? 1 : type && example.type === type ? 2 : 3);
  return newest.map((example, index) => ({ example, index, rank: rank(example) })).sort((a, b) => a.rank - b.rank || a.index - b.index).map((item) => item.example).slice(0, count);
}

/** The prompt block: what not to write, and the approved examples to take the voice from. */
export function formatStyleRulesForPrompt(rules: CaptionStyleRules | null | undefined, type: ContentTypeId | null | undefined, options: { emojiAllowed?: boolean; kind?: WorkKindId | null } = {}): string {
  if (!rules) return "";
  const lines: string[] = [];
  if (rules.banned.length) lines.push(`Jangan menulis frasa ini atau variannya: ${rules.banned.map((phrase) => `"${phrase}"`).join(", ")}.`);
  lines.push(options.emojiAllowed ? "Emoji secukupnya, maksimal satu per bagian." : "Tanpa emoji.");
  lines.push("Tanpa penafian atau kalimat berbahasa Inggris di luar nama karya. Tanpa kata sifat pengisi (\"epik\", \"keren banget\") yang tidak menambah informasi.");
  const examples = pickExamples(rules.examples, type, 3, options.kind);
  if (examples.length) {
    lines.push("Contoh caption yang disetujui redaksi (tiru nada, susunan dan panjangnya; JANGAN menyalin isinya):");
    examples.forEach((example, index) => lines.push(`--- Contoh ${index + 1}${example.type || example.kind ? ` (${[example.type, example.kind].filter(Boolean).join(", ")})` : ""} ---\n${example.caption.slice(0, EXAMPLE_CHARS)}`));
  }
  return ["Aturan gaya redaksi:", ...lines].join("\n");
}

const ENGLISH_DISCLAIMER = /\b(?:this (?:content|post|video) is for (?:informational|entertainment)|for (?:informational|educational) (?:and entertainment )?purposes only|no copyright infringement intended|all rights (?:belong to|reserved))/i;

/** The caption's parts without an English disclaimer sentence (the profile's own closing line is kept). */
export function stripEnglishDisclaimer<T extends Pick<StructuredCaption, "hook" | "body" | "engagement">>(caption: T): { caption: T; changed: boolean } {
  const next = { ...caption };
  let changed = false;
  for (const key of ["hook", "body", "engagement"] as const) {
    const value = caption[key];
    if (typeof value !== "string" || !value) continue;
    const cleaned = value.split("\n").map((line) => {
      const sentences = line.match(/[^.!?…]+[.!?…]*\s*/g) ?? [line];
      const kept = sentences.filter((sentence) => !ENGLISH_DISCLAIMER.test(sentence));
      return kept.length === sentences.length ? line : kept.join("").trim() || null;
    }).filter((line): line is string => line !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (cleaned !== value.trim()) { (next as any)[key] = cleaned; changed = true; }
  }
  return { caption: next, changed };
}

/** The banned phrases a caption still contains (case-insensitive), for a "Frasa klise" warning. */
export function bannedPhrasesIn(caption: Pick<StructuredCaption, "headline" | "hook" | "body" | "engagement">, banned: string[]): string[] {
  const text = [caption.headline, caption.hook, caption.body, caption.engagement].filter(Boolean).join("\n").toLowerCase();
  return banned.filter((phrase) => phrase && text.includes(phrase.toLowerCase()));
}

/** Warnings (code "style_cliche") for the banned phrases an option still contains. */
export function styleWarnings(caption: Pick<StructuredCaption, "headline" | "hook" | "body" | "engagement">, rules: CaptionStyleRules | null | undefined): Array<{ field: string; code: string; modelValue?: string }> {
  return bannedPhrasesIn(caption, rules?.banned ?? []).map((phrase) => ({ field: "body", code: "style_cliche", modelValue: phrase }));
}
