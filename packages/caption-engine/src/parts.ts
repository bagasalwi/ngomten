import type { StructuredCaption } from "@ngomten/shared";
// By path: the shared index also holds server-only modules, and this file runs in the browser.
import { isImageCreditLine } from "@ngomten/shared/src/image-credit";
import { designHeadline, markedHeadline } from "./headline-marks";
import { normalizeCaptionText, renderStructuredCaption } from "./render";
import { cleanEditorialViolations, findEditorialViolations, formatEditorialRetryNote, type EditorialCheck } from "./editorial-rules";
import { editorRole } from "@ngomten/shared/src/editor-role";

/**
 * Editing a structured caption part by part: the parts and their labels, a clean merge that
 * re-renders the copy-paste text, reading free text back into parts, and "Tulis ulang bagian
 * ini" (one short AI call with the rest of the caption as context). Pure, so the editor imports
 * it as well (`@ngomten/caption-engine/src/parts`); the AI call is passed in as `chat`.
 */

export type CaptionPartKey = "headline" | "hook" | "body" | "metadata" | "engagement" | "copyright" | "disclaimer" | "hashtags";
export type RewritablePart = "headline" | "hook" | "body" | "engagement";

export interface CaptionPartInfo {
  key: CaptionPartKey;
  label: string;
  hint: string;
  rewritable: boolean;
}

/** In caption order. Data karya, hak cipta, penafian and hashtag are facts or rules: edited by hand only. */
export const CAPTION_PARTS: readonly CaptionPartInfo[] = [
  { key: "headline", label: "Judul", hint: "Jadi judul konten dan desain; tidak ikut di teks unggahan.", rewritable: true },
  { key: "hook", label: "Pembuka", hint: "Paragraf pertama, yang terbaca di feed.", rewritable: true },
  { key: "body", label: "Isi", hint: "Penjelasan singkat, boleh 1–2 paragraf.", rewritable: true },
  { key: "metadata", label: "Data karya", hint: "Judul resmi, studio, genre, dan rilis; hanya untuk anime dan film. Terisi dari fakta terverifikasi bila ada.", rewritable: false },
  { key: "engagement", label: "Ajakan", hint: "Pertanyaan untuk pembaca.", rewritable: true },
  { key: "copyright", label: "Hak cipta", hint: "Satu baris per pemegang hak, diawali ©.", rewritable: false },
  { key: "disclaimer", label: "Penafian", hint: "Kalimat tetap dari profil caption.", rewritable: false },
  { key: "hashtags", label: "Hashtag", hint: "Tepat 5, huruf kecil, dipisah spasi.", rewritable: false },
];

export const REWRITABLE_PARTS: readonly RewritablePart[] = ["headline", "hook", "body", "engagement"];

export function partLabel(part: CaptionPartKey): string {
  return CAPTION_PARTS.find((item) => item.key === part)?.label ?? part;
}

/** Chips under "Tulis ulang": what each asks the AI. */
export const REWRITE_PRESETS = [
  { id: "singkat", label: "Lebih singkat", prompt: "Tulis lebih singkat dan padat, kira-kira separuh panjang semula, tanpa menghilangkan intinya." },
  { id: "santai", label: "Lebih santai", prompt: "Pakai bahasa yang lebih santai dan akrab, seperti ngobrol dengan teman, tetap sopan." },
  { id: "formal", label: "Lebih formal", prompt: "Pakai bahasa yang lebih formal dan rapi, seperti media berita." },
  { id: "memikat", label: "Lebih memikat", prompt: "Buat lebih memikat dan bikin penasaran sejak kata pertama, tanpa clickbait yang menipu." },
  { id: "lain", label: "Versi lain", prompt: "Tulis versi lain dengan kalimat dan sudut yang berbeda, makna tetap sama." },
] as const;

export type RewritePresetId = (typeof REWRITE_PRESETS)[number]["id"];
export const REWRITE_INSTRUCTION_MAX = 300;

// --- Sanitizing and merging ---------------------------------------------------------------------

