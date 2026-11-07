/**
 * Three caption options from one AI call. The model writes every option in the profile's full
 * output format, each after a marker line `=== PILIHAN n: <sudut> ===`; the engine splits the
 * reply here and parses each part with the same parser and fact checks as a single caption.
 */

export const CAPTION_VARIANT_COUNT = 3;

/** The angle asked for each option (and its label when the model does not name one). */
export const VARIANT_ANGLES = [
  { label: "Langsung ke inti", prompt: "langsung ke inti kabar, kalimat pertama sudah menjawab apa yang terjadi" },
  { label: "Cerita & suasana", prompt: "dibuka lewat cerita, suasana, atau perasaan penonton, lalu masuk ke kabarnya" },
  { label: "Pemantik diskusi", prompt: "dibuka lewat pertanyaan atau opini tajam yang memancing diskusi" },
] as const;

/**
 * The user-prompt block asking for `count` options. Facts and hashtag rules stay those of the
 * profile. `angleLabels` keeps given angles (a rewrite of some options keeps theirs); a label that
 * is not one of VARIANT_ANGLES (the model named its own) is asked for as it reads.
 */
export function buildVariantsInstruction(count = CAPTION_VARIANT_COUNT, angleLabels?: string[]): string {
  const angles = Array.from({ length: count }, (_, index) => {
    const label = angleLabels?.[index];
    const known = label ? VARIANT_ANGLES.find((angle) => angle.label === label) : undefined;
    return known ?? (label ? { label, prompt: label } : VARIANT_ANGLES[index % VARIANT_ANGLES.length]);
  });
  return [
    `TULIS ${count} PILIHAN CAPTION (wajib):`,
    `- Tulis ${count} caption lengkap yang berbeda. Setiap caption mengikuti SELURUH susunan output di atas (judul ##, pembuka, isi, data karya, pertanyaan, hak cipta bila ada, penafian, hashtag).`,
    "- Awali setiap caption dengan satu baris penanda persis seperti ini, tanpa teks lain di baris itu:",
    "=== PILIHAN 1: [sudut, maksimal 4 kata] ===",
    "- Bedakan sudut pandang, judul, dan kalimat pembukanya:",
    ...angles.map((angle, index) => `  Pilihan ${index + 1}: ${angle.prompt}.`),
    "- Fakta, data karya, hak cipta, penafian, dan aturan hashtag sama di semua pilihan. Jangan menambah fakta baru demi membedakan pilihan.",
    `- Jangan menulis apa pun sebelum PILIHAN 1 atau sesudah caption PILIHAN ${count}.`,
  ].join("\n");
}

export interface RawCaptionVariant {
  /** The angle the model named, else the one asked for. */
  angle: string;
  /** One caption's text in the profile format, ready for the single-caption parser. */
  text: string;
}

// "=== PILIHAN 1: Langsung ke inti ===", "**Pilihan 2 – Cerita**", "### PILIHAN 3", "Pilihan 1:" …
// A line that goes on without a separator ("## Pilihan 3 Anime Terbaik") is a headline, not a marker.
const MARKER_LINE = /^[ \t]*(?:[#>*_=\-]+[ \t]*)?(?:\*\*|__)?[ \t]*(?:pilihan|opsi|option|versi)[ \t]*(\d)[ \t]*(?:\*\*|__)?[ \t]*(?:[:.)\-–—][ \t]*(.*?))?[ \t]*(?:\*\*|__)?[ \t]*(?:[=\-]{2,})?[ \t]*$/i;

function cleanAngle(value: string, index: number): string {
  const angle = value.replace(/^[\[(]+|[\])]+$/g, "").replace(/[*_=#]+/g, "").trim();
  const echoed = /maksimal\s+\d+\s+kata|^sudut$/i.test(angle);
  return angle && !echoed && angle.length <= 60 ? angle : VARIANT_ANGLES[index % VARIANT_ANGLES.length].label;
}

/**
 * Splits a reply into caption options. Marker lines first; without them, each `## ` headline
 * starts an option; otherwise the whole reply is one option. At most `count`, empty ones dropped.
 */
export function splitCaptionVariants(raw: string, count = CAPTION_VARIANT_COUNT): RawCaptionVariant[] {
  const text = String(raw ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/\r\n?/g, "\n").trim();
  if (!text) return [];
  const lines = text.split("\n");
  const markers: { line: number; angle: string }[] = [];
  lines.forEach((line, index) => {
    if (line.length > 90) return;
    const match = MARKER_LINE.exec(line);
    if (match) markers.push({ line: index, angle: match[2] ?? "" });
  });
  const variants: RawCaptionVariant[] = [];
  const push = (body: string, angle: string) => {
    const trimmed = body.trim();
    if (trimmed) variants.push({ angle: cleanAngle(angle, variants.length), text: trimmed });
  };
  if (markers.length) {
    markers.forEach((marker, index) => push(lines.slice(marker.line + 1, markers[index + 1]?.line ?? lines.length).join("\n"), marker.angle));
  } else {
    const headlines = lines.map((line, index) => (/^##[ \t]*\S/.test(line) ? index : -1)).filter((index) => index >= 0);
    if (headlines.length >= 2) headlines.forEach((start, index) => push(lines.slice(start, headlines[index + 1] ?? lines.length).join("\n"), ""));
    else push(text, "");
  }
  return variants.slice(0, count);
}
