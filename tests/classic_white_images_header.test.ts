import { describe, expect, test } from "bun:test";
import { renderImageSlideHtml, resolveEditorialStyles, validateEditorialStyleOverrides } from "../packages/template-engine/src";

// Classic White (Images) after the Mokultur reference: both logos, carousel icon, regular headline
// text around the **marked** words, 24 px media corners.
const render = (title: string, style: Record<string, any> = {}) => renderImageSlideHtml({
  design: "classic", slideType: "cover",
  content: { badge: "Event, Jakarta Webtoon Festival 2026", title, image: "img", source: "" },
  images: { primary: "/img.png" },
  logoUrl: "/logos/logo-mokultur.png", logoAltUrl: "/logos/logo-ngobrolin.png", footerUrl: "/logos/footer-mokultur.png",
  style: { variantId: "classic", imageMode: "carousel", ...style },
});
const headerLogos = (html: string) => (html.match(/<div class="header-logo logo"[^>]*>(.*?)<\/div>/)?.[1].match(/<img /g) || []).length;
const headlineWeight = (html: string) => Number(html.match(/\.headline\{width:100%;[^}]*font-weight:(\d+)/)?.[1]);

describe("Classic White images header and headline", () => {
  test("both brand logos by default, one when picked, none when hidden", () => {
    expect(headerLogos(render("Judul"))).toBe(2);
    expect(headerLogos(render("Judul", { logoVariant: "mokultur" }))).toBe(1);
    expect(render("Judul", { logoVariant: "ngobrolin" })).toContain('src="/logos/logo-ngobrolin.png"');
    expect(render("Judul", { logoVisible: false })).not.toContain('class="header-logo');
  });

  test("carousel icon on carousels only, and it can be switched off", () => {
    expect(render("Judul")).toContain('class="carousel-icon"');
    expect(render("Judul", { imageMode: "single" })).not.toContain('class="carousel-icon"');
    expect(render("Judul", { carouselIcon: false })).not.toContain('class="carousel-icon"');
    // The icon moves to the left when the logos sit on the right.
    expect(render("Judul", { logoPosition: "right" })).toMatch(/class="carousel-icon" style="left:4\.63cqw"/);
    expect(validateEditorialStyleOverrides({ carouselIcon: "yes" })).toBe("carouselIcon must be boolean");
  });

  test("marked words stay bold, the rest is regular unless a weight was picked", () => {
    const marked = "**Jakarta Webtoon Festival 2026** Akan Digelar 11-20 Desember 2026";
    expect(headlineWeight(render(marked))).toBe(400);
    expect(render(marked)).toContain("<strong>Jakarta Webtoon Festival 2026</strong>");
    expect(headlineWeight(render("Tanpa penekanan sama sekali"))).toBe(700);
    expect(headlineWeight(render(marked, { headline: { fontWeight: 600 } }))).toBe(600);
  });

  test("24 px media corners for Classic White, the fact card keeps 32", () => {
    expect(resolveEditorialStyles({}, "classic").mediaRadius).toBe(24);
    expect(render("Judul")).toContain(`border-radius:${24 / 10.8}cqw`);
    const card = renderImageSlideHtml({ design: "fact-card", slideType: "cover", content: { badge: "Fakta", title: "Judul", facts: "Satu", image: "img" }, images: { primary: "/img.png" }, style: {} });
    expect(card).toContain(`border-radius:${32 / 10.8}cqw`);
  });
});
