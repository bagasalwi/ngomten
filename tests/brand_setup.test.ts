import { beforeAll, describe, expect, test } from "bun:test";
import {
  DEFAULT_BRAND_KIT, DEFAULT_SETUP_STYLE, EMPTY_BRAND, SETUP_FONT_PAIRS, SETUP_PALETTES,
  NEW_IMAGE_KIT_DESIGNS, brandKitForNewImage, brandKitFromSetup, contrastRatio, getBuiltInTemplateDefaults, matchingFontPair, normalizeBrandKit, matchingPalette, normalizeBrand, paletteFromLogoPixels, readableOn,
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
    const state = { name: "", brand: initial.brand ?? {}, kits: new Map<string, any>((initial.kits ?? []).map((kit) => [kit.id, kit])), renamed: [] as string[], templates: null as string[] | null, caption: null as any };
    return {
      state,
      stores: {
        async loadBrand() { return normalizeBrand(state.brand, "Workspace saya"); },
        async saveBrand(stored: Record<string, string>) { state.brand = stored; },
        async rename(name: string) { state.renamed.push(name); },
        async setTemplates(enabled: string[]) { state.templates = enabled; },
        async saveCaption(voice: any) { state.caption = voice; },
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
      brand: { primaryLogoUrl: "/api/storage/branding/logo.png", instagram: "@kabarkota", byline: "NOT FROM THE WIZARD" },
    }, context(true), s);
    expect(result.status).toBe(200);
    expect(state.renamed).toEqual(["Kabar Kota"]);
    expect(state.brand).toMatchObject({ primaryLogoUrl: "/api/storage/branding/logo.png", instagram: "@kabarkota", accent: "#E8590C", ink: "#2B1B12", highlight: "#FFD166", byline: "" });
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
    expect((await lib.saveWorkspaceSetup({ style, newImages: "ya" }, context(true), s)).status).toBe(400);
    expect(state.kits.size).toBe(0);
    expect(state.brand).toEqual({});
    expect(state.renamed).toEqual([]);
  });

  test("Pakai juga untuk gambar baru: saved on the kit; left out, the kit keeps what it had", async () => {
    const { state, stores: s } = stores({ kits: [{ id: "bk_1", name: "Rumah", isDefault: true, config: DEFAULT_BRAND_KIT }] });
    await lib.saveWorkspaceSetup({ style }, context(false), s);
    expect(state.kits.get("bk_1").config.newImages).toBeUndefined();
    await lib.saveWorkspaceSetup({ style, newImages: true }, context(false), s);
    expect(state.kits.get("bk_1").config.newImages).toBe(true);
    await lib.saveWorkspaceSetup({ style }, context(false), s);
    expect(state.kits.get("bk_1").config.newImages).toBe(true);
    await lib.saveWorkspaceSetup({ style, newImages: false }, context(false), s);
    expect(state.kits.get("bk_1").config.newImages).toBeUndefined();
  });

  test("category, watermark and the dark-background logos are saved with the identity", async () => {
    const { state, stores: s } = stores();
    const result = await lib.saveWorkspaceSetup({ style, brand: {
      category: "Info Kota", watermark: "KABAR", primaryLogoUrl: "/api/storage/branding/ws/logo.png", primaryLogoDarkUrl: "/api/storage/branding/ws/logo-dark.png",
    } }, context(false), s);
    expect(result.status).toBe(200);
    expect(state.brand).toMatchObject({ category: "Info Kota", watermark: "KABAR", primaryLogoDarkUrl: "/api/storage/branding/ws/logo-dark.png", secondaryLogoDarkUrl: "" });
    expect((await lib.saveWorkspaceSetup({ style, brand: { primaryLogoDarkUrl: "https://example.com/x.png" } }, context(false), s)).status).toBe(400);
  });

  test("designs: only the offered ones, Classic White always on; left out, nothing changes", async () => {
    const { state, stores: s } = stores();
    await lib.saveWorkspaceSetup({ style }, context(false), s);
    expect(state.templates).toBeNull();
    expect((await lib.saveWorkspaceSetup({ style, templates: ["tmpl_bincang_kabar"] }, context(false), s)).status).toBe(400);
    expect((await lib.saveWorkspaceSetup({ style, templates: "tmpl_reels_card" }, context(false), s)).status).toBe(400);
    expect(state.templates).toBeNull();
    await lib.saveWorkspaceSetup({ style, templates: ["tmpl_reels_card", "tmpl_reels_card"] }, context(false), s);
    expect([...(state.templates ?? [])].sort()).toEqual(["tmpl_classic_white_images", "tmpl_classic_white_reels", "tmpl_reels_card"]);
  });

  test("caption: checked before anything is written, then handed to the caption store", async () => {
    const { state, stores: s } = stores();
    const voice = { tone: "formal", address: "anda", hashtags: ["#kabarkota"], closing: "Sumber: rilis resmi.", language: "id", example: "" };
    expect((await lib.saveWorkspaceSetup({ style, caption: { ...voice, tone: "lucu" } }, context(false), s)).status).toBe(400);
    expect((await lib.saveWorkspaceSetup({ style, caption: { ...voice, hashtags: ["kabar kota"] } }, context(false), s)).status).toBe(400);
    expect((await lib.saveWorkspaceSetup({ style, caption: { ...voice, language: "xx" } }, context(false), s)).status).toBe(400);
    expect(state.kits.size).toBe(0);
    expect(state.caption).toBeNull();
    expect((await lib.saveWorkspaceSetup({ style, caption: voice }, context(false), s)).status).toBe(200);
    expect(state.caption).toEqual(voice);
    expect((await lib.saveWorkspaceSetup({ style, caption: { ...voice, tone: null, hashtags: null } }, context(false), s)).status).toBe(200);
  });
});

