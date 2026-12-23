import { describe, expect, test } from "bun:test";
import { AREAS, activeHref, menuFor, tabsAt } from "../apps/web/src/lib/navigation";

/** The sidebar's eight links, and the settings pages as tabs of one page (audit A8 and B5, 23 Dec 2026). */
const labels = (who: Parameters<typeof menuFor>[0]) => menuFor(who).map((group) => group.map((link) => link.label));
const admin = { hasWorkspace: true, isWorkspaceAdmin: true, isAppAdmin: true, sourcesOn: false };

describe("the menu", () => {
  test("eight links for the person who may open everything", () => {
    expect(labels(admin)).toEqual([["Dashboard", "Konten", "Publikasi", "Aset", "Template", "Brand"], ["Pengaturan workspace", "Admin aplikasi"]]);
  });
  test("Draft sumber is there while Sumber otomatis runs", () => {
    expect(labels({ ...admin, sourcesOn: true })[0]).toEqual(["Dashboard", "Konten", "Draft sumber", "Publikasi", "Aset", "Template", "Brand"]);
  });
  test("each role sees only what it can open", () => {
    expect(labels({ ...admin, isAppAdmin: false })[1]).toEqual(["Pengaturan workspace"]);
    expect(labels({ ...admin, isAppAdmin: false, isWorkspaceAdmin: false })).toEqual([["Dashboard", "Konten", "Publikasi", "Aset"]]);
    expect(labels({ hasWorkspace: false, isWorkspaceAdmin: false, isAppAdmin: true, sourcesOn: false })).toEqual([["Admin aplikasi"]]);
  });
});

describe("where you are", () => {
  const settings = AREAS.find((area) => area.key === "workspace")!, app = AREAS.find((area) => area.key === "app")!;
  test("every settings page is a tab of its area and marks the area in the menu", () => {
    expect(settings.tabs.map((tab) => tab.label)).toEqual(["Akun publikasi", "Profil caption", "Sumber otomatis", "Link in bio", "Ukuran logo", "Anggota", "Token API"]);
    expect(app.tabs.map((tab) => tab.label)).toEqual(["Status sistem", "Antrian proses", "Workspace", "Pengguna", "Bank template", "Mesin render", "Pengaturan sistem"]);
    for (const area of AREAS) for (const tab of area.tabs) expect([tab.href, tabsAt(tab.href)?.key, activeHref(tab.href)]).toEqual([tab.href, area.key, area.tabs[0].href]);
  });
  test("a guide inside an area keeps it marked, without the tabs", () => {
    expect([activeHref("/publishing/mulai"), tabsAt("/publishing/mulai")]).toEqual(["/publishing", null]);
  });
  test("a page marks the link it belongs to", () => {
    expect(["/dashboard", "/content", "/content/cnt_1", "/posts", "/posts/new", "/assets", "/templates/pilih", "/templates/builder/x", "/brand/mulai", "/source-drafts"].map(activeHref))
      .toEqual(["/dashboard", "/content", "/content", "/posts", "/posts", "/assets", "/templates", "/templates", "/brand", "/source-drafts"]);
    // Ukuran logo is a setting, though its address starts with /templates; Buat konten has its own button.
    expect([activeHref("/templates/logo"), activeHref("/content/new"), activeHref("/akun")]).toEqual(["/publishing", "", ""]);
    expect(activeHref("/templates-lain")).toBe("");
  });
});
