/**
 * Capitalizes the first letter of every word in a headline ("Besarkan huruf awal").
 * The rest of each word is kept as typed, so acronyms (AI, TYBW, MAPPA), names like
 * "iPhone"-style brands written in caps, line breaks and **bold** markers survive.
 * Words joined by a hyphen or slash are capitalized on both sides: "neo-tokyo" → "Neo-Tokyo".
 */
export function capitalizeWords(text: string): string {
  return text.replace(/(^|[\s\-/(["'“‘*]+)(\p{Ll})/gu, (_match, lead: string, letter: string) => lead + letter.toLocaleUpperCase("id-ID"));
}
