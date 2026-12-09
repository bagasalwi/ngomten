import { expect, test } from "bun:test";
import { siteNameFromUrl } from "../packages/shared/src/site-name";
import { buildImageOutputInput, withSourceCredit } from "../apps/web/src/lib/server/output-plan";

test("a website's name from its article URL, without www or .com", () => {
  expect(siteNameFromUrl("https://variety.com/2026/film/news/x-123/")).toBe("Variety");
  expect(siteNameFromUrl("https://inet.detik.com/games-news/d-1/x")).toBe("Detik");
  expect(siteNameFromUrl("https://www.bbc.co.uk/news/articles/x")).toBe("BBC");
  expect(siteNameFromUrl("https://www.ign.com/articles/x")).toBe("IGN");
  expect(siteNameFromUrl("https://gamebrott.com/x")).toBe("Gamebrott");
  expect(siteNameFromUrl("https://www.videogameschronicle.com/news/x")).toBe("VGC");
  expect(siteNameFromUrl("https://www.pcgamer.com/games/x")).toBe("PC Gamer");
  expect(siteNameFromUrl("https://honeysanime.com/x")).toBe("Honey's Anime");
  expect(siteNameFromUrl("https://news.xbox.com/en-us/x")).toBe("Xbox Wire");
  expect(siteNameFromUrl("https://gizmologi.id/x")).toBe("Gizmologi");
  expect(siteNameFromUrl("https://m.kompas.com/x")).toBe("Kompas");
  for (const bad of ["", "bukan url", null, "http://192.168.1.1/x"]) expect(siteNameFromUrl(bad)).toBe("");
});

test("new pages credit the article's site unless they already have a source", () => {
  const input = buildImageOutputInput({ contentId: "c", imageMode: "carousel", imageTemplateId: "tmpl_bincang_carousel_foto", sourceAssetIds: [], title: "Judul", summary: "" });
  const credited = withSourceCredit(input, "Variety");
  expect(credited.initialSlides!.map((slide) => slide.content.source)).toEqual(["Variety", "Variety", "Variety", "Variety", "Variety"]);
  expect(withSourceCredit({ ...input, initialSlides: [{ templateSlideType: "cover", content: { source: "© Studio" } }] }, "Variety").initialSlides![0].content.source).toBe("© Studio");
  expect(withSourceCredit(input, undefined)).toBe(input);
});

test("article links for Bedah: web pages, not posts or videos", async () => {
  const { articleLink } = await import("../packages/shared/src/site-name");
  const { cleanArticleTitle } = await import("../apps/worker/src/bedah");
  const { defaultOutputPlan } = await import("../apps/web/src/lib/output-formats");
  expect(articleLink("https://mokultur.com/article/1216/review-film-resident-evil-2026#komentar")).toBe("https://mokultur.com/article/1216/review-film-resident-evil-2026");
  for (const bad of ["https://x.com/a/status/1", "https://www.tiktok.com/@a/video/1", "https://www.instagram.com/p/x/", "https://youtu.be/abc", "ftp://x.com/a", "bukan link", "http://localhost/a", 5]) expect(articleLink(bad)).toBeNull();
  expect(cleanArticleTitle("EA shuts down BioWare - Dexerto", "Dexerto")).toBe("EA shuts down BioWare");
  expect(cleanArticleTitle("Review Film Resident Evil 2026, Tanpa Leon", "Mokultur")).toBe("Review Film Resident Evil 2026, Tanpa Leon");
  expect(defaultOutputPlan("article")).toEqual([{ format: "carousel", templateId: "tmpl_classic_white_images" }]);
});
