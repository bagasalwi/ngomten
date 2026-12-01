import type { Snippet } from "svelte";

/**
 * What the full-page content editor shows in its own header, given by the content page:
 * the title, a subtitle (output and template), the back link and the content's menu items.
 */
export const EDITOR_CHROME_CONTEXT = "editor-chrome";

export interface EditorChromeItem { label: string; icon: string; onSelect: () => void; /** data-testid for automation (e.g. "publish"). */ testid?: string; /** Menu group ("Buka", "Output", "Konten"): items of one group sit together under its name. */ group?: string }
/** The post's caption for the panel's Salin caption button and the count on its Caption switch. */
export interface EditorChromeCaption {
  /** First line of the caption; empty while there is none. */
  text: string;
  /** Just copied ("Tersalin"). */
  copied: boolean;
  /** Caption pertama = "Tampilkan 3 pilihan": how many options wait for a choice (0 = none). */
  pending: number;
  onCopy: () => void;
}
/** What is left to check or complete before publishing: a chip in the editor's header that opens the list. */
export interface EditorChromeChecks {
  /** Something blocks Publikasikan ("Belum siap dipublikasikan"); else these are only things to check. */
  blocking: boolean;
  items: { message: string; /** The button that opens the field's task ("Isi judul", "Buka Caption"). */ action: string; onOpen: () => void }[];
}
export interface EditorChrome {
  title: string;
  subtitle: string;
  backHref: string;
  onCaption: (() => void) | null;
  /** The caption panel: given, the editor's rail shows Caption as a task beside the design's. */
  captionPanel?: Snippet | null;
  /** Given with captionPanel: Salin caption beside the panel's Desain | Caption switch, in every task. */
  caption?: EditorChromeCaption | null;
  /** Publication state ("Sudah diposting · IG 19.40"): beside the primary action, in the title line on smaller screens. */
  badge?: Snippet | null;
  /** Publish readiness (output-readiness.ts): the header's "N perlu dicek" chip; null or empty hides it. */
  checks?: EditorChromeChecks | null;
  items: EditorChromeItem[];
}

/** Menu items as their groups, in the order given (items without a group form one unnamed group). */
export function groupChromeItems(items: EditorChromeItem[]): { label: string; items: EditorChromeItem[] }[] {
  const groups: { label: string; items: EditorChromeItem[] }[] = [];
  for (const item of items) {
    const label = item.group || "";
    const group = groups.find((entry) => entry.label === label);
    if (group) group.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}