const text = (value: unknown, max = 5000) => (typeof value === "string" ? value : value == null ? "" : String(value)).replace(/\r\n?/g, "\n").slice(0, max);
/** Prose: trimmed, no em dash or asterisks (the caption rules), at most two newlines in a row. */
const prose = (value: unknown, max = 5000) => normalizeCaptionText(text(value, max).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n"));
const line = (value: unknown, max = 300) => normalizeCaptionText(text(value, max).replace(/\s+/g, " "));

/** "#Anime, #Frieren tag" → ["#anime", "#frieren", "#tag"]: lowercase, no spaces, once each, at most 30. */
export function normalizeHashtags(input: unknown): string[] {
  const parts = Array.isArray(input) ? input.map((item) => text(item, 200)) : text(input, 2000).split(/[\s,]+/);
  const tags: string[] = [];
  for (const part of parts) {
    const tag = part.trim().replace(/^#+/, "").toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "");
    if (tag && !tags.includes(`#${tag}`)) tags.push(`#${tag}`);
  }
  return tags.slice(0, 30);
}

/** Copyright lines from an array or a block of lines: each trimmed, empty ones dropped. */
export function normalizeCopyrightLines(input: unknown): string[] {
  const lines = Array.isArray(input) ? input.map((item) => text(item, 400)) : text(input, 3000).split("\n");
  return lines.map((item) => normalizeCaptionText(item.replace(/\s+/g, " "))).filter(Boolean).slice(0, 12);
}

/**
 * A structured caption from client or stored data, every field the right type and cleaned, with
 * `renderedCaption` rendered from the parts (so text and parts always agree). Missing fields come
 * from `base` (the stored caption), else empty.
 */
export function sanitizeStructuredCaption(raw: unknown, base?: Partial<StructuredCaption> | null): StructuredCaption {
  let value: unknown = raw;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = {}; }
  }
  const input = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, any>;
  const fallback = (base ?? {}) as Partial<StructuredCaption>;
  const pick = <K extends keyof StructuredCaption>(key: K) => (input[key] !== undefined ? input[key] : fallback[key]);
  const metadataInput = (pick("metadata") && typeof pick("metadata") === "object" ? pick("metadata") : {}) as Record<string, unknown>;
  const caption: StructuredCaption = {
    headline: line(pick("headline")),
    hook: prose(pick("hook")),
    body: prose(pick("body")),
    metadata: {
      title: line(metadataInput.title),
      studio: line(metadataInput.studio),
      genreStatus: line(metadataInput.genreStatus),
      release: line(metadataInput.release),
    },
    engagement: prose(pick("engagement")),
    copyright: normalizeCopyrightLines(pick("copyright")),
    disclaimer: line(pick("disclaimer"), 400),
    hashtags: normalizeHashtags(pick("hashtags")),
    renderedCaption: "",
  };
  // The bold parts stay only while they are of the same words: an edited title starts plain.
  const marked = designHeadline({ headline: caption.headline, headlineMarked: markedHeadline(pick("headlineMarked")) });
  if (marked !== caption.headline) caption.headlineMarked = marked;
  caption.renderedCaption = renderStructuredCaption(caption);
  return caption;
}

/** The text a part shows in its field (copyright one line per holder, hashtags space-separated). */
export function captionPartText(caption: StructuredCaption, part: Exclude<CaptionPartKey, "metadata">): string {
  if (part === "copyright") return caption.copyright.join("\n");
  if (part === "hashtags") return caption.hashtags.join(" ");
  return String(caption[part] ?? "");
}

/** The caption with one part replaced, re-rendered. Metadata takes an object of the four fields. */
export function applyCaptionPart(caption: StructuredCaption, part: CaptionPartKey, value: unknown): StructuredCaption {
  const next: Record<string, unknown> = { ...caption };
  if (part === "metadata") next.metadata = { ...caption.metadata, ...(value && typeof value === "object" ? value as object : {}) };
  else next[part] = value;
  return sanitizeStructuredCaption(next, caption);
}

