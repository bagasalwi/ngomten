import { beforeAll, describe, expect, test } from "bun:test";
import {
  DEFAULT_BRAND_KIT, DEFAULT_SETUP_STYLE, EMPTY_BRAND, SETUP_FONT_PAIRS, SETUP_PALETTES,
  brandKitFromSetup, contrastRatio, matchingFontPair, matchingPalette, normalizeBrand, paletteFromLogoPixels, readableOn,
  setupStyleFrom, setupStyleWarnings, validateBrandKit, validateSetupStyle,
  type BrandKit, type SetupStyle,
} from "../packages/template-engine/src";
import { useFakeDb } from "./helpers/fake-db";

useFakeDb(() => []);

describe("Siapkan workspace: palettes and fonts", () => {
  test("every ready palette and font pair makes a valid default brand kit", () => {
    for (const palette of SETUP_PALETTES) {
      for (const pair of SETUP_FONT_PAIRS) {
        const style: SetupStyle = { ...palette.colors, headlineFont: pair.headline, bodyFont: pair.body };
        expect(validateSetupStyle(style)).toBeNull();
        expect(validateBrandKit(brandKitFromSetup(style))).toBeNull();
      }
    }
  });

  test("the ready palettes keep the headline readable on their background", () => {
    for (const palette of SETUP_PALETTES) {
      expect(contrastRatio(palette.colors.ink, palette.colors.background)).toBeGreaterThanOrEqual(7);
      expect(setupStyleWarnings(palette.colors)).toEqual([]);
    }
  });

  test("Bawaan with Netral is exactly the default brand kit (the templates' own look)", () => {
    expect(matchingPalette(DEFAULT_SETUP_STYLE)).toBe("bawaan");
    expect(matchingFontPair(DEFAULT_SETUP_STYLE)).toBe("netral");
    expect(brandKitFromSetup(DEFAULT_SETUP_STYLE)).toEqual(DEFAULT_BRAND_KIT);
  });

  test("a new palette gives readable supporting and badge texts", () => {
    const kit = brandKitFromSetup({ ...SETUP_PALETTES.find((palette) => palette.id === "malam")!.colors, headlineFont: "archivo", bodyFont: "inter" });
    expect(kit.categoryText).toBe(readableOn("#FACC15"));
    expect(kit.categoryText).toBe("#000000");
    expect(contrastRatio(kit.mutedText, kit.background)).toBeGreaterThan(4.5);
    expect(kit.headlineFont).toBe("archivo");
  });

  test("an existing default kit keeps its logo, footer and corners; only colours and fonts change", () => {
    const base: BrandKit = {
      ...DEFAULT_BRAND_KIT, categoryRadius: 20, mutedText: "#123456", categoryText: "#222222",
      logo: { variant: "mokultur", scale: 1.2, position: "center" }, footer: { type: "text", text: "@media" },
    };
    const kit = brandKitFromSetup({ ...DEFAULT_SETUP_STYLE, accent: "#FF0000", headlineFont: "georgia" }, base);
    expect(kit.logo).toEqual(base.logo);
    expect(kit.footer).toEqual(base.footer);
    expect(kit.categoryRadius).toBe(20);
    // Background, ink and highlight unchanged: the kit's own text colours stay.
    expect(kit.mutedText).toBe("#123456");
    expect(kit.categoryText).toBe("#222222");
    expect(kit.accent).toBe("#FF0000");
    expect(kit.headlineFont).toBe("georgia");
  });

  test("warns when the headline disappears into the background", () => {
    expect(setupStyleWarnings({ background: "#FFFFFF", ink: "#EEEEEE", highlight: "#F1FF32" })[0]).toContain("Judul sulit dibaca");
    expect(setupStyleWarnings({ background: "#FFFFFF", ink: "#000000", highlight: "#FAFAFA" })[0]).toContain("badge kategori");
  });

  test("rejects colours that are not six-digit hex and fonts it does not know", () => {
    expect(validateSetupStyle({ ...DEFAULT_SETUP_STYLE, accent: "red" })).toContain("Warna aksen");
    expect(validateSetupStyle({ ...DEFAULT_SETUP_STYLE, headlineFont: "comic-sans" })).toBe("Font judul tidak didukung.");
    expect(validateSetupStyle({ ...DEFAULT_SETUP_STYLE, bodyFont: "wsf-ws_demo-0123456789abcdef-woff2" })).toBeNull();
    expect(validateSetupStyle(null)).not.toBeNull();
  });
});

