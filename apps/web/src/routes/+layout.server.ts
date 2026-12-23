import type { LayoutServerLoad } from "./$types";
import { workspaceBrand } from "@ngomten/content-engine";
import { EMPTY_BRAND } from "@ngomten/template-engine";
import { listWorkspaceFonts } from "$lib/server/workspace-fonts";
import { pushEnabled } from "@ngomten/content-engine/src/push";
import { listAndroidDownloads } from "$lib/server/android-downloads";
import { appTimeZone, timeZoneLabel } from "@ngomten/shared";
import { readSidebar, SIDEBAR_COOKIE } from "$lib/sidebar-state";

export const load: LayoutServerLoad = async ({ locals, cookies }) => {
  const user = locals.user;
  return {
    user: user
      ? {
          id: user.id,
          username: user.username,
          name: user.name,
          email: user.email,
          role: user.role,
        }
      : null,
    /** Active workspace and the user's effective role in it ("admin" | "creator"). */
    workspace: locals.workspace,
    workspaceRole: locals.membership?.role ?? null,
    workspaces: locals.workspaces ?? [],
    isAppAdmin: user?.role === "admin",
    /** The active workspace's brand identity, for previews and editors (empty without a workspace). */
    brand: locals.workspace ? await workspaceBrand(locals.workspace.id) : EMPTY_BRAND,
    /** Font sendiri (0048): the workspace's uploaded fonts, a choice in every font menu. Empty until the table exists. */
    workspaceFonts: locals.workspace ? await listWorkspaceFonts(locals.workspace.id).then((fonts) => fonts.map((font) => ({ id: font.id, name: font.name }))).catch(() => []) : [],
    /** Push notifications are set up on this server (VAPID keys): the account menu shows "Notifikasi". */
    pushNotifications: pushEnabled(),
    /** An APK is on this server: the sidebar offers "Aplikasi Android" (App Admins always see it). */
    androidApp: user ? (await listAndroidDownloads().catch(() => [])).length > 0 : false,
    /** The sidebar as this browser last had it, so the page is drawn that way at once. */
    sidebar: readSidebar(cookies.get(SIDEBAR_COOKIE)),
    /** The app's time zone (APP_TIMEZONE, default Asia/Jakarta): pages format times in it. */
    timeZone: appTimeZone(),
    /** Its name in the UI: "WIB" for Asia/Jakarta. */
    timeZoneLabel: timeZoneLabel(appTimeZone()),
  };
};
