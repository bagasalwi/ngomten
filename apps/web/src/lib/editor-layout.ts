import type { Snippet } from "svelte";

/**
 * What the full-page content editor shows in its own header, given by the content page:
 * the title, a subtitle (output and template), the back link and the content's menu items.
 */
export const EDITOR_CHROME_CONTEXT = "editor-chrome";

/** One line of the editor's "⋯" menu. The page and the open editor both add theirs. */
export interface EditorChromeItem {
  label: string;
  icon: string;
  onSelect?: () => void;
  /** A link instead of an action (Edit template). */
  href?: string;
  /** data-testid for automation (e.g. "rename"). */
  testid?: string;
  /** Items of one group sit together under its name: see EDITOR_MENU_GROUPS. */
  group?: string;
  title?: string;
  disabled?: boolean;
  /** Only on a phone: a computer has this beside the pages. */
  phone?: boolean;
}
/** The groups of "⋯", always in this order. What is done with the finished file is under Download ▾ instead. */
export const EDITOR_MENU_GROUPS = ["Konten", "Halaman", "Desain", "Tampilan"];

/**
 * Something the editor has to say: it waits in the header's chip, each with its own button, so
 * nothing ever stands above the design. A short confirmation is a toast.
 */
export interface EditorNote {
  id: string;
  /** error: it went wrong · check: look at it · busy: wait for it · info: good to know. */
  tone: "error" | "check" | "busy" | "info";
  title: string;
  text?: string;
  /** The server's own words, folded under "Detail teknis". */
  detail?: string | null;
  action?: { label: string; onSelect: () => void; disabled?: boolean; testid?: string };
  /** The chip's words while there is nothing to check ("Di Arsip", "Menyiapkan konten…"). */
  short?: string;
  /** The list opens by itself, once: this has to be seen. */
  urgent?: boolean;
  testid?: string;
}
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
  /** What became of it ("Tayang di Instagram", "Di-download 7 Nov"): in the line under the title. */
  badge?: Snippet | null;
  /** Notices of the content (a failed source, Arsip, removed files): in the chip, before the checks. */
  notes?: EditorNote[];
  /** Publish readiness (output-readiness.ts): the header's "N perlu dicek" chip; null or empty hides it. */
  checks?: EditorChromeChecks | null;
  items: EditorChromeItem[];
}

/** Menu items as their groups, in the order of EDITOR_MENU_GROUPS (within a group: as given). */
export function groupChromeItems(items: EditorChromeItem[]): { label: string; items: EditorChromeItem[] }[] {
  const place = (label: string) => { const index = EDITOR_MENU_GROUPS.indexOf(label); return index < 0 ? EDITOR_MENU_GROUPS.length : index; };
  const labels = [...new Set(items.map((item) => item.group || ""))].sort((a, b) => place(a) - place(b));
  return labels.map((label) => ({ label, items: items.filter((item) => (item.group || "") === label) }));
}

/** What the header's chip says: how much there is to check, else what is going on, else a quiet note. */
export function noteChip(notes: EditorNote[], checks: Pick<EditorChromeChecks, "blocking"> & { items: unknown[] } | null | undefined): { tone: "blocking" | "check" | "busy" | "info"; count: number; label: string } | null {
  const left = checks?.items.length ?? 0;
  const count = notes.filter((note) => note.tone === "error" || note.tone === "check").length + left;
  if (count) return { tone: checks?.blocking || notes.some((note) => note.tone === "error") ? "blocking" : "check", count, label: checks?.blocking && count === left ? "perlu dilengkapi" : "perlu dicek" };
  const said = notes.find((note) => note.tone === "busy") ?? notes[0];
  return said ? { tone: said.tone as "busy" | "info", count: 0, label: said.short ?? said.title } : null;
}
