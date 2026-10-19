/**
 * What the full-page content editor shows in its own header, given by the content page:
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
