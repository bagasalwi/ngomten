export type ByteRange = { start: number; end: number };

/**
 * Parse satu header Range `bytes=start-end` (termasuk `bytes=start-` dan suffix `bytes=-n`).
 * - null        → header tidak ada / tidak didukung (kirim file utuh, 200)
 * - "unsatisfiable" → range di luar ukuran file (416)
 */
export function parseByteRange(header: string | null, totalLength: number): ByteRange | null | "unsatisfiable" {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  // Multi-range (koma) atau format lain: abaikan, kirim utuh.
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === "" && rawEnd === "") return null;
  if (totalLength <= 0) return "unsatisfiable";

  if (rawStart === "") {
    // Suffix range: n byte terakhir.
    const suffix = Number(rawEnd);
    if (suffix <= 0) return "unsatisfiable";
    return { start: Math.max(0, totalLength - suffix), end: totalLength - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd === "" ? totalLength - 1 : Math.min(Number(rawEnd), totalLength - 1);
  if (start >= totalLength || start > end) return "unsatisfiable";
  return { start, end };
}