describe("Default kit on new images (Pakai juga untuk gambar baru)", () => {
  const kitOf = (paletteId: string, headlineFont = "archivo", bodyFont = "inter") =>
    brandKitFromSetup({ ...SETUP_PALETTES.find((palette) => palette.id === paletteId)!.colors, headlineFont, bodyFont });
  const styleOf = (templateId: string) => (getBuiltInTemplateDefaults(templateId).editorialStyle || {}) as Record<string, any>;

  test("the flag is kept only when on, and only as a boolean", () => {
    expect(normalizeBrandKit({ ...DEFAULT_BRAND_KIT, newImages: true }).newImages).toBe(true);
    expect("newImages" in normalizeBrandKit({ ...DEFAULT_BRAND_KIT, newImages: false })).toBe(false);
    expect(validateBrandKit({ ...DEFAULT_BRAND_KIT, newImages: "ya" })).toBe("Pilihan gambar baru tidak valid.");
  });

  test("designs with a look of their own are left alone", () => {
    const kit = kitOf("malam");
    for (const design of ["quote-card", "tweet-card", "ranking-list", "bincang", "stiker", "clean", "cahaya", "arcade", "layers", undefined]) {
      expect(brandKitForNewImage({}, kit, design)).toBeNull();
    }
    expect(NEW_IMAGE_KIT_DESIGNS).toContain("classic");
  });

  test("a light design under a light kit takes the colours and fonts; logo, footer and corners stay", () => {
    const base = { ...styleOf("tmpl_notes_images"), logoScale: 1.2, footerType: "text", mediaRadius: 12 };
    const next = brandKitForNewImage(base, kitOf("senja", "georgia", "nunito-sans"), "notes")!;
    expect(next.backgroundColor).toBe("#FFF7ED");
    expect(next.headline).toMatchObject({ color: "#2B1B12", fontFamily: "georgia", emphasisColor: "#E8590C" });
    expect(next.summary).toMatchObject({ fontFamily: "nunito-sans" });
    expect(next.category).toMatchObject({ backgroundColor: "#FFD166", fontFamily: "nunito-sans" });
    expect(next.category.backgroundRadius).toBe(base.category?.backgroundRadius);
    expect([next.logoScale, next.footerType, next.mediaRadius]).toEqual([1.2, "text", 12]);
    // Keys the template set that the kit does not touch stay (Notes' headline size, for one).
    for (const [key, value] of Object.entries(base.headline || {})) if (!["color", "fontFamily", "emphasisColor"].includes(key)) expect(next.headline[key]).toEqual(value);
  });

  test("a dark design under a light kit stays dark and readable: fonts and badge only", () => {
    const base = styleOf("tmpl_cinema_images");
    const next = brandKitForNewImage(base, DEFAULT_BRAND_KIT, "cinema")!;
    expect(next.backgroundColor).toBe(base.backgroundColor);
    expect(next.headline.color).toBe(base.headline?.color);
    expect(next.headline.emphasisColor).toBe(base.headline?.emphasisColor);
    expect(next.headline.fontFamily).toBe("inter");
    expect(next.category).toMatchObject({ backgroundColor: DEFAULT_BRAND_KIT.categoryBackground, color: DEFAULT_BRAND_KIT.categoryText });
  });

  test("a light design under a dark kit stays light; a dark design under a dark kit takes it whole", () => {
    const kit = kitOf("malam");
    const classic = brandKitForNewImage(styleOf("tmpl_classic_white_images"), kit, "classic")!;
    expect(classic.backgroundColor).toBeUndefined();
    expect(classic.headline).toEqual({ fontFamily: "archivo" });
    expect(classic.category).toMatchObject({ backgroundColor: "#FACC15" });
    expect(brandKitForNewImage(styleOf("tmpl_single_image"), kit, "single-image")).toMatchObject({ backgroundColor: "#0F172A", headline: { color: "#F8FAFC" }, byline: { fontFamily: "inter" } });
  });
});
