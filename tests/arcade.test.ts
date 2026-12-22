import { describe, expect, test } from "bun:test";
import {
  ARCADE_RUBRIKS, ARCADE_TEMPLATES, arcadeTextDefaults, getBuiltInTemplateDefaults, imageDesignForTemplate, normalizeBrand, pixelIconPath,
  renderImageSlideHtml, templateRegistry, validateEditorialStyleOverrides,
} from "../packages/template-engine/src";

const style = () => { const d = getBuiltInTemplateDefaults("tmpl_arcade_berita") as any; return { ...d, ...(d.editorialStyle || {}) }; };
const render = (content: Record<string, any>, extra: Record<string, any> = {}, input: Record<string, any> = {}) =>
  renderImageSlideHtml({ design: "arcade", slideType: "cover", content, images: { primary: "/foto.jpg" }, logoUrl: "/logo.png", style: { ...style(), ...extra }, ...input } as any);

describe("Arcade templates", () => {
  test("Berita is a 3:4 single image: a game's dialog box", () => {
    expect(ARCADE_TEMPLATES.map((t) => [t.id, t.layout])).toEqual([["tmpl_arcade_berita", "dialog"]]);
    expect(imageDesignForTemplate("tmpl_arcade_berita")).toBe("arcade");
    expect(templateRegistry.get("arcade-berita")?.dimensions).toEqual({ width: 1080, height: 1440 });
    const html = render({ title: "Trilogi remake", subtitle: "Judul Game", badge: "Acara 2026", source: "© Pemilik" });
    expect(html).toContain('data-design="arcade"');
    expect(html).toContain("font-family:'Jersey 10'");
    expect(html).toMatch(/class="nama sm summary">Judul Game</);
    expect(html).toContain(">Acara 2026<");
    expect(html).toContain(">© Pemilik<");
    expect(html).not.toContain("data:image/");
    // No name, no label.
    expect(render({ title: "x" })).not.toContain('class="nama');
  });

  test("the title shrinks in steps of the pixel face", () => {
    // 168 → 130.67 → 112 → 93.33 → 74.67 → 56: whole multiples of 18.67 px.
    expect(render({ title: "x" })).toContain('data-steps="1,.7778,.6667,.5556,.4444,.3333"');
  });

  test("the logo is the workspace's own Arcade logo, else its main logo", () => {
    const own = normalizeBrand({ primaryLogoUrl: "/api/storage/branding/ws_a/logo.png", arcadeLogoUrl: "/api/storage/branding/ws_a/arcade.svg" }, "Kabarin");
    expect(render({ title: "x" }, {}, { brand: own })).toContain('class="logo logo--arcade" src="/api/storage/branding/ws_a/arcade.svg"');
    expect(render({ title: "x" })).toContain('class="logo" src="/logo.png"');
    expect(render({ title: "x" }, {}, { logoUrl: "" })).not.toContain('class="logo');
    expect(render({ title: "x" }, { logoVisible: false }, { brand: own })).not.toContain('class="logo');
  });

  test("each rubrik has its icon and tile colour", () => {
    for (const rubrik of Object.values(ARCADE_RUBRIKS)) {
      expect(rubrik.icon.length).toBe(8);
      expect(rubrik.icon.every((row) => /^[.#]{8}$/.test(row))).toBe(true);
    }
    expect(pixelIconPath(["#.", ".#"])).toBe("M0 0h1v1h-1zM1 1h1v1h-1z");
    expect(render({ title: "x" }, { arRubrik: "hottake" })).toContain("background:#FF8A3D");
    expect(render({ title: "x" }, { arRubrikName: "Kabar" })).toContain(">Kabar</span>");
  });

  test("checks its page style and starts the editor from the design's own type", () => {
    expect(validateEditorialStyleOverrides({ arLayout: "dialog", arRubrik: "rilis", headline: { fontFamily: "jersey-10" } } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ arRubrik: "gosip" } as any)).toBe("Rubrik Arcade tidak dikenal.");
    expect(arcadeTextDefaults({}).headline).toMatchObject({ fontFamily: "jersey-10", fontWeight: 400 });
  });
});
