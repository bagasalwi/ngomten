import type { StructuredCaption } from "@ngomten/shared";
import { isEmptyCaptionStyle, normalizeCaptionStyle, type CaptionStyle } from "./style";
import { CAPTION_MODES, isCaptionModeId, type CaptionModeId } from "./modes";
import type { EditorialVariantRecord } from "./editorial-rules";

/**
 * A caption generation run by the worker (caption_generations + the caption.generate job): what
 * the person asked for, its stage while it runs, and its options when ready. Shared by the web
 * app, the worker and the editor (pure).
 */

export type CaptionGenerationStatus = "queued" | "running" | "ready" | "failed" | "chosen" | "discarded";
/** "retry": queued again after no AI answer (attempt 2 or 3, at retryAt). */
export type CaptionGenerationStage = "queued" | "retry" | "facts" | "writing" | "checking";

/** What the panel shows while it waits, and how far along the bar is. */
export const CAPTION_GENERATION_STAGES: Record<CaptionGenerationStage, { label: string; progress: number }> = {
  queued: { label: "Menunggu giliran…", progress: 10 },
  retry: { label: "AI belum menjawab, mencoba lagi otomatis…", progress: 15 },
  facts: { label: "Mencari fakta…", progress: 30 },
  writing: { label: "Menulis 3 pilihan…", progress: 65 },
  checking: { label: "Memeriksa fakta…", progress: 90 },
};

/** "Utamakan konteks ini sebagai arah caption". */
export const EDITORIAL_PRIMARY_INSTRUCTION = "Editorial Context & Angle adalah referensi utama. Gunakan sekitar 80% arah kreatif caption dari context tersebut; jangan menambahkan detail yang tidak tersedia di context atau verified facts.";

export const CAPTION_CONTEXT_MAX = 8000;

/** The person's inputs, kept with the run so a failure (or a reload) gives them back. */
export interface CaptionGenerationRequest {
  context: string;
  trigger: string;
  editorialPrimary: boolean;
  style: CaptionStyle;
  /** Mode caption (Berita / Informatif / Ikuti referensi) the run was started with; absent for a style of the person's own. */
  mode?: CaptionModeId;
  /** Manual facts in the parseManualFacts shape (optional). */
  verifiedFacts?: unknown;
}

export function normalizeGenerationRequest(raw: unknown): CaptionGenerationRequest {
  let value = raw;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = null; }
  }
  const input = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, any>) : {};
  // The old form sent customNotes beside the context; it is the style's notes now.
  const style = normalizeCaptionStyle(input.style ?? { notes: input.customNotes });
  if (!style.notes && typeof input.customNotes === "string") style.notes = normalizeCaptionStyle({ notes: input.customNotes }).notes;
  // A mode sent alone (the agent API, an old row) brings its preset; a style sent with it is the person's own.
  const mode = isCaptionModeId(input.mode) ? input.mode : null;
  const preset = mode && isEmptyCaptionStyle(style) ? CAPTION_MODES[mode] : null;
  return {
    context: typeof input.context === "string" ? input.context.replace(/\r\n?/g, "\n").trim().slice(0, CAPTION_CONTEXT_MAX) : "",
    trigger: typeof input.trigger === "string" ? input.trigger.replace(/\s+/g, " ").trim().slice(0, 300) : "",
    editorialPrimary: typeof input.editorialPrimary === "boolean" ? input.editorialPrimary : preset?.editorialPrimary ?? false,
    style: preset ? normalizeCaptionStyle(preset.style) : style,
    ...(mode ? { mode } : {}),
    ...(input.verifiedFacts && typeof input.verifiedFacts === "object" ? { verifiedFacts: input.verifiedFacts } : {}),
  };
}

/** One option as stored and sent to the editor. */
export interface StoredCaptionVariant {
  angle: string;
  caption: StructuredCaption;
  /** `repaired`: what stays of an unproven sentence when the option is used (note-echo.ts). */
  warnings: { field: string; code: string; modelValue?: string; repaired?: string }[];
  provenance: Record<string, any>;
  copyrightSuggestions: string[];
  /** The editorial bans: retries and what was taken out (older runs have none). */
  editorial?: EditorialVariantRecord;
}

/** What the editor polls: light while running, the options once ready. */
export interface CaptionGenerationView {
  id: string;
  status: CaptionGenerationStatus;
  stage: CaptionGenerationStage | null;
  error: string | null;
  input: CaptionGenerationRequest;
  variants: StoredCaptionVariant[];
  /** Each option as the finished caption text (renderStructuredCaption), for clients that only show it. */
  previews?: string[];
  /** False when the AI did not answer and the options are the template fallback. */
  usedAI: boolean | null;
  chosenIndex: number | null;
  createdAt: string;
  updatedAt: string;
  /** This try (1–3; 2 and 3 are the worker's automatic retries after no AI answer). */
  attempt?: number;
  /** When the next try starts (stage "retry"). */
  retryAt?: string | null;
  /** While queued: the place among the caption runs waiting (1 = next) of `total`. */
  queue?: { position: number; total: number } | null;
  /** About how many seconds until the options are ready (from recent runs); null when unknown. */
  etaSeconds?: number | null;
  /** Written by content processing (the first caption): the best option is applied by itself. */
  auto?: boolean;
}

/** Automatic tries after no AI answer: the first and two retries, 20 s then 60 s apart. */
export const CAPTION_GENERATION_ATTEMPTS = 3;
export const CAPTION_RETRY_DELAYS_MS = [20_000, 60_000] as const;

export function isOpenGeneration(status: CaptionGenerationStatus | null | undefined): boolean {
  return status === "queued" || status === "running";
}
