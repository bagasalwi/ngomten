/**
 * Gaya judul tersimpan (Reels editor): the title's size, colour, line spacing and letter spacing
 * under a name, shared by a workspace (app_settings `text_styles:<workspaceId>`, no migration).
 * The same rules clean what the server stores and what the editor shows.
 */
export interface TextStyle {
  id: string;
  name: string;
  headlineSize: number;
  /** "" = the template's own colour. */
  headlineColor: string;
  headlineLineHeight: number;
  headlineLetterSpacing: number;
}
export const TEXT_STYLE_MAX = 12;
export const TEXT_STYLE_NAME_MAX = 30;
/** The editor's ranges for the title (CanvaEditor: Ukuran, Jarak baris, Jarak huruf). */
const RANGE = { headlineSize: [36, 90, 64], headlineLineHeight: [0.85, 1.6, 1.14], headlineLetterSpacing: [-3, 4, -0.8] } as const;
const within = (value: unknown, [min, max, fallback]: readonly [number, number, number]) => {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const hex = (value: unknown) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toUpperCase() : "");
const cleanName = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, TEXT_STYLE_NAME_MAX) : "");
const look = (source: Record<string, unknown>) => ({
  headlineSize: within(source.headlineSize, RANGE.headlineSize),
  headlineColor: hex(source.headlineColor),
  headlineLineHeight: within(source.headlineLineHeight, RANGE.headlineLineHeight),
  headlineLetterSpacing: within(source.headlineLetterSpacing, RANGE.headlineLetterSpacing),
});
const newId = () => `ts_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** The title's look in `config` as a style called `name`; null without a name. */
export function textStyleOf(config: Record<string, unknown>, name: string): TextStyle | null {
  const clean = cleanName(name);
  return clean ? { id: newId(), name: clean, ...look(config) } : null;
}

/** The config patch that gives a title this style. */
export const applyTextStyle = (style: TextStyle) => look(style as unknown as Record<string, unknown>);

/** Whether the title in `config` looks like this style. */
export function usesTextStyle(config: Record<string, unknown>, style: TextStyle): boolean {
  const now = look(config), saved = look(style as unknown as Record<string, unknown>);
  return now.headlineSize === saved.headlineSize && now.headlineColor === saved.headlineColor && now.headlineLineHeight === saved.headlineLineHeight && now.headlineLetterSpacing === saved.headlineLetterSpacing;
}

/** The list with `style` saved: it replaces a style of the same name (any case), else goes last. The same list when it is full. */
export function addTextStyle(list: TextStyle[], style: TextStyle): TextStyle[] {
  const at = list.findIndex((item) => item.name.toLowerCase() === style.name.toLowerCase());
  if (at >= 0) return list.map((item, index) => (index === at ? { ...style, id: item.id } : item));
  return list.length >= TEXT_STYLE_MAX ? list : [...list, style];
}
export const removeTextStyle = (list: TextStyle[], id: string) => list.filter((style) => style.id !== id);

/** What is stored or received, cleaned: entries without a name go, numbers stay in range, at most TEXT_STYLE_MAX. */
export function normalizeTextStyles(raw: unknown): TextStyle[] {
  const styles = raw && typeof raw === "object" && Array.isArray((raw as { styles?: unknown }).styles) ? (raw as { styles: unknown[] }).styles : [];
  const list: TextStyle[] = [];
  for (const entry of styles) {
    if (!entry || typeof entry !== "object") continue;
    const source = entry as Record<string, unknown>;
    const name = cleanName(source.name);
    if (!name || list.some((item) => item.name.toLowerCase() === name.toLowerCase())) continue;
    list.push({ id: typeof source.id === "string" && /^ts_[a-z0-9]{4,24}$/.test(source.id) ? source.id : newId(), name, ...look(source) });
    if (list.length >= TEXT_STYLE_MAX) break;
  }
  return list;
}
