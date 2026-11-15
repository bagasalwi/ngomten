import { isEditorTaskId, type EditorTaskId } from "$lib/editor-tasks";

/**
 * Typing in place: a double click (double tap) on a text of the design opens a field right on
 * that text. The field is a second face of the panel's own field for that text: what is typed
 * goes into the panel field as if it had been typed there, so saving, undo, the AI hints and
 * every template's own rules keep working, and the two always show the same.
 *
 * A preview says what was double-clicked with a `studio-inline-edit` event (bubbling to
 * StudioShell) that carries an InlineEditTarget; StudioShell finds the panel field by its text
 * (matchField) and shows InlineTextEditor over the element.
 */
export const INLINE_EDIT_EVENT = "studio-inline-edit";

/** Where the text is on screen and how it is set, in the page's own pixels. */
export interface InlineEditLook {
  left: number; top: number; width: number; height: number;
  /** As shown (the design's size times every scale between it and the screen). */
  fontSize: number;
  /** 0 = the font's normal line height. */
  lineHeight: number;
  letterSpacing: number;
  fontFamily: string;
  fontWeight: string;
  color: string;
  textAlign: string;
  uppercase: boolean;
}

export interface InlineEditTarget extends InlineEditLook {
  task: EditorTaskId;
  /** The text as the design shows it (finds the panel field). */
  text: string;
  /** The look again, measured now (the preview re-lays out while typing); null when it cannot be read. */
  read?: () => InlineEditLook | null;
}

const TEXT_TASKS: ReadonlySet<string> = new Set(["judul", "kategori", "sumber", "teks"]);
/** Only the design's texts are typed in place (not logos, photos, the card). */
export const isInlineTextTask = (task: unknown): task is EditorTaskId => typeof task === "string" && TEXT_TASKS.has(task) && isEditorTaskId(task);

/** A text reduced to what makes it the same text: letters and digits, lower case (no **marks**, spaces or punctuation). */
export const comparableText = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * The index of the field that holds the clicked text, or -1. The same text wins; otherwise the
 * field with the longest overlap, where one contains the other (one chip of a row of categories,
 * a credit the design prefixes with "Sumber:"). Texts under three characters only match exactly.
 */
export function matchField(values: readonly string[], clicked: string): number {
  const wanted = comparableText(clicked);
  if (!wanted) return -1;
  const fields = values.map(comparableText);
  const same = fields.indexOf(wanted);
  if (same >= 0) return same;
  let best = -1, length = 0;
  fields.forEach((field, index) => {
    if (field.length < 3 || wanted.length < 3) return;
    const overlap = field.includes(wanted) ? wanted.length : wanted.includes(field) ? field.length : 0;
    if (overlap > length) { best = index; length = overlap; }
  });
  return best;
}

/**
 * Which panel field a double-clicked text opens. `inTask` are the values of the text fields of
 * the text's own task, `all` those of the whole panel. The field with that text wins, in the
 * task first. A title, category or source without a match (the design shows it differently, or
 * the click hit a box that holds no text) takes its task's first field, as a single click
 * does. Other texts are never guessed.
 */
export function pickField(target: { task: string; text: string }, inTask: readonly string[], all: readonly string[]): { scope: "task" | "all"; index: number } | null {
  const own = matchField(inTask, target.text);
  if (own >= 0) return { scope: "task", index: own };
  const any = matchField(all, target.text);
  if (any >= 0) return { scope: "all", index: any };
  return target.task !== "teks" && inTask.length ? { scope: "task", index: 0 } : null;
}

export interface Press { x: number; y: number; t: number }
/** Two presses that count as a double click: within 400 ms and 12 px of each other. */
export const isDoublePress = (previous: Press | null, next: Press) =>
  !!previous && next.t - previous.t <= 400 && Math.hypot(next.x - previous.x, next.y - previous.y) <= 12;