describe("Siapkan workspace: starting from what is saved", () => {
  test("brand colours win over the kit's; fonts and background come from the kit", () => {
    const brand = normalizeBrand({ accent: "#ad171c", highlight: "#f1ff32" }, "Media");
    const kit: BrandKit = { ...DEFAULT_BRAND_KIT, accent: "#111111", background: "#FAF4E3", headlineFont: "archivo", bodyFont: "nunito-sans" };
    expect(setupStyleFrom(brand, kit)).toEqual({ background: "#FAF4E3", ink: "#000000", accent: "#AD171C", highlight: "#F1FF32", headlineFont: "archivo", bodyFont: "nunito-sans" });
  });

  test("an empty workspace starts from Bawaan and Netral", () => {
    expect(setupStyleFrom(EMPTY_BRAND, null)).toEqual(DEFAULT_SETUP_STYLE);
  });
});

describe("Siapkan workspace: colours from a logo", () => {
  const fill = (rgb: [number, number, number], count: number) => Array.from({ length: count }, () => rgb);

  test("the most common vivid colour is the highlight, a second hue the accent, the darkest the ink", () => {
    const pixels = [...fill([255, 122, 69], 500), ...fill([29, 78, 216], 200), ...fill([20, 20, 30], 300), ...fill([250, 250, 250], 50)];
    const palette = paletteFromLogoPixels(pixels)!;
    expect(palette.highlight).toBe("#FF7A45");
    expect(palette.accent).toBe("#1D4ED8");
    expect(palette.ink).toBe("#14141E");
    expect(palette.background).toBe("#FFFFFF");
  });

  test("one vivid colour: the accent is a shade dark enough to read on white", () => {
    const palette = paletteFromLogoPixels([...fill([255, 210, 0], 800), ...fill([0, 0, 0], 100)])!;
    expect(palette.highlight).toBe("#FFD200");
    expect(contrastRatio(palette.accent, "#FFFFFF")).toBeGreaterThanOrEqual(3);
  });

  test("a black and white logo has no palette of its own", () => {
    expect(paletteFromLogoPixels([...fill([0, 0, 0], 500), ...fill([255, 255, 255], 500), ...fill([128, 128, 128], 100)])).toBeNull();
    expect(paletteFromLogoPixels([])).toBeNull();
  });
});

