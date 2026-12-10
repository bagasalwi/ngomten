import { describe, expect, test } from "bun:test";
import { EMPTY_BRAND, brandLogos, isDarkSurface, normalizeBrand, validateBrand } from "../packages/template-engine/src";
import { STARTER_CAPTION_PROFILE } from "../packages/caption-engine/src";
import {
  CAPTION_ADDRESSES, CAPTION_TONES, captionStyleInstruction, captionVoiceFrom, hashtagInstruction, hashtagsFrom, parseHashtags, validateCaptionVoice,
} from "../apps/web/src/lib/caption-voice";
import { parseWebsiteBrand, safeSvg, websiteUrl } from "../apps/web/src/lib/server/website-brand";
import { REQUIRED_SETUP_TEMPLATES, SETUP_TEMPLATE_IDS } from "../apps/web/src/lib/setup-templates";
import { DEFAULT_OUTPUT_TEMPLATE } from "../apps/web/src/lib/output-formats";

describe("Logo for dark backgrounds", () => {
  const brand = normalizeBrand({ primaryLogoDarkUrl: "/api/storage/branding/ws/dark.png" }, "Kabar");
  const assets = { brand, primaryLogo: "/api/storage/branding/ws/logo.png", secondaryLogo: "/api/storage/branding/ws/second.png", socialFooter: "" };

  test("a dark surface draws the dark version; a light one, or a logo without one, the normal logo", () => {
    expect(brandLogos(assets, "primary", "", true).map((logo) => logo.src)).toEqual(["/api/storage/branding/ws/dark.png"]);
    expect(brandLogos(assets, "primary", "", false).map((logo) => logo.src)).toEqual(["/api/storage/branding/ws/logo.png"]);
    expect(brandLogos(assets, "dual", "", true).map((logo) => logo.src)).toEqual(["/api/storage/branding/ws/dark.png", "/api/storage/branding/ws/second.png"]);
    // No main logo: the dark version alone does not make one appear.
    expect(brandLogos({ ...assets, primaryLogo: "" }, "primary", "", true)).toEqual([]);
  });

  test("dark means white text reads better than black", () => {
    for (const color of ["#000000", "#13151B", "#111318", "#0F1419", "#1E3A8A", "#333"]) expect(isDarkSurface(color)).toBe(true);
    for (const color of ["#FFFFFF", "#FFF7ED", "#F4F1EA", "#FFD166", "#eee", "", "transparent", null]) expect(isDarkSurface(color)).toBe(false);
  });

  test("the dark logos are uploaded files like the others", () => {
    expect(EMPTY_BRAND.primaryLogoDarkUrl).toBe("");
    expect(validateBrand({ secondaryLogoDarkUrl: "/api/storage/branding/ws/x.svg" })).toBeNull();
    expect(validateBrand({ secondaryLogoDarkUrl: "javascript:alert(1)" })).not.toBeNull();
  });
});

describe("Caption voice", () => {
  test("every choice reads back as itself", () => {
    for (const tone of CAPTION_TONES) for (const address of CAPTION_ADDRESSES) {
      expect(captionVoiceFrom(captionStyleInstruction(tone.id, address.id))).toEqual({ tone: tone.id, address: address.id });
    }
  });

  test("the starter profile reads as Santai; a style written by hand is kept as is", () => {
    expect(captionVoiceFrom(STARTER_CAPTION_PROFILE.styleInstruction)).toEqual({ tone: "santai", address: "kamu" });
    expect(captionVoiceFrom("Tulis seperti penyiar radio.")).toBeNull();
  });

  test("fixed hashtags: cleaned, at most three, and read back from the footer", () => {
    expect(parseHashtags("#Kabar, kota  #kabar #ok-ya #lagi #lebih")).toEqual(["#kabar", "#kota", "#okya"]);
    expect(hashtagsFrom(hashtagInstruction(["#kabar", "#kota"]))).toEqual(["#kabar", "#kota"]);
    expect(hashtagsFrom("")).toEqual([]);
    expect(hashtagsFrom("Tutup dengan ajakan follow.")).toBeNull();
    expect(hashtagInstruction([])).toBe("");
  });

  test("validation", () => {
    const ok = { tone: "santai", address: "kamu", hashtags: ["#a"], closing: "", language: "en", example: "" };
    expect(validateCaptionVoice(ok)).toBeNull();
    expect(validateCaptionVoice({ ...ok, tone: null, hashtags: null })).toBeNull();
    expect(validateCaptionVoice({ ...ok, address: "bro" })).not.toBeNull();
    expect(validateCaptionVoice({ ...ok, hashtags: ["#a", "#b", "#c", "#d"] })).not.toBeNull();
    expect(validateCaptionVoice({ ...ok, closing: "x".repeat(301) })).not.toBeNull();
    expect(validateCaptionVoice([])).not.toBeNull();
  });
});

