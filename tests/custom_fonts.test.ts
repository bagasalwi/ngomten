import { describe, expect, test } from "bun:test";
import {
  EMPTY_BRAND, customFontFace, customFontFaces, customFontId, customFontKeyOfPath, customFontOptions, customFontStack, customFontStorageKey, fontStackOf,
  isCustomFontId, makeLayer, normalizeLayerDoc, parseCustomFontId, renderImageSlideHtml, sniffFontExt, validateBrandKit, validateEditorialStyleOverrides,
  DEFAULT_BRAND_KIT, type LayerDoc,
} from "../packages/template-engine/src";

// Font sendiri (0048): a workspace's uploaded face is a font choice like the built-in ones. Its id
// says where the file is, so every document that names it declares it, on the right origin.
const ID = customFontId("ws_mokultur", "0123456789abcdef0123", "woff2");
const RENDER_ORIGIN = "http://mokusocial-render.invalid";

describe("font id", () => {
  test("carries the workspace, the file's digest and its format", () => {
    expect(ID).toBe("wsf-ws_mokultur-0123456789abcdef-woff2");
    expect(parseCustomFontId(ID)).toEqual({ id: ID, workspaceId: "ws_mokultur", digest: "0123456789abcdef", ext: "woff2" });
    expect(customFontStorageKey(parseCustomFontId(ID)!)).toBe("fonts/ws_mokultur/0123456789abcdef.woff2");
    expect(customFontKeyOfPath("/fonts-cors/workspace/ws_mokultur/0123456789abcdef.woff2")).toBe("fonts/ws_mokultur/0123456789abcdef.woff2");
  });

  test("nothing else passes for one", () => {
    for (const bad of ["inter", "wsf-ws-0123456789abcdef-exe", "wsf-WS_X-0123456789abcdef-woff2", "wsf-ws_x-../../etc-woff2", `${ID}'}body{display:none}`, "", null, 7]) expect(isCustomFontId(bad)).toBe(false);
    for (const bad of ["/fonts-cors/workspace/ws_x/../secret.woff2", "/fonts-cors/workspace/ws_x/0123456789abcdef.exe", "/fonts-cors/workspace/0123456789abcdef.woff2", "/api/storage/fonts/ws_x/0123456789abcdef.woff2"]) expect(customFontKeyOfPath(bad)).toBeNull();
  });

  test("the first bytes say what a file is", () => {
    const bytes = (...head: number[]) => new Uint8Array([...head, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(sniffFontExt(bytes(0x77, 0x4f, 0x46, 0x32))).toBe("woff2");
    expect(sniffFontExt(bytes(0x77, 0x4f, 0x46, 0x46))).toBe("woff");
    expect(sniffFontExt(bytes(0x4f, 0x54, 0x54, 0x4f))).toBe("otf");
    expect(sniffFontExt(bytes(0, 1, 0, 0))).toBe("ttf");
    expect(sniffFontExt(bytes(0x89, 0x50, 0x4e, 0x47))).toBeNull(); // a PNG named .ttf
    expect(sniffFontExt(new Uint8Array([0x77, 0x4f]))).toBeNull();
  });
});

describe("in a document", () => {
  test("the face is declared for every weight, with Inter behind it", () => {
    expect(customFontStack(ID)).toBe(`'${ID}', Inter, Arial, Helvetica, sans-serif`);
    expect(fontStackOf(ID)).toBe(customFontStack(ID));
    expect(fontStackOf("georgia")).toContain("Georgia");
    expect(fontStackOf("nope")).toContain("Inter");
    expect(customFontFace(ID)).toBe(`@font-face{font-family:'${ID}';src:url(/fonts-cors/workspace/ws_mokultur/0123456789abcdef.woff2) format('woff2');font-weight:100 900;font-style:normal;font-display:block}`);
    expect(customFontFace("inter")).toBe("");
  });

  test("an editorial page that picks it for its title declares it once, on the preview's own origin", () => {
    const html = renderImageSlideHtml({ design: "classic", content: { title: "Judul" }, images: { primary: "/a.jpg" }, style: { headline: { fontFamily: ID } }, brand: EMPTY_BRAND });
    expect(html).toContain(`font-family:'${ID}'`);
    expect(html.split(customFontFace(ID)).length - 1).toBe(1);
    expect(customFontFaces(html)).toBe("");
  });

  test("a server render loads it from the render origin, like its other fonts", () => {
    const html = renderImageSlideHtml({ design: "classic", content: { title: "Judul" }, images: { primary: "/a.jpg" }, style: { headline: { fontFamily: ID } }, brand: EMPTY_BRAND, fontOrigin: RENDER_ORIGIN } as any);
    expect(html).toContain(`src:url(${RENDER_ORIGIN}/fonts-cors/workspace/ws_mokultur/0123456789abcdef.woff2) format('woff2')`);
    expect(html).not.toContain("src:url(/fonts-cors/workspace/");
  });

  test("a page that does not use one is exactly what it was", () => {
    const input = { design: "classic" as const, content: { title: "Judul" }, images: { primary: "/a.jpg" }, style: { headline: { fontFamily: "georgia" } }, brand: EMPTY_BRAND };
    const html = renderImageSlideHtml(input);
    expect(html).not.toContain("wsf-");
    expect(html).not.toContain("/fonts-cors/workspace/");
  });

  test("a builder design keeps the font on its text layer and declares it", () => {
    const doc: LayerDoc = { version: 1, format: "4:5", background: "#101010", layers: [makeLayer("text", { bind: "title", x: 40, y: 80, w: 1000, h: 300, size: 72, font: ID }, "title")] };
    const normal = normalizeLayerDoc(doc);
    expect("doc" in normal && normal.doc.layers[0].font).toBe(ID);
    const dropped = normalizeLayerDoc({ ...doc, layers: [{ ...doc.layers[0], font: "wsf-nope" }] });
    expect("doc" in dropped && dropped.doc.layers[0].font).toBe("inter");
    const html = renderImageSlideHtml({ design: "layers", slideType: "cover", content: { title: "Halo" }, images: {}, style: { layerDoc: doc }, brand: EMPTY_BRAND });
    expect(html).toContain(`'${ID}'`);
    expect(html).toContain(customFontFace(ID));
  });
});

describe("where a font is chosen", () => {
  test("style overrides and brand kits accept an uploaded face, and still refuse an unknown id", () => {
    expect(validateEditorialStyleOverrides({ headline: { fontFamily: ID } })).toBeNull();
    expect(validateEditorialStyleOverrides({ headline: { fontFamily: "comic-sans" } })).toContain("fontFamily");
    expect(validateBrandKit({ ...DEFAULT_BRAND_KIT, headlineFont: ID, bodyFont: ID })).toBeNull();
    expect(validateBrandKit({ ...DEFAULT_BRAND_KIT, headlineFont: "comic-sans" })).toBe("Font judul tidak didukung.");
  });

  test("the menu group lists the workspace's fonts by their names", () => {
    expect(customFontOptions([{ id: ID, name: "Gotham Bold" }, { id: "inter", name: "not a custom font" }])).toEqual([{ id: ID, label: "Gotham Bold", value: customFontStack(ID) }]);
    expect(customFontOptions(null)).toEqual([]);
  });
});
