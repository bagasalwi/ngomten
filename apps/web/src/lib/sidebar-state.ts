/**
 * Is the sidebar open? What a person chose is remembered for a year. Until they choose, the width
 * decides: open on a computer, folded to icons on a tablet, where the open sidebar takes 256 of
 * 820 px and the page beside it breaks. The automatic state is kept too, so the server already
 * draws the page the way the browser will show it.
 */
export const SIDEBAR_COOKIE = "sidebar_state";
/** Below this width the sidebar starts folded (below 768 px it is a sheet, not a column). */
export const SIDEBAR_FOLDS_BELOW = 1024;
const YEAR = 60 * 60 * 24 * 365;

export type SidebarMemory = { open: boolean; chosen: boolean };

/** "true" / "false": chosen (`Sidebar.Provider` writes these). "auto-true" / "auto-false": by width. */
export function readSidebar(value: string | null | undefined): SidebarMemory {
  if (value === "true" || value === "false") return { open: value === "true", chosen: true };
  return { open: value !== "auto-false", chosen: false };
}

export const automaticSidebarCookie = (open: boolean) => `${SIDEBAR_COOKIE}=auto-${open}; path=/; max-age=${YEAR}; SameSite=Lax`;