describe("Isi dari website", () => {
  const base = new URL("https://kabarkota.id/");
  const html = `<!doctype html><html><head>
    <title>Kabar Kota &amp; Sekitarnya | Berita terkini</title>
    <meta property="og:site_name" content="Kabar Kota">
    <meta name="theme-color" content="#e8590c">
    <link rel="icon" href="/favicon.ico">
    <link rel="icon" type="image/png" sizes="32x32" href="/icon-32.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple.png">
  </head><body>
    <a href="/"><img class="site-logo" src="/img/logo.svg" alt="Kabar Kota"></a>
    <a href="https://www.instagram.com/kabarkota/">IG</a>
    <a href="https://instagram.com/p/Cx123/">post</a>
    <a href="https://www.tiktok.com/@kabar.kota">TikTok</a>
    <a href="https://twitter.com/intent/tweet?text=x">share</a>
    <a href="https://x.com/kabarkota">X</a>
    <a href="https://www.youtube.com/@KabarKotaTV">YT</a>
  </body></html>`;

  test("name, theme colour, logos best first and the accounts", () => {
    const found = parseWebsiteBrand(html, base);
    expect(found.name).toBe("Kabar Kota");
    expect(found.themeColor).toBe("#E8590C");
    expect(found.logoCandidates).toEqual(["https://kabarkota.id/img/logo.svg", "https://kabarkota.id/apple.png", "https://kabarkota.id/icon-32.png"]);
    expect(found.handles).toEqual({ instagram: "@kabarkota", tiktok: "@kabar.kota", x: "@kabarkota", youtube: "@KabarKotaTV" });
  });

  test("the title is cut at the separator when there is no site name", () => {
    expect(parseWebsiteBrand("<title>Portal Warga — Kabar harian</title>", base).name).toBe("Portal Warga");
    expect(parseWebsiteBrand("<p>tanpa judul</p>", base)).toMatchObject({ name: "", themeColor: "", logoCandidates: [], handles: {} });
  });

  test("addresses: https added, only public web addresses", () => {
    expect(websiteUrl("kabarkota.id")?.toString()).toBe("https://kabarkota.id/");
    expect(websiteUrl("http://kabarkota.id/x")?.toString()).toBe("http://kabarkota.id/x");
    for (const bad of ["", "localhost", "ftp://kabarkota.id", "javascript:alert(1)", "https://user:pw@kabarkota.id", "x".repeat(400)]) expect(websiteUrl(bad)).toBeNull();
  });

  test("an SVG logo that could run or load anything is refused", () => {
    expect(safeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1z" fill="#000"/><use href="#a"/></svg>`)).toBe(true);
    for (const bad of [
      `<svg><script>alert(1)</script></svg>`, `<svg onload="alert(1)"></svg>`, `<svg><foreignObject></foreignObject></svg>`,
      `<svg><a href="javascript:alert(1)">x</a></svg>`, `<svg><image href="https://evil.example/x.png"/></svg>`, `<svg><use xlink:href="https://evil.example/x.svg#a"/></svg>`,
      `<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>`,
    ]) expect(safeSvg(bad)).toBe(false);
  });
});

describe("Desain step", () => {
  test("the designs new content starts from are offered and always on", () => {
    for (const id of Object.values(DEFAULT_OUTPUT_TEMPLATE)) {
      expect(SETUP_TEMPLATE_IDS).toContain(id);
      expect(REQUIRED_SETUP_TEMPLATES).toContain(id);
    }
    expect(new Set(SETUP_TEMPLATE_IDS).size).toBe(SETUP_TEMPLATE_IDS.length);
  });
});
