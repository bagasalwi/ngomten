import { describe, expect, test } from "bun:test";
import {
  ARCADE_PAGES, ARCADE_TEMPLATES, CAHAYA_TEMPLATES, EMPTY_BRAND, MASCOT_POSES, cahayaPagesFor, familyPageEditor, familyTemplate, pageContext, renderImageSlideHtml, resolveTemplateConfig,
} from "../packages/template-engine/src/index";

// The editor shows a field for everything a page draws, and nothing it does not draw: each label is
// checked against the rendered page.
type Page = { name: string; id: string; slideType: string; style: Record<string, any> };
const pages: Page[] = [...CAHAYA_TEMPLATES, ...ARCADE_TEMPLATES].flatMap((template) => {
  const style = resolveTemplateConfig(template.slug, template.dimensions).editorialStyle;
  const page = (slideType: string, extra: Record<string, any> = {}): Page => ({ name: `${template.layout} ${slideType} ${Object.values(extra).join("")}`.trim(), id: template.id, slideType, style: { ...style, ...extra } });
  if (template.modes[0] === "single") return [page("cover")];
  const arranged = template.layout === "stage" ? ARCADE_PAGES.map(({ id }) => page("textImage", { arPage: id })) : cahayaPagesFor(template.layout as any).map(({ id }) => page("textImage", { chPage: id }));
  return [page("cover"), ...(arranged.length ? arranged : [page("textImage")]), page("closing")];
});
const brand = { ...EMPTY_BRAND, name: "Contoh", ...Object.fromEntries(MASCOT_POSES.map(({ id, key }) => [key, `/api/storage/branding/pose-${id}.png`])) } as any;
const TITLE = { cover: "title", textImage: "heading", closing: "cta" } as Record<string, string>;
const SECOND = { cover: "subtitle", textImage: "body", closing: "handle" } as Record<string, string>;
const draw = (page: Page, content: Record<string, any>, images: Record<string, string> = { primary: "/a.jpg", secondary: "/b.jpg" }, imageSlots = false) => {
  const template = familyTemplate(page.id)!;
  const slides = [{ templateSlideType: "cover", content: {} }, { templateSlideType: "textImage", content: {} }, { templateSlideType: page.slideType, content, styleOverrides: page.style }];
  const at = page.slideType === "cover" ? 0 : 2;
  if (at === 0) slides[0] = slides[2];
  const { content: own, ...place } = pageContext(template.design, slides, at, page.style);
  return renderImageSlideHtml({ design: template.design, slideType: page.slideType, content: own, images, brand, style: page.style, slideNumber: at + 1, slideCount: 3, slideId: "s", imageSlots, ...place });
};
/** Every page that fails, by name, so one run shows them all. */
const mismatches = (check: (page: Page, same: (what: string, shown: unknown, drawn: unknown) => void) => void) => {
  const wrong: string[] = [];
  for (const page of pages) check(page, (what, shown, drawn) => { if (shown !== drawn) wrong.push(`${page.id} ${page.name}: ${what} editor ${shown}, halaman ${drawn}`); });
  return wrong;
};
const editor = (page: Page) => familyPageEditor(familyTemplate(page.id)!, page.slideType, page.style);

describe("the editor's fields for a Cahaya or Arcade page", () => {
  test("every page has a title and both catalogues are covered", () => {
    expect(pages.length).toBeGreaterThan(35);
    for (const page of pages) expect([page.name, editor(page).fields.title.length > 2]).toEqual([page.name, true]);
  });
  test("a text field shows exactly when the page draws its text", () => {
    expect(mismatches((page, same) => {
      const { fields } = editor(page);
      const drawn = (key: string, text = "QZTEKSX") => draw(page, { [TITLE[page.slideType]]: "Judul", [key]: text }).includes(text);
      same("teks kedua", Boolean(fields.subtitle), drawn(SECOND[page.slideType]));
      same("badge", Boolean(fields.badge), drawn("badge"));
      same("sumber", Boolean(fields.source), drawn("source"));
      same("angka", Boolean(fields.number), draw(page, { nkNumber: "37" }) !== draw(page, {}));
      same("ekstra", Boolean(fields.extra), drawn("nkExtra"));
    })).toEqual([]);
  });
  test("rows show where the page draws them, with a value only where it reads one", () => {
    expect(mismatches((page, same) => {
      const { rows } = editor(page);
      const stats = Array.from({ length: 10 }, (_, i) => ({ value: i % 2 ? "-" : "75", label: `QZBARIS${i}` }));
      const html = (list: unknown) => draw(page, { stats: list, secondaryImage: "b", nkNumber: "8" });
      same("jumlah baris", rows?.max || 0, (html(stats).match(/QZBARIS\d/g) || []).length);
      same("nilai baris", Boolean(rows?.value), html(stats) !== html(stats.map((row) => ({ ...row, value: "" }))));
    })).toEqual([]);
  });
  test("the mascot's choice names the pose the page draws by itself", () => {
    expect(mismatches((page, same) => same("pose", editor(page).pose, /pose-([a-z]+)\.png/.exec(draw(page, { [TITLE[page.slideType]]: "Judul" }))?.[1] || null))).toEqual([]);
  });
  test("each photo's frame has the size the page draws it at", () => {
    expect(mismatches((page, same) => {
      const html = draw(page, {}, {}, true), { photos } = editor(page);
      const boxes = [...html.matchAll(/<div class="[^"]*photo[^"]*"[^>]*data-slot="[^"]*?([a-zA-Z]+)"[^>]*>/g)];
      same("jumlah foto", photos.length, new Set(boxes.map((box) => box[1])).size);
      for (const photo of photos) {
        const tag = boxes.find((box) => box[1] === photo.key)?.[0] || "";
        const size = (name: string) => Number(new RegExp(`[;"]${name}:([\\d.]+)cqw`).exec(tag)?.[1]);
        const drawn = (size("width") || 100) / size("height");
        if (size("height")) same(`foto ${photo.key}`, Math.abs(photo.aspect - drawn) < 0.02 ? drawn : photo.aspect, drawn);
      }
    })).toEqual([]);
  });
  test("a Panorama's right page has no photo of its own", () => {
    const page = pages.find((entry) => entry.name === "panorama textImage teks")!;
    const at = (part: "kiri" | "kanan" | "utuh") => familyPageEditor(familyTemplate(page.id)!, "textImage", page.style, part).photos;
    expect(at("kanan")).toEqual([]);
    expect(at("kiri")[0].aspect).toBeCloseTo(1.5, 2);
    expect(at("utuh")[0].aspect).toBeCloseTo(0.75, 2);
  });
  test("carousel pages offer their arrangements, a list and a cover none", () => {
    const options = (name: string) => { const found = editor(pages.find((page) => page.name === name)!).pages; return found && { key: found.key, value: found.value, ids: found.options.map((option) => option.id) }; };
    expect(options("kyc textImage atas")).toEqual({ key: "chPage", value: "atas", ids: ["bawah", "atas", "angka"] });
    expect(options("panorama textImage kisi")).toEqual({ key: "chPage", value: "kisi", ids: ["teks", "tanggal", "kisi", "linimasa"] });
    expect(options("stage textImage data")).toEqual({ key: "arPage", value: "data", ids: ["level", "data"] });
    for (const name of ["kyc cover", "kyc closing", "berita cover"]) expect(options(name)).toBeNull();
    expect(editor(pages.find((page) => page.id === "tmpl_cahaya_daftar" && page.slideType === "textImage")!).pages).toBeNull();
  });
});