describe("Siapkan workspace: saving", () => {
  let lib: typeof import("../apps/web/src/lib/server/workspace-setup");
  beforeAll(async () => { lib = await import("../apps/web/src/lib/server/workspace-setup"); });

  function stores(initial: { brand?: Record<string, string>; kits?: any[] } = {}) {
    const state = { name: "", brand: initial.brand ?? {}, kits: new Map<string, any>((initial.kits ?? []).map((kit) => [kit.id, kit])), renamed: [] as string[] };
    return {
      state,
      stores: {
        async loadBrand() { return normalizeBrand(state.brand, "Workspace saya"); },
        async saveBrand(stored: Record<string, string>) { state.brand = stored; },
        async rename(name: string) { state.renamed.push(name); },
        kits: {
          async list() { return [...state.kits.values()]; },
          async get(id: string) { return state.kits.get(id) ?? null; },
          async insert(row: any) { state.kits.set(row.id, row); },
          async update(id: string, patch: any) { state.kits.set(id, { ...state.kits.get(id), ...patch }); },
          async clearDefault(keepId: string) { for (const [id, row] of state.kits) if (id !== keepId) state.kits.set(id, { ...row, isDefault: false }); },
          async remove(id: string) { state.kits.delete(id); },
        },
      },
    };
  }
  const context = (canRename: boolean) => ({
    workspaceName: "Workspace saya", canRename, userId: "usr_1",
    validateName: (value: unknown) => (typeof value === "string" && value.trim() ? null : "Nama workspace wajib diisi."),
  });
  const style = { ...SETUP_PALETTES[2].colors, headlineFont: "archivo", bodyFont: "inter" };

  test("first run: renames, saves the identity and colours, and makes a default kit", async () => {
    const { state, stores: s } = stores();
    const result = await lib.saveWorkspaceSetup({
      name: "Kabar Kota", style,
      brand: { primaryLogoUrl: "/api/storage/branding/logo.png", instagram: "@kabarkota", watermark: "NOT FROM THE WIZARD" },
    }, context(true), s);
    expect(result.status).toBe(200);
    expect(state.renamed).toEqual(["Kabar Kota"]);
    expect(state.brand).toMatchObject({ primaryLogoUrl: "/api/storage/branding/logo.png", instagram: "@kabarkota", accent: "#E8590C", ink: "#2B1B12", highlight: "#FFD166", watermark: "" });
    const kits = [...state.kits.values()];
    expect(kits).toHaveLength(1);
    expect(kits[0]).toMatchObject({ name: "Gaya Kabar Kota", isDefault: true });
    expect(kits[0].config.headlineFont).toBe("archivo");
    expect(result.brand?.name).toBe("Kabar Kota");
  });

  test("again: the existing default kit is updated, its name and logo setting kept; brand texts stay", async () => {
    const { state, stores: s } = stores({
      brand: { watermark: "KABAR", instagram: "@lama" },
      kits: [{ id: "bk_1", name: "Rumah", isDefault: true, config: { ...DEFAULT_BRAND_KIT, logo: { variant: "custom", customUrl: "/api/storage/branding/x.png" } } }, { id: "bk_2", name: "Lain", isDefault: false, config: DEFAULT_BRAND_KIT }],
    });
    const result = await lib.saveWorkspaceSetup({ style, brand: { instagram: "@baru" } }, context(false), s);
    expect(result.status).toBe(200);
    expect(state.renamed).toEqual([]);
    expect(state.kits.size).toBe(2);
    expect(state.kits.get("bk_1")).toMatchObject({ name: "Rumah", isDefault: true });
    expect(state.kits.get("bk_1").config.logo).toEqual({ variant: "custom", customUrl: "/api/storage/branding/x.png" });
    expect(state.kits.get("bk_1").config.background).toBe("#FFF7ED");
    expect(state.brand).toMatchObject({ watermark: "KABAR", instagram: "@baru" });
  });

  test("only the App Admin renames; the same name is fine for a workspace admin", async () => {
    const { state, stores: s } = stores();
    expect((await lib.saveWorkspaceSetup({ name: "Lain", style }, context(false), s)).status).toBe(403);
    expect(state.kits.size).toBe(0);
    expect((await lib.saveWorkspaceSetup({ name: "Workspace saya", style }, context(false), s)).status).toBe(200);
  });

  test("nothing is written when a part is invalid", async () => {
    const { state, stores: s } = stores();
    expect((await lib.saveWorkspaceSetup({ style: { ...style, ink: "black" } }, context(true), s)).status).toBe(400);
    expect((await lib.saveWorkspaceSetup({ style, brand: { primaryLogoUrl: "https://example.com/logo.png" } }, context(true), s)).status).toBe(400);
    expect((await lib.saveWorkspaceSetup({ name: " ", style }, context(true), s)).status).toBe(400);
    expect(state.kits.size).toBe(0);
    expect(state.brand).toEqual({});
    expect(state.renamed).toEqual([]);
  });
});
