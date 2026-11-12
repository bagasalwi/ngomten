import type {
  VerifiedFact,
  VerifiedFacts,
  CaptionEntityType,
} from "@mokusocial/shared";

import { CAPTION_ENTITY_TYPES } from "./work-kinds";

export type { VerifiedFact, VerifiedFacts };
export type EntityType = CaptionEntityType;

export const MIN_FACT_CONFIDENCE = 0.9;
export const WORK_ENTITY_TYPES: EntityType[] = ["anime", "film"];

export function normalizeTitle(s: string): string {
  return s.normalize("NFKC").toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim().replace(/\s+/g, " ");
}

const PLACEHOLDER_PATTERNS = [
  /^official (production|studio)$/i, /arsip mokultur/i, /^unknown( studio| date)?$/i,
  /^karya kultur$/i, /^kultur pop \/ feature$/i, /^feature \/ pop culture$/i,
  /^©\s*official production committee$/i, /^tba$/i,
];
export function isPlaceholder(v?: string | null): boolean {
  const t = (v ?? "").trim();
  return !t || PLACEHOLDER_PATTERNS.some((p) => p.test(t));
}
export function usableFact(f?: VerifiedFact): string | undefined {
  // Editorial fallback labels (defined below) must never be promoted to facts, even if one
  // was accidentally persisted to content_metadata.
  if (!f || f.confidence < MIN_FACT_CONFIDENCE || isPlaceholder(f.value) || isEditorialFallbackValue(f.value)) return undefined;
  return f.value.trim();
}

export function isGrounded(value: string, text: string): boolean {
  if (isPlaceholder(value)) return false;
  const hay = ` ${normalizeTitle(text)} `;
  const parts = value.split(/\s*[\/,|]\s*/).map(normalizeTitle).filter(Boolean);
  return parts.length > 0 && parts.every((p) => hay.includes(` ${p} `));
}

type ScalarKey = "title" | "studio" | "genreStatus" | "release" | "format";
export function mergeFacts(...layers: (VerifiedFacts | null | undefined)[]): VerifiedFacts {
  const out: VerifiedFacts = {};
  for (const l of layers) {
    if (!l) continue;
    out.entityType ??= l.entityType;
    for (const k of ["title", "studio", "genreStatus", "release", "format"] as ScalarKey[]) {
      if (!out[k] && usableFact(l[k])) out[k] = l[k];
    }
    const cr = (l.copyright ?? []).filter((c) => usableFact(c) && !isPlaceholder(c.value));
    if (!out.copyright?.length && cr.length) out.copyright = cr;
  }
  return out;
}

export interface MetadataRowLike {
  key: string; value: string; sourceName?: string | null; sourceUrl?: string | null;
  confidence?: number | null; verifiedAt?: Date | string | null; createdAt?: Date | string | null;
}
const KEY_MAP: Record<string, ScalarKey> = {
  title: "title", studio: "studio", genre_status: "genreStatus", release_date: "release",
  format: "format",
};
const ENTITY_TYPES: readonly EntityType[] = CAPTION_ENTITY_TYPES;

export function factsFromMetadataRows(rows: MetadataRowLike[]): VerifiedFacts {
  const sorted = [...rows].sort((a, b) => +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0));
  const out: VerifiedFacts = {};
  for (const r of sorted) {
    const conf = r.verifiedAt ? 1 : (r.confidence ?? 0);
    const fact: VerifiedFact = { value: r.value, source: "content_metadata", sourceUrl: r.sourceUrl ?? undefined, confidence: conf };
    if (r.key === "entity_type" && !out.entityType && conf >= MIN_FACT_CONFIDENCE
        && ENTITY_TYPES.includes(r.value as EntityType)) out.entityType = r.value as EntityType;
    const k = KEY_MAP[r.key];
    if (k && !out[k] && usableFact(fact)) out[k] = fact;
    if (r.key === "copyright" && !out.copyright && usableFact(fact)) {
      out.copyright = r.value.split(/\s\|\s|\n/).map((v) => v.trim()).filter((v) => v && !isPlaceholder(v))
        .map((v) => ({ ...fact, value: v }));
    }
  }
  return out;
}

