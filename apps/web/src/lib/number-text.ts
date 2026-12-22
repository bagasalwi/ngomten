/**
 * Numbers in the editor's panels, written and read the Indonesian way: a comma for decimals. The
 * fields take a dot too, because phones and pasted values bring one.
 */

/** 1.14 → "1,14"; 64 → "64". At most `decimals` digits after the comma, without trailing zeros. */
export function numberText(value: number, decimals = 0, signed = false): string {
  if (!Number.isFinite(value)) return "";
  const rounded = Number(value.toFixed(decimals));
  // -0 reads as 0.
  const text = String(rounded === 0 ? 0 : rounded).replace(".", ",");
  return signed && rounded > 0 ? `+${text}` : text;
}

/**
 * "1,14", "1.14", "+12", "−12", "80%", "64 px" → the number; null for anything else. In a field
 * without decimals (`decimals` 0) "1.080" is one thousand and eighty.
 */
export function parseNumber(text: string, decimals = 2): number | null {
  const written = decimals === 0 ? text.replace(/(\d)\.(?=\d{3}(\D|$))/g, "$1") : text;
  const clean = written.trim().replace(/[−–]/g, "-").replace(/\s*(px|%|×|x|dtk)$/i, "").replace(",", ".");
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(clean) ? Number(clean) : null;
}

/** How many decimals a step needs: 5 → 0, 0.05 → 2. */
export function stepDecimals(step: number): number {
  const text = String(Number(step.toFixed(6)));
  return text.includes(".") ? text.split(".")[1].length : 0;
}

/** `value` brought between `min` and `max`, with at most `decimals` digits after the comma. */
export function bounded(value: number, min: number, max: number, decimals = 0): number {
  return Number(Math.min(max, Math.max(min, value)).toFixed(decimals));
}
