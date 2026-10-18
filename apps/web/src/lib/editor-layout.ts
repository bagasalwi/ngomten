import { writable, type Writable } from "svelte/store";

/**
 * Two editor layouts, chosen per browser: "classic" (the inspector with Teks / Media & Gaya tabs
 * next to the preview) and "tasks" (the redesign prototype: Gambar · Judul · Template · Lainnya as a
 * rail on desktop and a bottom bar with sheets on phones). The content page reads the cookie on
 * the server and shares a store through context, so StudioShell renders the right one first.
 */
export type EditorLayout = "classic" | "tasks";
export const EDITOR_LAYOUT_COOKIE = "mokusocial_editor_layout";
export const EDITOR_LAYOUT_CONTEXT = "editor-layout";

export function parseEditorLayout(value: string | null | undefined): EditorLayout {
  return value === "tasks" ? "tasks" : "classic";
}

export function createEditorLayout(initial: EditorLayout): Writable<EditorLayout> {
  return writable(initial);
}

/** Remembers the choice for a year in this browser. */
export function rememberEditorLayout(next: EditorLayout) {
  document.cookie = `${EDITOR_LAYOUT_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
}

/**
 * What the full-page editor ("tasks" layout) shows in its own header, given by the content page:
 * the title, a subtitle (output and template), the back link and the content's menu items.
 */
export const EDITOR_CHROME_CONTEXT = "editor-chrome";
export interface EditorChromeItem { label: string; icon: string; onSelect: () => void }
export interface EditorChrome {
  title: string;
  subtitle: string;
  backHref: string;
  onCaption: (() => void) | null;
  items: EditorChromeItem[];
}