export function scoreTitleMatch(query: string, candidate: string): number {
  const q = normalizeTitle(query), c = normalizeTitle(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1;
  const short = q.length < c.length ? q : c, long = q.length < c.length ? c : q;
  if (` ${long} `.includes(` ${short} `) && short.length / long.length >= 0.6) return 0.9;
  const qa = new Set(q.split(" ")), ca = new Set(c.split(" "));
  const inter = [...qa].filter((t) => ca.has(t)).length;
  return inter / new Set([...qa, ...ca]).size; // Jaccard
}

export const JIKAN_MIN_SCORE = 0.85;

/** Single-word titles ("Another", "Monster") are common words, so substring/Jaccard matches
 *  ("Another Day", "Monster Strike") are not evidence. Only exact title matches count. */
export function isSingleWordTitle(query: string): boolean {
  const q = normalizeTitle(query);
  return !!q && !q.includes(" ");
}

function jikanNames(item: any): string[] {
  return [item?.title, item?.title_english, item?.title_japanese,
    ...(item?.titles ?? []).map((t: any) => t?.title)].filter(Boolean) as string[];
}
function jikanStudioKey(item: any): string {
  return normalizeTitle((item?.studios ?? []).map((s: any) => s?.name).filter(Boolean).sort().join(" "));
}

export function pickJikanCandidate(query: string, items: any[], minScore = JIKAN_MIN_SCORE) {
  // A common-word title requires an exact match regardless of the caller's threshold.
  if (isSingleWordTitle(query)) minScore = Math.max(minScore, 1);
  let best: { item: any; score: number } | null = null;
  for (const item of items ?? []) {
    const score = Math.max(0, ...jikanNames(item).map((n) => scoreTitleMatch(query, n)));
    if (!best || score > best.score) best = { item, score };
  }
  if (!best || best.score < minScore) return null;
  return jikanCandidateFromItem(best.item, best.score);
}

/** Scores a whole Jikan result list. Returns [] when the best exact matches disagree on studio
 *  (e.g. two different works literally titled the same), because picking one would be a guess. */
export function pickJikanCandidates(query: string, items: any[], minScore = JIKAN_MIN_SCORE) {
  const scored = (items ?? [])
    .map((it) => pickJikanCandidate(query, [it], minScore))
    .filter((c): c is NonNullable<typeof c> => !!c)
    .sort((a, b) => b.score - a.score);
  const exact = scored.filter((c) => c.score === 1);
  const pool = exact.length ? exact : scored;
  const topScore = pool[0]?.score;
  const studios = new Set(pool.filter((c) => c.score === topScore).map((c) => c.studioKey));
  if (studios.size > 1) return [];
  return scored.slice(0, 3);
}

function jikanCandidateFromItem(it: any, score: number) {
  const best = { item: it, score };
  const conf = Math.min(0.95, best.score * 0.95);
  const fact = (value?: string): VerifiedFact | undefined =>
    value && !isPlaceholder(value) ? { value, source: "jikan", sourceUrl: it.url, confidence: conf } : undefined;
  const genres = (it.genres ?? []).map((g: any) => g.name).join(", ");
  const studios = (it.studios ?? []).map((s: any) => s.name).join(" / ");
  return {
    score: best.score,
    /** Normalized studio list, used to detect same-title works from different studios. */
    studioKey: jikanStudioKey(it),
    facts: {
      entityType: it.type === "Movie" ? "film" : "anime",
      title: fact(it.title),
      studio: fact(studios),
      genreStatus: fact(genres && it.status ? `${genres} / ${it.status}` : genres || undefined),
      release: fact(it.aired?.from ? String(it.aired.from).slice(0, 10) : it.year ? String(it.year) : undefined),
    } as VerifiedFacts,
  };
}

// ---------------------------------------------------------------------------
// Editorial fallback (explicitly NOT facts)
// ---------------------------------------------------------------------------

export type MetadataField = "title" | "studio" | "genreStatus" | "release";

/** The labels earlier captions wrote for unknown fields ("Studio: Tidak terverifikasi"). Captions
 *  no longer write them (unknown fields are left out, see buildEditorialFallback); they stay
 *  listed so a stored or model-written label is never taken for a fact. */
export const EDITORIAL_FALLBACK = {
  title: "Tidak terverifikasi",
  studio: "Tidak terverifikasi",
  genreStatus: "Anime / Pop Culture",
  genreStatusFilm: "Film / Pop Culture",
  genreStatusGeneral: "Berita Viral / Pop Culture",
  release: "Belum diumumkan",
  releaseGeneral: "Tidak berlaku",
  studioGeneral: "Tidak berlaku",
  copyright: "",
} as const;

const FALLBACK_VALUES = new Set(Object.values(EDITORIAL_FALLBACK).map((v) => v.toLowerCase()));
export function isEditorialFallbackValue(v?: string | null): boolean {
  return !!v && FALLBACK_VALUES.has(v.trim().toLowerCase());
}

export interface EditorialFallback {
  title: string; studio: string; genreStatus: string; release: string;
  /** Empty for non-work subjects (person/studio/company/event/general). */
  copyright: string[];
  /** True when title came from user input/query rather than the generic label. */
  titleFromInput: boolean;
}

/** Strips noise from an input/query title and keeps it short; returns undefined if unusable. */
export function sanitizeInputTitle(raw?: string | null): string | undefined {
  const t = (raw ?? "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/^#+\s*/, "").replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 120 || isPlaceholder(t) || isEditorialFallbackValue(t)) return undefined;
  // The import's own label ("X Post 2117…", "YouTube Video abc") is not a work's title.
  if (/^(?:X Post|YouTube Video|TikTok Video|Facebook Video)\s+\S+$/i.test(t)) return undefined;
  if (looksLikeFilename(t)) return undefined;
  return t.replaceAll("—", ",");
}

/**
 * A file's name is not a title: "snapgram.io_geet44kcq8r9", "IMG_2041", "Screenshot 2026-11-09",
 * "video.mp4", "WhatsApp Image 2026-11-09 at 10.12.33" (9 Nov 2026: one reached "Anime/Film:").
 */
export function looksLikeFilename(value: string): boolean {
  const t = value.trim();
  if (!t) return false;
  if (/\.(mp4|mov|m4v|webm|mkv|avi|png|jpe?g|webp|gif|heic|heif|bmp|svg)$/i.test(t)) return true;
  if (/^(?:IMG|VID|DSC|DSCN|MVI|PXL|MOV|DCIM|Screenshot|Screen Shot|Snapchat|WhatsApp (?:Image|Video))[ _-]?\d/i.test(t)) return true;
  // One token, a site-like or underscored prefix and a random tail of letters and digits.
  if (/^[a-z0-9.-]+_[a-z0-9]{6,}$/i.test(t) && /\d/.test(t) && /[a-z]/i.test(t)) return true;
  // One token at least 12 long that mixes letters with four or more digits (download hashes).
  if (/^\S{12,}$/.test(t) && /[a-z]/i.test(t) && (t.match(/\d/g) || []).length >= 4 && !/^[A-Z][a-z]+\d{1,4}$/.test(t)) return true;
  return false;
}

/**
 * What a caption writes for fields no source fills: the input title (the work Identitas or the
 * reference names; the engine does not pass the content's own name, which is a headline or a
 * template's name, 12 Nov 2026) when there is one, and nothing else. Unknown studio, genre, release
 * and copyright are left out of the caption (the renderer drops empty data lines) instead of
 * "Tidak terverifikasi" or "Belum diumumkan", which read as statements about the work (7 Nov 2026).
 */
export function buildEditorialFallback(_entityType?: EntityType, inputTitle?: string | null): EditorialFallback {
  const title = sanitizeInputTitle(inputTitle);
  return { title: title ?? "", titleFromInput: !!title, studio: "", genreStatus: "", release: "", copyright: [] };
}

/** Per-field provenance so downstream (UI, approvals, publishing) can tell facts from fillers. */
export type ProvenanceStatus = "verified" | "grounded_source" | "web_grounded" | "research_unverified" | "editorial_fallback";
export interface FieldProvenance {
  status: ProvenanceStatus;
  value: string;
  source?: string;
  sourceUrl?: string;
  confidence?: number;
}
export type MetadataProvenance = Record<MetadataField | "copyright", FieldProvenance>;

export function formatFactsForPrompt(f: VerifiedFacts, opts: { withEditorialBlock?: boolean; webSearch?: boolean; searchResults?: boolean; dataBlock?: boolean } = {}): string {
  const v = (x?: VerifiedFact) => usableFact(x) ?? "TBA";
  const cr = (f.copyright ?? []).map((c) => c.value);
  // Music, game, series, a person, an event, a general topic: no data block, so no studio or
  // release to look up; the subject and any copyright the facts hold are all the model gets.
  if (opts.dataBlock === false) {
    return [
      "SUBJEK (dari Identitas; bukan anime/film, jadi tanpa blok data karya):",
      `Jenis: ${f.entityType ?? "unknown"}`,
      `Nama / judul: ${v(f.title)}`,
      `Copyright: ${cr.length ? cr.join(" | ") : "TBA"}`,
      "",
      "ATURAN FAKTA:",
      "- Jangan tulis baris Anime/Film, Studio, Genre/Status, atau Release.",
      cr.length ? "- Tulis baris © persis seperti Copyright di atas." : "- Tanpa Copyright: jangan tulis baris © kecuali sumber menyebut pemegang haknya.",
      "- Hook dan body hanya boleh menyebut fakta yang ada di Source Text, Editorial Context, atau hasil pencarian.",
    ].join("\n");
  }
  if (opts.webSearch) {
    return [
      "VERIFIED FACTS (wajib dipakai apa adanya; TBA artinya belum diketahui):",
      `Entity type: ${f.entityType ?? "unknown"}`,
      `Anime/Film: ${v(f.title)}`,
      `Studio: ${v(f.studio)}`,
      `Genre/Status: ${v(f.genreStatus)}`,
      `Release: ${v(f.release)}`,
      `Copyright: ${cr.length ? cr.join(" | ") : "TBA"}`,
      "",
      "ATURAN FAKTA:",
      "- Nilai di atas yang bukan TBA wajib disalin apa adanya.",
      opts.searchResults
        ? "- Untuk field TBA, ambil dari HASIL PENCARIAN WEB di bawah: judul resmi (dan judul Jepang), studio animasi, genre/status, tanggal atau periode rilis, serta pemegang hak cipta resmi (mangaka / penerbit / production committee)."
        : "- Untuk field TBA, cari lewat Google Search: judul resmi (dan judul Jepang), studio animasi, genre/status, tanggal atau periode rilis, serta pemegang hak cipta resmi (mangaka / penerbit / production committee).",
      "- Hak cipta (©) hanya dari hasil pencarian yang memang tentang karya ini (judulnya sama); jangan menebak dari franchise lain yang mirip.",
      "- Jangan mengarang. Kalau tetap tidak ditemukan, hapus baris itu dari data karya (jangan tulis TBA, Belum diumumkan, atau Tidak terverifikasi), dan jangan tulis baris © yang tidak bisa dipastikan.",
      "- Jika entity type person/studio/company/event, subjek bukan judul anime.",
    ].join("\n");
  }
  const tbaRule = opts.withEditorialBlock
    ? "- Salin metadata di atas apa adanya. Field bernilai TBA diisi dari blok RESEARCH/EDITORIAL FALLBACK di bawah, bukan dikarang."
    : "- Salin metadata di atas apa adanya. Field bernilai TBA tidak ditulis: hapus barisnya dari data karya.";
  return [
    "VERIFIED FACTS (satu-satunya sumber metadata yang boleh dipakai):",
    `Entity type: ${f.entityType ?? "unknown"}`,
    `Anime/Film: ${v(f.title)}`,
    `Studio: ${v(f.studio)}`,
    `Genre/Status: ${v(f.genreStatus)}`,
    `Release: ${v(f.release)}`,
    `Copyright: ${cr.length ? cr.join(" | ") : "TBA"}`,
    "",
    "ATURAN FAKTA:",
    tbaRule,
    "- Jangan mengarang studio, tanggal rilis, status, atau copyright.",
    opts.withEditorialBlock
      ? "- Jika Copyright TBA, pakai baris copyright dari EDITORIAL FALLBACK persis (jika ada). Jangan membuat copyright spesifik."
      : "- Jika Copyright TBA, jangan tulis baris ©.",
    "- Jika entity type person/studio/company/event, subjek bukan judul anime; Anime/Film hanya diisi dari fakta di atas.",
    "- Hook dan body hanya boleh menyebut fakta yang ada di Source Text, Editorial Context, atau VERIFIED FACTS.",
  ].join("\n");
}

export interface FactWarning { field: string; code: string; modelValue?: string }

/** Parses manual facts submitted via the UI/API with strict whitelisting and length limits. */
export function parseManualFacts(input: unknown): VerifiedFacts {
  const out: VerifiedFacts = {};
  if (!input || typeof input !== "object") return out;
  const o = input as Record<string, unknown>;

  const str = (v: unknown, max = 200): string | undefined => {
    if (typeof v !== "string") return undefined;
    const t = v.trim();
    if (!t) return undefined;
    return t.slice(0, max);
  };

  if (typeof o.entityType === "string" && ENTITY_TYPES.includes(o.entityType as EntityType)) {
    out.entityType = o.entityType as EntityType;
  }

  const mk = (v: unknown): VerifiedFact | undefined => {
    const s = str(v);
    return s ? { value: s, source: "manual", confidence: 1 } : undefined;
  };
  const title = mk(o.title); if (title) out.title = title;
  const studio = mk(o.studio); if (studio) out.studio = studio;
  const genreStatus = mk(o.genreStatus); if (genreStatus) out.genreStatus = genreStatus;
  const release = mk(o.release); if (release) out.release = release;
  const format = mk(o.format); if (format) out.format = format;

  if (Array.isArray(o.copyright)) {
    const cr = o.copyright
      .slice(0, 5)
      .map((v) => str(v))
      .filter((v): v is string => !!v)
      .map((v): VerifiedFact => ({ value: v, source: "manual", confidence: 1 }));
    if (cr.length) out.copyright = cr;
  }

  return out;
}

/** Warnings for placeholder-looking values that slipped past generation (not blocking). */
export function validateCaptionFactsRaw(fields: Record<string, string | undefined>, copyright: string[]): FactWarning[] {
  const out: FactWarning[] = [];
  for (const [field, v] of Object.entries(fields)) {
    if (v && v !== "TBA" && isPlaceholder(v)) out.push({ field, code: "placeholder_metadata", modelValue: v });
  }
  for (const cr of copyright) if (isPlaceholder(cr)) out.push({ field: "copyright", code: "placeholder_metadata", modelValue: cr });
  return out;
}
