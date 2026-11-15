import { writable } from "svelte/store";

/**
 * The quick choices under every colour field: the workspace's brand colours and the colours used
 * last on this device (kept in localStorage; a preference of the person, not content).
 */
export type ColorChoice = { color: string; label: string };
const KEY = "mokusocial:recent-colors";
const LIMIT = 8;

/** "#A51D2D" for any six-digit hex (with or without #, an alpha part is dropped), else "". */
export function normalHex(value: unknown): string {
  const match = typeof value === "string" ? /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(value.trim()) : null;
  return match ? `#${match[1].toUpperCase()}` : "";
}

/** The list with `color` first; each colour once, the oldest dropped past `limit`. */
export function rememberColor(list: string[], color: string, limit = LIMIT): string[] {
  const hex = normalHex(color);
  if (!hex) return list;
  return [hex, ...list.filter((item) => normalHex(item) !== hex)].slice(0, limit);
}

/** The brand's own colours (Brand → Gaya), each once. */
export function brandColors(brand: { accent?: string; ink?: string; highlight?: string } | null | undefined): ColorChoice[] {
  const named: Array<[string | undefined, string]> = [[brand?.accent, "Aksen brand"], [brand?.ink, "Tinta brand"], [brand?.highlight, "Sorotan brand"]];
  const seen = new Set<string>();
  const choices: ColorChoice[] = [];
  for (const [value, label] of named) {
    const color = normalHex(value);
    if (!color || seen.has(color)) continue;
    seen.add(color);
    choices.push({ color, label });
  }
  return choices;
}

/** Brand colours first, then the colours used last that are not among them. */
export function colorChoices(brand: Parameters<typeof brandColors>[0], recent: string[]): ColorChoice[] {
  const own = brandColors(brand);
  const taken = new Set(own.map((choice) => choice.color));
  return [...own, ...recent.map(normalHex).filter((color) => color && !taken.has(color)).map((color) => ({ color, label: "Terakhir dipakai" }))];
}

function stored(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.map(normalHex).filter(Boolean).slice(0, LIMIT) : [];
  } catch { return []; }
}

/** The colours used last on this device, the newest first. Empty until `loadRecentColors` runs in the browser. */
export const recentColors = writable<string[]>([]);
let loaded = false;
export function loadRecentColors() {
  if (loaded || typeof localStorage === "undefined") return;
  loaded = true;
  recentColors.set(stored());
}
/** A colour was chosen: it goes to the front of the list, here and for the next visit. */
export function useColor(color: string) {
  if (!normalHex(color)) return;
  loadRecentColors();
  recentColors.update((list) => {
    const next = rememberColor(list, color);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private window: the list lives for this visit */ }
    return next;
  });
}
