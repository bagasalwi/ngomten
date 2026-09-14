import { expect, test } from "bun:test";
import * as templates from "../packages/template-engine/src";

test("new image template resolves by ID and supports an optional inset asset", () => {
  const template = templates.templateRegistry.get("tmpl_mokultur_spotlight_images");
  expect(template?.type).toBe("carousel");
  expect(template?.slideTypes?.cover.fields.some(f => f.key === "secondaryImage" && !f.required)).toBe(true);
});

test("reference compositions put Classic headline before photo and Spotlight after photo", () => {
  const layout = (templates as any).getEditorialLayout;
  expect(typeof layout).toBe("function");
  const white = layout("classic", false);
  const dark = layout("spotlight", false);
  expect(white.headline.y + white.headline.height).toBeLessThanOrEqual(white.media.y);
  expect(dark.headline.y).toBeGreaterThan(dark.media.y + dark.media.height);
});

test("collage expands primary media when no inset and stays distinct from Spotlight", () => {
  const layout = (templates as any).getEditorialLayout;
  expect(typeof layout).toBe("function");
  const collage = layout("culture-collage", true);
  const solo = layout("culture-collage", false);
  const spotlight = layout("pop-culture-spotlight", true);
  expect(solo.media.height).toBeGreaterThan(collage.media.height);
  expect(collage.media.x).toBeGreaterThan(spotlight.media.x);
  expect(collage.background).not.toBe(spotlight.background);
});

test("shared HTML uses branding, safe emphasis and only supplied inset", () => {
  const render = (templates as any).renderEditorialHtml;
  expect(typeof render).toBe("function");
  const input = { design: "spotlight", headline: '**Berita** *film* <script>x</script>', imageUrl: "/photo.png", logoUrl: "/logo.png" };
  const html = render(input);
  expect(html).toContain('<strong>Berita</strong>');
  expect(html).toContain('<em>film</em>');
  expect(html).not.toContain('<script>x</script>');
  expect(html).toContain('src="/logo.png"');
  expect(html).not.toContain('class="inset"');
  expect(render({ ...input, secondaryImageUrl: '/inset.png' })).toContain('class="inset"');
});
test("Reels filter composes the shared media window with bounded crop positions", () => {
  const filter = (templates as any).editorialVideoFilter;
  expect(typeof filter).toBe("function");
  const result = filter("culture-collage", true, -20, 200);
  expect(result).toContain("crop=880:850:(iw-ow)*0:(ih-oh)*1");
  expect(result).toContain("overlay=64:330");
  expect(result).toContain("[comp][1:v]overlay=0:0[out]");
});
test("new Reels outputs inherit selected layout while explicit saved configuration wins", () => {
  const defaults = (templates as any).editorialOutputDefaults;
  expect(typeof defaults).toBe("function");
  expect(defaults("culture-collage")).toMatchObject({ layoutStyle: "culture-collage", width: 1080, height: 1920 });
  expect(defaults("mokultur-spotlight-images")).toMatchObject({ imageMode: "carousel", variantId: "classic" });
  expect(defaults("mokultur-editorial-v1")).toEqual({});
});
