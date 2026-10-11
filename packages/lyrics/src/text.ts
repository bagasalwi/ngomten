/**
 * Text helpers for matching lyrics against speech transcripts.
 * Works on mixed Japanese / Korean / Latin text: CJK runs become character bigrams,
 * Latin words become padded character trigrams, so misheard words still overlap.
 */

const CJK = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯ᄀ-ᇿ]/;
const CJK_RUN = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯ᄀ-ᇿ]+/g;

/** Japanese kana or kanji, or Korean hangul: lines that benefit from romanization. */
export function needsRomanization(text: string): boolean {
  return /[぀-ヿ㐀-䶿一-鿿가-힯]/.test(text);
}

export function hasCjk(text: string): boolean {
  return CJK.test(text);
}

/** NFKC, lower case, katakana → hiragana, punctuation removed, whitespace collapsed. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Set of n-grams used for fuzzy containment scores. */
export function textGrams(text: string): Set<string> {
  const normalized = normalizeForMatch(text);
  const grams = new Set<string>();
  for (const run of normalized.match(CJK_RUN) ?? []) {
    if (run.length === 1) grams.add(run);
    for (let i = 0; i < run.length - 1; i++) grams.add(run.slice(i, i + 2));
  }
  const latin = normalized.replace(CJK_RUN, " ");
  for (const word of latin.split(" ").filter(Boolean)) {
    const padded = `#${word}#`;
    if (padded.length <= 3) grams.add(padded);
    for (let i = 0; i < padded.length - 2; i++) grams.add(padded.slice(i, i + 3));
  }
  return grams;
}

/** Share of `a`'s grams that also appear in `b` (0–1). */
export function containment(a: Set<string>, b: Set<string>): number {
  if (!a.size) return 0;
  let hits = 0;
  for (const gram of a) if (b.has(gram)) hits++;
  return hits / a.size;
}

/** Dice similarity of two gram sets (0–1). */
export function dice(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let hits = 0;
  for (const gram of a) if (b.has(gram)) hits++;
  return (2 * hits) / (a.size + b.size);
}

/** Loose title/artist comparison: 1 = same after normalization, partial overlap otherwise. */
export function nameSimilarity(a?: string, b?: string): number {
  if (!a || !b) return 0;
  const na = normalizeForMatch(a), nb = normalizeForMatch(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.8;
  return dice(textGrams(a), textGrams(b));
}

/** Rough seconds needed to sing a line, used to cap lines followed by long instrumentals. */
export function estimateSungSeconds(text: string): number {
  const cjk = (text.match(CJK_RUN) ?? []).join("").length;
  const words = text.replace(CJK_RUN, " ").split(/\s+/).filter(Boolean).length;
  return cjk * 0.22 + words * 0.45;
}