/** The editor's fields as typed (raw strings), so typing is never trimmed under the cursor. */
export interface CaptionFields {
  headline: string;
  hook: string;
  body: string;
  title: string;
  studio: string;
  genreStatus: string;
  release: string;
  engagement: string;
  /** One line per holder. */
  copyright: string;
  disclaimer: string;
  /** Space-separated. */
  hashtags: string;
}

export type CaptionFieldKey = keyof CaptionFields;

export function captionFields(caption: StructuredCaption): CaptionFields {
  return {
    headline: caption.headline, hook: caption.hook, body: caption.body,
    title: caption.metadata.title ?? "", studio: caption.metadata.studio ?? "", genreStatus: caption.metadata.genreStatus ?? "", release: caption.metadata.release ?? "",
    engagement: caption.engagement, copyright: caption.copyright.join("\n"), disclaimer: caption.disclaimer, hashtags: caption.hashtags.join(" "),
  };
}

/** The caption the fields describe (cleaned, text rendered from the parts). */
export function captionFromFields(fields: CaptionFields): StructuredCaption {
  return sanitizeStructuredCaption({
    headline: fields.headline, hook: fields.hook, body: fields.body,
    metadata: { title: fields.title, studio: fields.studio, genreStatus: fields.genreStatus, release: fields.release },
    engagement: fields.engagement, copyright: fields.copyright, disclaimer: fields.disclaimer, hashtags: fields.hashtags,
  });
}

/** Notes for people while editing (never blocking): what the caption rules ask for and this one misses. */
export function captionPartNotes(caption: StructuredCaption): Partial<Record<CaptionPartKey, string>> {
  const notes: Partial<Record<CaptionPartKey, string>> = {};
  if (!caption.hook.trim()) notes.hook = "Pembuka masih kosong.";
  if (caption.hashtags.length !== 5) notes.hashtags = `Ada ${caption.hashtags.length} hashtag; profil caption meminta tepat 5.`;
  if (!caption.headline.trim()) notes.headline = "Judul masih kosong.";
  return notes;
}

