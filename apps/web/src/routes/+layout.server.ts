import type { LayoutServerLoad } from "./$types";
import { workspaceBrand } from "@ngomten/content-engine";
import { EMPTY_BRAND } from "@ngomten/template-engine";
import { listWorkspaceFonts } from "$lib/server/workspace-fonts";
import { pushEnabled } from "@ngomten/content-engine/src/push";
import { listAndroidDownloads } from "$lib/server/android-downloads";
import { appTimeZone, timeZoneLabel } from "@ngomten/shared";
import { readSidebar, SIDEBAR_COOKIE } from "$lib/sidebar-state";
import { draftSourcesRun } from "$lib/server/draft-sources";

export const load: LayoutServerLoad = async ({ locals, cookies }) => {
  const user = locals.user;
  const workspaceId = locals.workspace?.id;
  // Asked for together: this runs before every page.
  const [brand, fonts, androidFiles, draftSources] = await Promise.all([
    workspaceId ? workspaceBrand(workspaceId) : EMPTY_BRAND,
    workspaceId ? listWorkspaceFonts(workspaceId).catch(() => []) : [],
    user ? listAndroidDownloads().catch(() => []) : [],
    workspaceId ? draftSourcesRun(workspaceId).catch(() => false) : false,
  ]);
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
    brand,
    /** Font sendiri (0048): the workspace's uploaded fonts, a choice in every font menu. Empty until the table exists. */
    workspaceFonts: fonts.map((font) => ({ id: font.id, name: font.name })),
    /** Push notifications are set up on this server (VAPID keys): the account menu shows "Notifikasi". */
    pushNotifications: pushEnabled(),
    /** An APK is on this server: the account menu offers "Aplikasi Android" (App Admins always see it). */
    androidApp: androidFiles.length > 0,
    /** Sumber otomatis runs here: the menu shows "Draft sumber". */
    draftSources,
    /** The sidebar as this browser last had it, so the page is drawn that way at once. */
    sidebar: readSidebar(cookies.get(SIDEBAR_COOKIE)),
    /** The app's time zone (APP_TIMEZONE, default Asia/Jakarta): pages format times in it. */
    timeZone: appTimeZone(),
    /** Its name in the UI: "WIB" for Asia/Jakarta. */
    timeZoneLabel: timeZoneLabel(appTimeZone()),
  };
};
