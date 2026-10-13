/**
 * Easy mode ("Mode mudah") or the full editor, remembered per user in a cookie.
 *
 * Why a cookie and not a users column: it is a per-person view preference, not data. The cookie
 * is read during SSR, so the content page renders in the right mode on the first paint, and it
 * needs no migration or deploy step. The value carries the user id ("<userId>:easy"), so on a
 * shared team laptop one account's choice never applies to another; it simply falls back to the
 * role default. Trade-off: the choice does not follow the user to another browser.
 *
 * Without a remembered choice, creators start in easy mode; workspace admins and the App Admin
 * (always "admin" in a workspace) start in the full editor.
 */
export type EditorMode = "easy" | "full";

export const EDITOR_MODE_COOKIE = "mokusocial_editor_mode";
const ONE_YEAR = 60 * 60 * 24 * 365;

export function isEditorMode(value: unknown): value is EditorMode {
  return value === "easy" || value === "full";
}

/** The remembered mode in a cookie value, only when it belongs to this user. */
export function parseEditorModeCookie(value: string | null | undefined, userId: string | null | undefined): EditorMode | null {
  if (!value || !userId) return null;
  const decoded = (() => { try { return decodeURIComponent(value); } catch { return value; } })();
  const split = decoded.lastIndexOf(":");
  if (split <= 0) return null;
  const mode = decoded.slice(split + 1);
  return decoded.slice(0, split) === userId && isEditorMode(mode) ? mode : null;
}

export function defaultEditorMode(workspaceRole: string | null | undefined): EditorMode {
  return workspaceRole === "creator" ? "easy" : "full";
}

/** Remembered mode, else the role default. */
export function resolveEditorMode(cookieValue: string | null | undefined, userId: string | null | undefined, workspaceRole: string | null | undefined): EditorMode {
  return parseEditorModeCookie(cookieValue, userId) ?? defaultEditorMode(workspaceRole);
}

/** Set-Cookie text for the browser (document.cookie); readable by SSR on the next request. */
export function editorModeCookieString(userId: string, mode: EditorMode, secure = false): string {
  return `${EDITOR_MODE_COOKIE}=${encodeURIComponent(`${userId}:${mode}`)}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** Remembers the mode for this user in this browser. Call from event handlers only (browser). */
export function rememberEditorMode(userId: string | null | undefined, mode: EditorMode): void {
  if (!userId || typeof document === "undefined") return;
  document.cookie = editorModeCookieString(userId, mode, location.protocol === "https:");
}
