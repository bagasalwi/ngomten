import { expect, test } from "bun:test";
import { automaticSidebarCookie, readSidebar, SIDEBAR_COOKIE, SIDEBAR_FOLDS_BELOW } from "../apps/web/src/lib/sidebar-state";
import { SIDEBAR_COOKIE_MAX_AGE, SIDEBAR_COOKIE_NAME } from "../apps/web/src/lib/components/ui/sidebar/constants";

/** The sidebar as this browser last had it: a choice stays, the width decides until there is one (23 Dec 2026). */
test("what a person chose is told apart from what the width decided", () => {
  // Sidebar.Provider writes true / false when someone opens or folds it.
  expect(readSidebar("true")).toEqual({ open: true, chosen: true });
  expect(readSidebar("false")).toEqual({ open: false, chosen: true });
  expect(readSidebar("auto-false")).toEqual({ open: false, chosen: false });
  expect(readSidebar("auto-true")).toEqual({ open: true, chosen: false });
  for (const unknown of [undefined, null, "", "ya"]) expect(readSidebar(unknown)).toEqual({ open: true, chosen: false });
});

test("the automatic state is written under the provider's own name, and is read back", () => {
  expect(SIDEBAR_COOKIE).toBe(SIDEBAR_COOKIE_NAME);
  expect(SIDEBAR_COOKIE_MAX_AGE).toBe(60 * 60 * 24 * 365);
  for (const open of [true, false]) {
    const [pair, ...rest] = automaticSidebarCookie(open).split("; ");
    expect(rest).toEqual(["path=/", `max-age=${SIDEBAR_COOKIE_MAX_AGE}`, "SameSite=Lax"]);
    expect(readSidebar(pair.split("=")[1])).toEqual({ open, chosen: false });
  }
  expect(SIDEBAR_FOLDS_BELOW).toBe(1024);
});