/** The field's surface behind the text: dark under light text, light under dark text. */
export function editSurface(color: string): "dark" | "light" {
  let rgb: number[] | null = null;
  const fn = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(color);
  const hex = /^#([0-9a-f]{6})/i.exec(color.trim());
  if (fn) rgb = [Number(fn[1]), Number(fn[2]), Number(fn[3])];
  else if (hex) rgb = [0, 2, 4].map((at) => parseInt(hex[1].slice(at, at + 2), 16));
  if (!rgb) return "light";
  return (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 255000 > 0.6 ? "dark" : "light";
}

/** The size to type at: as shown, but readable (and 16 px on phones, where a smaller field zooms the page). */
export const editFontSize = (shown: number, phone: boolean) => Math.max(phone ? 16 : 13, Math.round(shown * 10) / 10);

/**
 * Ctrl + B in a title: the selection (or the word at the cursor) is wrapped in **…**, or unwrapped
 * when it already is. The same rule as the panel's Tebalkan button.
 */
export function toggleEmphasis(text: string, start: number, end: number): { value: string; start: number; end: number } {
  if (start === end) {
    while (start > 0 && !/\s/.test(text[start - 1])) start--;
    while (end < text.length && !/\s/.test(text[end])) end++;
    if (start === end) return { value: text, start, end };
  }
  const before = text.slice(0, start), picked = text.slice(start, end), after = text.slice(end);
  if (picked.startsWith("**") && picked.endsWith("**") && picked.length > 4) return { value: before + picked.slice(2, -2) + after, start, end: end - 4 };
  if (before.endsWith("**") && after.startsWith("**")) return { value: before.slice(0, -2) + picked + after.slice(2), start: start - 2, end: end - 2 };
  return { value: `${before}**${picked}**${after}`, start: start + 2, end: end + 2 };
}

/** Letters or digits: what makes a text a text (a lone quotation mark or a bullet is decoration). */
export const hasWords = (value: string | null | undefined) => /[\p{L}\p{N}]/u.test(value || "");

/**
 * The element that carries a text's look: the first one, depth first, with words of its own (a
 * wrapper's chips, a layer's inner box, the quote next to its big quotation mark); the element
 * itself when none has.
 */
export function textSource(el: HTMLElement): HTMLElement {
  const find = (node: Element): Element | null => {
    if (Array.from(node.childNodes).some((child) => child.nodeType === 3 && hasWords(child.nodeValue))) return node;
    for (const child of Array.from(node.children)) { const hit = find(child); if (hit) return hit; }
    return null;
  };
  return (find(el) as HTMLElement | null) ?? el;
}

/**
 * The look of a text element, in page pixels. `frame` is the iframe the element lives in (a
 * same-origin preview frame); without it the element is in the page itself. Scales come from
 * what is drawn (bounding boxes), so every transform between the design and the screen counts.
 */
export function lookOfElement(el: HTMLElement, frame?: HTMLIFrameElement | null): InlineEditLook | null {
  const view = el.ownerDocument.defaultView;
  if (!el.isConnected || !view) return null;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  let left = rect.left, top = rect.top, outer = 1;
  if (frame) {
    const shown = frame.getBoundingClientRect();
    outer = frame.offsetWidth ? shown.width / frame.offsetWidth : 1;
    left = shown.left + rect.left * outer;
    top = shown.top + rect.top * outer;
  }
  // The box is the element's; the font, colour and alignment are those of the text inside it.
  const source = textSource(el);
  // The scale inside the document is read off the wider of the two (whole-pixel widths make a small box imprecise).
  const basis = el.offsetWidth >= source.offsetWidth ? el : source;
  const drawn = basis === el ? rect : basis.getBoundingClientRect();
  const scale = (basis.offsetWidth && drawn.width ? drawn.width / basis.offsetWidth : 1) * outer;
  const style = view.getComputedStyle(source);
  const px = (value: string) => (value === "normal" ? 0 : (parseFloat(value) || 0) * scale);
  return {
    left, top, width: rect.width * outer, height: rect.height * outer,
    fontSize: (parseFloat(style.fontSize) || 16) * scale, lineHeight: px(style.lineHeight), letterSpacing: px(style.letterSpacing),
    fontFamily: style.fontFamily, fontWeight: style.fontWeight, color: style.color, textAlign: style.textAlign, uppercase: style.textTransform === "uppercase",
  };
}

/** Asks StudioShell to open typing in place on `el` (a text of the design drawn in the page or in a same-origin frame). */
export function requestInlineEdit(from: Element | null | undefined, el: HTMLElement | null | undefined, task: string | null | undefined, frame?: HTMLIFrameElement | null): boolean {
  if (!from || !el || !isInlineTextTask(task)) return false;
  const look = lookOfElement(el, frame);
  // A hit box without text of its own still opens its task's field (pickField).
  const text = (el.innerText || el.textContent || "").trim();
  if (!look) return false;
  const target: InlineEditTarget = { ...look, task, text, read: () => lookOfElement(el, frame) };
  from.dispatchEvent(new CustomEvent(INLINE_EDIT_EVENT, { bubbles: true, detail: target }));
  return true;
}
