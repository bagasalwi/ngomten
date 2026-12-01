/**
 * Copies text to the clipboard and says whether it worked. The Clipboard API exists only on HTTPS
 * and localhost; a phone that opens the app by its LAN address (http://192.168.…) and some in-app
 * browsers have none, so the old selection copy is tried before giving up.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Blocked (permission, no user gesture): the selection copy below may still work.
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  // Off screen but selectable; 16px keeps iOS from zooming to it.
  field.style.cssText = "position:fixed;top:0;left:-9999px;font-size:16px;opacity:0";
  const focused = document.activeElement as HTMLElement | null;
  document.body.appendChild(field);
  try {
    field.select();
    field.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    focused?.focus?.({ preventScroll: true });
  }
}
