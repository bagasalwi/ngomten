import type { Snippet } from "svelte";

/**
 * What the full-page content editor shows in its own header, given by the content page:
 * the title, a subtitle (output and template), the back link and the content's menu items.
 */
export const EDITOR_CHROME_CONTEXT = "editor-chrome";

export interface EditorChromeItem { label: string; icon: string; onSelect: () => void; /** data-testid for automation (e.g. "publish"). */ testid?: string }
export interface EditorChrome {
  title: string;
  subtitle: string;
  backHref: string;
  onCaption: (() => void) | null;
  /** The caption panel: given, the editor's rail shows Caption as a task beside the design's. */
  captionPanel?: Snippet | null;
  /** Publication state ("Sudah diposting · IG 19.40"): beside the primary action, in the title line on smaller screens. */
  badge?: Snippet | null;
  items: EditorChromeItem[];
}
