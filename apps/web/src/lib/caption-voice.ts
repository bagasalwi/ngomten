/**
 * "Suara caption" (Siapkan workspace): a few plain choices that write the active caption
 * profile's style and footer instructions. Each choice is a fixed sentence, so a profile written
 * by the wizard reads back into the same choices; a profile someone wrote by hand reads as
 * "Tetap seperti sekarang" (tone null, hashtags null) and is left alone until a choice is made.
 * Browser-safe: the wizard previews with it, the server writes with it.
 */
export const CAPTION_TONES = [
  { id: "santai", label: "Santai", hint: "Seperti ngobrol dengan teman, tetap jelas.", text: "Gaya bahasa: santai dan akrab, seperti ngobrol dengan teman, tetap jelas dan informatif." },
  { id: "netral", label: "Netral", hint: "Jelas dan ringkas, tidak kaku.", text: "Gaya bahasa: netral, jelas, dan ringkas; tidak kaku dan tidak terlalu santai." },
  { id: "formal", label: "Formal", hint: "Rapi seperti media berita.", text: "Gaya bahasa: formal dan rapi seperti media berita, kalimat baku, tanpa bahasa gaul." },
] as const;
export type CaptionToneId = (typeof CAPTION_TONES)[number]["id"];

export const CAPTION_ADDRESSES = [
  { id: "kamu", label: "kamu", text: "Sapa pembaca dengan \"kamu\"." },
  { id: "kalian", label: "kalian", text: "Sapa pembaca dengan \"kalian\"." },
  { id: "anda", label: "Anda", text: "Sapa pembaca dengan \"Anda\"." },
  { id: "none", label: "Tanpa sapaan", text: "Jangan menyapa pembaca secara langsung." },
] as const;
export type CaptionAddressId = (typeof CAPTION_ADDRESSES)[number]["id"];

/** The caption profile languages (CAPTION_LANGUAGES in $lib/server/caption-profiles). */
export const CAPTION_VOICE_LANGUAGES = [
  { id: "id", label: "Indonesia" }, { id: "en", label: "Inggris" }, { id: "ja", label: "Jepang" }, { id: "ko", label: "Korea" }, { id: "ms", label: "Melayu" },
] as const;

const NO_DASH = "Jangan gunakan tanda pisah panjang (—).";
const HASHTAG_LEAD = "Selalu sertakan hashtag berikut di antara hashtag caption:";
export const MAX_FIXED_HASHTAGS = 3;
export const CAPTION_VOICE_LIMITS = { closing: 300, example: 2200 } as const;

export function captionStyleInstruction(tone: CaptionToneId, address: CaptionAddressId): string {
  const toneText = CAPTION_TONES.find((item) => item.id === tone)?.text ?? CAPTION_TONES[1].text;
  const addressText = CAPTION_ADDRESSES.find((item) => item.id === address)?.text ?? CAPTION_ADDRESSES[0].text;
  return `${toneText} ${addressText} ${NO_DASH}`;
}

/**
 * Style instructions written before the wizard, read as a choice: the starter profile's
 * (STARTER_CAPTION_PROFILE in @ngomten/caption-engine; a test keeps them in step) is Santai.
 */
const KNOWN_STYLES: Record<string, { tone: CaptionToneId; address: CaptionAddressId }> = {
  "Gaya bahasa: santai, jelas, informatif, tidak terlalu formal. Jangan gunakan tanda pisah panjang (—).": { tone: "santai", address: "kamu" },
};

/** The tone and address a style instruction was written from, or null when it was written by hand. */
export function captionVoiceFrom(styleInstruction: string | null | undefined): { tone: CaptionToneId; address: CaptionAddressId } | null {
  const text = (styleInstruction ?? "").trim();
  if (KNOWN_STYLES[text]) return KNOWN_STYLES[text];
  for (const tone of CAPTION_TONES) for (const address of CAPTION_ADDRESSES) {
    if (captionStyleInstruction(tone.id, address.id) === text) return { tone: tone.id, address: address.id };
  }
  return null;
}

/** "#Kabar, kota  #kabar" → ["#kabar", "#kota"]: lower case, letters, digits and _ only, at most three. */
export function parseHashtags(input: string): string[] {
  const tags = String(input ?? "").split(/[\s,;]+/)
    .map((word) => word.replace(/^#+/, "").toLowerCase().replace(/[^a-z0-9_]/g, ""))
    .filter(Boolean).map((word) => `#${word.slice(0, 40)}`);
  return [...new Set(tags)].slice(0, MAX_FIXED_HASHTAGS);
}

export const hashtagInstruction = (tags: string[]): string => (tags.length ? `${HASHTAG_LEAD} ${tags.join(" ")}.` : "");

/** The fixed hashtags a footer instruction holds ([] when it is empty), or null when it was written by hand. */
export function hashtagsFrom(footerInstruction: string | null | undefined): string[] | null {
  const text = (footerInstruction ?? "").trim();
  if (!text) return [];
  if (!text.startsWith(HASHTAG_LEAD) || !text.endsWith(".")) return null;
  const tags = parseHashtags(text.slice(HASHTAG_LEAD.length, -1));
  return hashtagInstruction(tags) === text ? tags : null;
}

/** What the wizard sends for the caption step (only when the step was changed). */
export interface CaptionVoiceInput {
  /** null: keep the profile's style instruction. */
  tone: CaptionToneId | null;
  address: CaptionAddressId;
  /** null: keep the profile's footer instruction (one written by hand). */
  hashtags: string[] | null;
  closing: string;
  language: string;
  /** One caption the media is proud of, added to the workspace's examples (empty: none). */
  example: string;
}

export function validateCaptionVoice(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Pilihan caption tidak valid.";
  const value = input as Record<string, unknown>;
  if (value.tone !== null && !CAPTION_TONES.some((tone) => tone.id === value.tone)) return "Gaya bahasa tidak dikenal.";
  if (!CAPTION_ADDRESSES.some((address) => address.id === value.address)) return "Sapaan tidak dikenal.";
  if (value.hashtags !== null && (!Array.isArray(value.hashtags) || value.hashtags.length > MAX_FIXED_HASHTAGS || value.hashtags.some((tag) => typeof tag !== "string" || !/^#[a-z0-9_]{1,40}$/.test(tag)))) return `Hashtag tetap: maksimal ${MAX_FIXED_HASHTAGS}, huruf kecil tanpa spasi.`;
  if (typeof value.closing !== "string" || value.closing.length > CAPTION_VOICE_LIMITS.closing) return `Kalimat penutup maksimal ${CAPTION_VOICE_LIMITS.closing} karakter.`;
  if (!CAPTION_VOICE_LANGUAGES.some((language) => language.id === value.language)) return "Bahasa caption tidak didukung.";
  if (typeof value.example !== "string" || value.example.length > CAPTION_VOICE_LIMITS.example) return `Contoh caption maksimal ${CAPTION_VOICE_LIMITS.example} karakter.`;
  return null;
}