const META_LINE = /^(Anime\/Film|Studio|Genre\/Status|Release):\s*(.*)$/i;
const HASHTAG_BLOCK = /^(?:#[\p{L}\p{N}_]+[\s,]*)+$/u;

/**
 * Reads a caption typed as free text back into parts (the inverse of renderStructuredCaption):
 * prose before the data block is pembuka + isi, prose after it is the ajakan, "©" lines are hak
 * cipta, the profile's disclaimer and the last block of hashtags are found by shape. The headline
 * is not part of the text and comes from `base`.
 */
export function parseRenderedCaption(rendered: string, base?: Partial<StructuredCaption> | null, disclaimer?: string | null): StructuredCaption {
  const blocks = text(rendered, 20000).split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  const knownDisclaimer = (disclaimer ?? base?.disclaimer ?? "").trim();
  let hashtags: string[] = [];
  if (blocks.length && HASHTAG_BLOCK.test(blocks[blocks.length - 1])) hashtags = normalizeHashtags(blocks.pop());
  const metadata: Record<string, string> = {};
  const copyright: string[] = [];
  let foundDisclaimer = "";
  const before: string[] = [];
  const after: string[] = [];
  const afterCopyright: string[] = [];
  let seenMetadata = false;
  for (const block of blocks) {
    const lines = block.split("\n").map((item) => item.trim()).filter(Boolean);
    if (lines.some((item) => META_LINE.test(item)) && lines.every((item) => META_LINE.test(item))) {
      for (const item of lines) {
        const [, key, value] = META_LINE.exec(item)!;
        const field = { "anime/film": "title", studio: "studio", "genre/status": "genreStatus", release: "release" }[key.toLowerCase()]!;
        metadata[field] = value.trim() === "TBA" ? "" : value.trim();
      }
      seenMetadata = true;
    } else if (lines.every((item) => item.startsWith("©") || isImageCreditLine(item))) {
      // "Sumber gambar: …" (a picture found with Cari gambar) is kept with the hak cipta lines.
      copyright.push(...lines);
    } else if (knownDisclaimer && block === knownDisclaimer) {
      foundDisclaimer = block;
    } else if (copyright.length && seenMetadata) {
      // Render order: ajakan, hak cipta, penafian. Prose after the © lines is the closing line.
      afterCopyright.push(block);
    } else {
      (seenMetadata ? after : before).push(block);
    }
  }
  if (!foundDisclaimer && afterCopyright.length) foundDisclaimer = afterCopyright.join("\n\n");
  else after.push(...afterCopyright);
  // No © lines and no known closing line: a last statement after the question is the closing line.
  if (!foundDisclaimer && !knownDisclaimer && !copyright.length && after.length >= 2 && !/[?？]\s*$/.test(after[after.length - 1])) foundDisclaimer = after.pop()!;
  let hook = before[0] ?? "";
  let body = before.slice(1).join("\n\n");
  let engagement = after.join("\n\n");
  // No data block: the last of three or more paragraphs is the question.
  if (!seenMetadata && before.length >= 3) {
    body = before.slice(1, -1).join("\n\n");
    engagement = before[before.length - 1];
  }
  if (!hook && !body && engagement) { hook = engagement; engagement = ""; }
  const parsed = sanitizeStructuredCaption({
    headline: base?.headline ?? "",
    hook, body, engagement,
    metadata: seenMetadata ? metadata : { ...(base?.metadata ?? {}) },
    copyright, disclaimer: foundDisclaimer, hashtags,
  });
  // The person's text stays as typed; the parts are its best reading.
  return { ...parsed, renderedCaption: normalizeCaptionText(text(rendered, 20000)) };
}

const comparable = (value: string) => normalizeCaptionText(value).replace(/\s+/g, " ").trim();

/**
 * The parts of a stored caption. Captions edited as free text before part editing existed keep
 * older parts: when the stored text no longer matches its parts, the text wins and is read back
 * into parts, so editing by part never undoes an earlier edit.
 */
export function captionFromStored(structured: unknown, rendered: string | null | undefined): StructuredCaption {
  let stored: unknown = structured;
  if (typeof stored === "string") {
    try { stored = JSON.parse(stored); } catch { stored = {}; }
  }
  const value = (stored && typeof stored === "object" ? stored : {}) as Partial<StructuredCaption>;
  const textValue = typeof rendered === "string" ? rendered : "";
  if (typeof value.hook === "string") {
    const parts = sanitizeStructuredCaption(value);
    if (!textValue.trim() || comparable(parts.renderedCaption) === comparable(textValue)) return parts;
    return parseRenderedCaption(textValue, parts);
  }
  return parseRenderedCaption(textValue, value);
}

export const CAPTION_TEXT_MAX = 5000;

/**
 * A saved edit (PATCH /api/captions/[id]): `structuredContent` (parts, merged over the stored
 * caption) and/or `renderedContent` (the whole text, read back into parts). Either way the stored
 * text and parts describe the same caption. Indonesian error for an empty or oversized caption.
 */
export function applyCaptionEdit(body: unknown, base: StructuredCaption): { caption: StructuredCaption } | { error: string } {
  const input = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const hasParts = !!input.structuredContent && typeof input.structuredContent === "object" && !Array.isArray(input.structuredContent);
  const hasText = typeof input.renderedContent === "string";
  if (!hasParts && !hasText) return { error: "Tidak ada perubahan caption yang dikirim." };
  if (hasText && (input.renderedContent as string).length > CAPTION_TEXT_MAX * 2) return { error: `Caption maksimal ${CAPTION_TEXT_MAX} karakter.` };
  const parts = hasParts ? sanitizeStructuredCaption(input.structuredContent, base) : sanitizeStructuredCaption(base);
  const caption = hasText ? parseRenderedCaption(input.renderedContent as string, parts) : parts;
  if (!caption.renderedCaption.trim()) return { error: "Caption tidak boleh kosong." };
  if (caption.renderedCaption.length > CAPTION_TEXT_MAX) return { error: `Caption maksimal ${CAPTION_TEXT_MAX} karakter.` };
  return { caption };
}

// --- Tulis ulang bagian ini ---------------------------------------------------------------------

export type ChatMessage = { role: "system" | "user"; content: string };
export type CaptionChatFn = (messages: ChatMessage[]) => Promise<string | null>;

const PART_RULES: Record<RewritablePart, string> = {
  headline: "Satu baris saja, tanpa tanda ##, tanpa titik di akhir, paling banyak 14 kata.",
  hook: "Satu paragraf, 1 sampai 3 kalimat.",
  body: "Satu sampai dua paragraf. Pertahankan semua fakta yang sudah ada.",
  engagement: "Satu pertanyaan singkat untuk pembaca, satu kalimat.",
};

const PART_DESCRIPTIONS: Record<RewritablePart, string> = {
  headline: "Judul (baris ## di atas caption, jadi judul konten dan desain)",
  hook: "Pembuka (paragraf pertama caption)",
  body: "Isi (paragraf penjelasan sesudah pembuka)",
  engagement: "Ajakan (pertanyaan untuk pembaca sesudah data karya)",
};

export function isRewritablePart(part: unknown): part is RewritablePart {
  return typeof part === "string" && (REWRITABLE_PARTS as readonly string[]).includes(part);
}

/** The instruction for a chip id, or the person's own words (trimmed, at most 300 characters). */
export function rewriteInstruction(preset: unknown, custom: unknown): string {
  const own = typeof custom === "string" ? custom.replace(/\s+/g, " ").trim().slice(0, REWRITE_INSTRUCTION_MAX) : "";
  const chip = REWRITE_PRESETS.find((item) => item.id === preset)?.prompt ?? "";
  return [chip, own].filter(Boolean).join(" ") || REWRITE_PRESETS.find((item) => item.id === "lain")!.prompt;
}

export interface PartRewriteInput {
  caption: StructuredCaption;
  part: RewritablePart;
  instruction: string;
  /** The workspace's caption profile prompt, as a guide to its voice (not its output format). */
  styleGuide?: string;
  /** The workspace's topic (Brand → Topik konten). */
  topic?: string;
  /** Profile language, e.g. "id". */
  language?: string | null;
  /** The workspace's style rules and editorial bans as prompt text (banned phrases, approved examples of the type). */
  rules?: string;
  /** The editorial bans the new text is held to: a retry naming what it broke, then the breaking sentences out. */
  editorial?: EditorialCheck;
  /** Set on the retry: what the previous answer broke. */
  retryNote?: string;
}

/** Messages for one part's rewrite: the whole caption as context, only that part to answer. */
export function buildPartRewriteMessages(input: PartRewriteInput): ChatMessage[] {
  const { caption, part } = input;
  const full = [caption.headline ? `## ${caption.headline}` : "", caption.renderedCaption || renderStructuredCaption(caption)].filter(Boolean).join("\n\n");
  const guide = (input.styleGuide ?? "").trim().slice(0, 4000);
  const language = (input.language || "id").toLowerCase();
  return [
    {
      role: "system",
      content: [
        `Kamu ${editorRole(input.topic, "editor caption media sosial Indonesia")}.`,
        "Tugasmu menulis ulang SATU bagian caption. Jawab hanya dengan teks baru bagian itu: tanpa label, tanpa tanda kutip, tanpa penjelasan, tanpa bagian lain.",
        "Jangan menambah fakta, nama, angka, tanggal, atau kutipan yang tidak ada di caption. Jangan gunakan tanda pisah panjang (—) atau tanda bintang.",
        language !== "id" ? `Tulis dalam bahasa yang sama dengan caption (${language}).` : "Tulis dalam Bahasa Indonesia.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        guide ? `PANDUAN GAYA WORKSPACE (acuan nada saja; jangan ikuti susunan outputnya):\n${guide}` : "",
        (input.rules ?? "").trim().slice(0, 6000),
        `CAPTION SAAT INI:\n${full}`,
        `BAGIAN YANG DITULIS ULANG: ${PART_DESCRIPTIONS[part]}`,
        `TEKS BAGIAN INI SEKARANG:\n${captionPartText(caption, part) || "(kosong)"}`,
        `ARAHAN: ${input.instruction}`,
        `ATURAN BAGIAN INI: ${PART_RULES[part]}`,
        input.retryNote ?? "",
      ].filter(Boolean).join("\n\n"),
    },
  ];
}

/** The model's answer as the part's text: no thinking, label, quotes or markdown; headline one line. */
export function cleanRewrittenPart(part: RewritablePart, raw: string | null | undefined): string {
  let value = String(raw ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/\r\n?/g, "\n").trim();
  value = value.replace(/^```[a-z]*\n?|\n?```$/gi, "").trim();
  // A leading label the model added ("Pembuka:", "**Hook baru:**", "Judul -").
  value = value.replace(/^\s*(?:\*\*|__)?\s*(?:teks\s+)?(?:judul|headline|pembuka|hook|isi|body|paragraf|ajakan|engagement|pertanyaan)(?:\s+baru)?\s*(?:\*\*|__)?\s*[:\-–]\s*(?:\*\*|__)?\s*/i, "");
  value = value.replace(/^(["“”'‘’«»])([\s\S]*)\1$/, "$2").replace(/^[“"]([\s\S]*)[”"]$/, "$1").trim();
  if (part === "headline") value = value.split("\n").map((item) => item.trim()).find(Boolean)?.replace(/^#+\s*/, "").replace(/[.]+$/, "") ?? "";
  if (part === "hook" || part === "engagement") value = value.split(/\n\s*\n/).map((item) => item.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean).join(part === "hook" ? " " : "\n\n");
  return part === "headline" ? normalizeCaptionText(value.replace(/\s+/g, " ")) : prose(value);
}

export class CaptionRewriteError extends Error {}

/** What one part's text breaks of the editorial bans. */
function partViolations(part: RewritablePart, value: string, check: EditorialCheck) {
  return findEditorialViolations({ headline: "", hook: "", body: "", engagement: "", metadata: {}, copyright: [], [part]: value }, check);
}

/**
 * One part rewritten by the AI (one call). With editorial bans, text that breaks one is asked for
 * once more (what it broke named); what still breaks one is taken out. Throws CaptionRewriteError
 * with an Indonesian message.
 */
export async function rewriteCaptionPart(input: PartRewriteInput, chat: CaptionChatFn | null): Promise<string> {
  if (!chat) throw new CaptionRewriteError("AI belum diatur. Minta App Admin mengisi Pengaturan AI.");
  const reply = await chat(buildPartRewriteMessages(input)).catch(() => null);
  if (reply == null) throw new CaptionRewriteError("AI tidak menjawab. Coba lagi sebentar lagi.");
  let value = cleanRewrittenPart(input.part, reply);
  if (!value) throw new CaptionRewriteError("AI tidak memberi teks baru. Coba lagi atau ubah arahannya.");
  const check = input.editorial;
  if (!check?.rules.length) return value;
  const violations = partViolations(input.part, value, check);
  if (!violations.length) return value;
  const again = await chat(buildPartRewriteMessages({ ...input, retryNote: formatEditorialRetryNote(violations) })).catch(() => null);
  const retried = again == null ? "" : cleanRewrittenPart(input.part, again);
  if (retried && partViolations(input.part, retried, check).length <= violations.length) value = retried;
  if (partViolations(input.part, value, check).length) {
    const base: StructuredCaption = { headline: "", hook: "", body: "", metadata: {}, engagement: "", copyright: [], disclaimer: "", hashtags: [], renderedCaption: "", [input.part]: value };
    const { caption: cleaned, unresolved } = cleanEditorialViolations(base, check);
    value = unresolved.length ? "" : String(cleaned[input.part] ?? "").trim();
  }
  if (!value) throw new CaptionRewriteError("Teks baru melanggar aturan redaksi (mis. menyebut @akun atau tanggal post). Coba lagi atau ubah arahannya.");
  return value;
}
