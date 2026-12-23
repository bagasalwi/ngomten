/**
 * Where everything is: the sidebar's links, and the two areas whose pages are tabs of one page
 * (Pengaturan workspace, Admin aplikasi). The pages keep their own addresses. Client-safe.
 */
type Access = "member" | "workspaceAdmin" | "appAdmin";
export interface NavLink { label: string; href: string; icon: string; /** It opens a page with tabs of its own. */ area?: boolean }
export interface NavArea { key: "workspace" | "app"; label: string; icon: string; access: Access; tabs: NavLink[] }

const LINKS: Array<NavLink & { access: Access }> = [
  { label: "Dashboard", href: "/dashboard", icon: "dashboard", access: "member" },
  { label: "Konten", href: "/content", icon: "content", access: "member" },
  // Only while Sumber otomatis runs; else the page is reached from Sumber otomatis and the dashboard.
  { label: "Draft sumber", href: "/source-drafts", icon: "inbox", access: "member" },
  { label: "Publikasi", href: "/posts", icon: "send", access: "member" },
  { label: "Aset", href: "/assets", icon: "assets", access: "member" },
  { label: "Template", href: "/templates", icon: "templates", access: "workspaceAdmin" },
  { label: "Brand", href: "/brand", icon: "brand", access: "workspaceAdmin" },
];

export const AREAS: NavArea[] = [
  { key: "workspace", label: "Pengaturan workspace", icon: "settings", access: "workspaceAdmin", tabs: [
    { label: "Akun publikasi", href: "/publishing", icon: "publishing" },
    { label: "Profil caption", href: "/caption-profiles", icon: "captions" },
    { label: "Sumber otomatis", href: "/sources", icon: "sources" },
    { label: "Link in bio", href: "/link-bio", icon: "link" },
    { label: "Ukuran logo", href: "/templates/logo", icon: "stamp" },
    { label: "Anggota", href: "/members", icon: "users" },
    { label: "Token API", href: "/api-tokens", icon: "lock" },
  ] },
  { key: "app", label: "Admin aplikasi", icon: "shield", access: "appAdmin", tabs: [
    { label: "Status sistem", href: "/status", icon: "activity" },
    { label: "Antrean proses", href: "/jobs", icon: "jobs" },
    { label: "Workspace", href: "/workspaces", icon: "workspaces" },
    { label: "Pengguna", href: "/users", icon: "users" },
    { label: "Bank template", href: "/template-bank", icon: "bank" },
    { label: "Mesin render", href: "/render-nodes", icon: "monitor" },
    { label: "Pengaturan sistem", href: "/settings", icon: "settings" },
  ] },
];

/** The links one person sees: the pages of every day, then the two areas. The server refuses lower roles too. */
export function menuFor(who: { hasWorkspace: boolean; isWorkspaceAdmin: boolean; isAppAdmin: boolean; sourcesOn: boolean }): NavLink[][] {
  const may = (access: Access) => (access === "appAdmin" ? who.isAppAdmin : who.hasWorkspace && (access === "member" || who.isWorkspaceAdmin));
  const daily = LINKS.filter((link) => may(link.access) && (link.href !== "/source-drafts" || who.sourcesOn)).map(({ access: _, ...link }) => link);
  const areas = AREAS.filter((area) => may(area.access)).map((area) => ({ label: area.label, href: area.tabs[0].href, icon: area.icon, area: true }));
  return [daily, areas].filter((group) => group.length);
}

const within = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
/** The area whose tabs this page shows; a guide inside it (/publishing/mulai) has its own steps instead. */
export const tabsAt = (pathname: string): NavArea | null => AREAS.find((area) => area.tabs.some((tab) => tab.href === pathname)) ?? null;
/** The link to mark in the menu ("" when the page is not in it: Buat konten, Akun). */
export function activeHref(pathname: string): string {
  if (pathname === "/content/new") return "";
  const area = AREAS.find((item) => item.tabs.some((tab) => within(pathname, tab.href)));
  return area ? area.tabs[0].href : LINKS.find((link) => within(pathname, link.href))?.href ?? "";
}
