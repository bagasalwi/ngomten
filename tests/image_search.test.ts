/**
 * "Cari gambar" (12 Nov 2026): pictures found on the web for a page, and the credit they leave in
 * the caption ("Sumber gambar: CBR" among the Hak cipta lines). Pure: no network, no database.
 */
import { describe, expect, test } from "bun:test";
import {
  fallbackImageQuery, fullSizeImageUrl, imageCreditLine, imageSiteName, imageSourceOf, isHdImage, isImageCreditLine,
  nextImageCredit, parseImageSearchResponse, usedImageSites, withImageCredit, worthOffering,
} from "../packages/shared/src/image-search";
import { parseRenderedCaption, sanitizeStructuredCaption } from "../packages/caption-engine/src/parts";

/** The shape Tavily answered with on 12 Nov 2026 (include_images + include_image_descriptions). */
const ANSWER = {
  images: [
    { url: "https://static0.cbrimages.com/wordpress/wp-content/uploads/2023/05/batman-hand_1400x700.jpg", title: "How Batman Fights After Having One of His Hands Cut Off", description: "Batman stands behind Red Hood, his right arm ending in a bandaged stump." },
    { url: "https://i.redd.it/s9s33cpdhl0z.jpg", description: "Iron Man, clad in his massive Uru armor as the Iron Destroyer." },
    "https://static.wikia.nocookie.net/ironman/images/6/66/UTJ1CPZ.jpg/revision/latest?cb=20191203182135",
    { url: "https://static0.srcdn.com/wordpress/wp-content/uploads/2024/09/iron-man-endures-the-uru.jpg?q=49&fit=contain&w=750&h=422&dpr=2", description: "Iron Man unleashes a blazing energy blast." },
  ],
  results: [
    { url: "https://www.cbr.com/batman-fights-one-hand/", title: "How Batman Fights After Having One of His Hands Cut Off", images: [] },
    { url: "https://tvtropes.org/pmwiki/pmwiki.php/ComicBook/Batman", title: "Batman", images: [
      { url: "https://tvtropes.org/images/logo-white.png", description: "TV Tropes", description_source: "alt", score: null },
    ] },
    { url: "https://www.comicbookrevolution.com/batman-134-review/", title: "Batman #134 Review", images: [
      { url: "https://i0.wp.com/www.comicbookrevolution.com/wp-content/uploads/2023/04/Batman-134-Banner.jpg?resize=640%2C360", description: null, description_source: "og:image", score: 10 },
      { url: "https://i0.wp.com/www.comicbookrevolution.com/wp-content/uploads/2023/04/avatar-kevin.png", description: "Kevin", description_source: "alt", score: 2 },
      { url: "https://i.redd.it/s9s33cpdhl0z.jpg", description: "again", score: 5 },
    ] },
  ],
};

describe("cari gambar: membaca jawaban pencarian", () => {
  test("the search engine's own picks come first, then each page's scored pictures", () => {
    const found = parseImageSearchResponse(ANSWER);
    expect(found.map((image) => image.url)).toEqual([
      "https://static0.cbrimages.com/wordpress/wp-content/uploads/2023/05/batman-hand_1400x700.jpg",
      "https://i.redd.it/s9s33cpdhl0z.jpg",
      "https://static.wikia.nocookie.net/ironman/images/6/66/UTJ1CPZ.jpg/revision/latest?cb=20191203182135",
      // The host serves the original without its sizing query.
      "https://static0.srcdn.com/wordpress/wp-content/uploads/2024/09/iron-man-endures-the-uru.jpg",
      "https://i0.wp.com/www.comicbookrevolution.com/wp-content/uploads/2023/04/Batman-134-Banner.jpg",
    ]);
    expect(new Set(found.map((image) => image.id)).size).toBe(found.length);
  });

  test("each picture carries what the AI sees in it, its page when known, and the site to credit", () => {
    const [cbr, reddit, wikia, , banner] = parseImageSearchResponse(ANSWER);
    // A pick's title is its page's title: the page among the results is its source.
    expect(cbr).toMatchObject({ description: "Batman stands behind Red Hood, his right arm ending in a bandaged stump.", pageUrl: "https://www.cbr.com/batman-fights-one-hand/", pageTitle: "How Batman Fights After Having One of His Hands Cut Off", site: "CBR" });
    expect(reddit).toMatchObject({ pageUrl: null, site: "Reddit" });
    expect(wikia).toMatchObject({ description: "", pageUrl: null, site: "Fandom" });
    expect(banner).toMatchObject({ pageUrl: "https://www.comicbookrevolution.com/batman-134-review/", pageTitle: "Batman #134 Review", site: "Comicbookrevolution" });
  });

  test("logos, avatars, unscored page furniture and repeats are left out", () => {
    const urls = parseImageSearchResponse(ANSWER).map((image) => image.url).join(" ");
    expect(urls).not.toContain("logo-white.png");
    expect(urls).not.toContain("avatar-kevin.png");
    expect(urls.match(/s9s33cpdhl0z/g)).toHaveLength(1);
  });

  test("anything that is not a picture address is dropped, and the list is capped", () => {
    expect(parseImageSearchResponse(null)).toEqual([]);
    expect(parseImageSearchResponse({ images: ["javascript:alert(1)", "ftp://x/y.jpg", "https://a.test/icon.svg", "https://a.test/anim.gif", { url: 7 }, ""] })).toEqual([]);
    const many = { images: Array.from({ length: 60 }, (_, index) => `https://a.test/p/${index}.jpg`) };
    expect(parseImageSearchResponse(many)).toHaveLength(24);
    expect(parseImageSearchResponse(many, 5)).toHaveLength(5);
  });
});

describe("cari gambar: situs yang dikreditkan", () => {
  test("the page's site when the page is known, named as the Sumber credit names sites", () => {
    expect(imageSiteName("https://static0.cbrimages.com/a.jpg", "https://www.cbr.com/story/")).toBe("CBR");
    expect(imageSiteName("https://x.test/a.jpg", "https://marvel.fandom.com/wiki/Fear_Itself_Vol_1_7")).toBe("Fandom");
    expect(imageSiteName("https://x.test/a.jpg", "https://en.wikipedia.org/wiki/Fear_Itself_(comics)")).toBe("Wikipedia");
  });

  test("else the site behind the picture's host", () => {
    expect(imageSiteName("https://static0.srcdn.com/wordpress/a.jpg")).toBe("Screen Rant");
    expect(imageSiteName("https://preview.redd.it/a.png?width=640")).toBe("Reddit");
    expect(imageSiteName("https://static.wikia.nocookie.net/marveldatabase/images/a.jpg")).toBe("Fandom");
    expect(imageSiteName("https://upload.wikimedia.org/wikipedia/en/a.jpg")).toBe("Wikipedia");
    expect(imageSiteName("https://pbs.twimg.com/media/a.jpg")).toBe("X");
    // A proxy CDN names the site in its path.
    expect(imageSiteName("https://i0.wp.com/www.comicbookrevolution.com/wp-content/a.jpg")).toBe("Comicbookrevolution");
    // Asset subdomains are not the site.
    expect(imageSiteName("https://images.dc.com/a.jpg")).toBe("DC");
    expect(imageSiteName("https://cdn.marvel.com/content/a.jpg")).toBe("Marvel");
    expect(imageSiteName("https://www.kompas.co.id/a.jpg")).toBe("Kompas");
    expect(imageSiteName("not a url")).toBe("");
  });

  test("the largest version a known host serves", () => {
    expect(fullSizeImageUrl("https://static0.cbrimages.com/a/b.jpg?q=50&fit=crop&w=750")).toBe("https://static0.cbrimages.com/a/b.jpg");
    expect(fullSizeImageUrl("https://i0.wp.com/site.test/a.jpg?resize=640%2C360&ssl=1")).toBe("https://i0.wp.com/site.test/a.jpg");
    // Wikipedia's thumbnails name the original in their path.
    expect(fullSizeImageUrl("https://upload.wikimedia.org/wikipedia/en/thumb/a/ab/Fear_Itself_7.jpg/250px-Fear_Itself_7.jpg")).toBe("https://upload.wikimedia.org/wikipedia/en/a/ab/Fear_Itself_7.jpg");
    expect(fullSizeImageUrl("https://upload.wikimedia.org/wikipedia/commons/a/ab/Whole.png")).toBe("https://upload.wikimedia.org/wikipedia/commons/a/ab/Whole.png");
    // A Fandom wiki scales in the path; without that part it serves the file as uploaded.
    expect(fullSizeImageUrl("https://static.wikia.nocookie.net/marveldatabase/images/9/9b/Thor_Vol_1_390.jpg/revision/latest/scale-to-width-down/350?cb=20180202")).toBe("https://static.wikia.nocookie.net/marveldatabase/images/9/9b/Thor_Vol_1_390.jpg/revision/latest?cb=20180202");
    // A signed or versioned address is left as it is.
    expect(fullSizeImageUrl("https://preview.redd.it/a.png?width=640&s=abc")).toBe("https://preview.redd.it/a.png?width=640&s=abc");
    expect(fullSizeImageUrl("https://static.wikia.nocookie.net/x/a.jpg/revision/latest?cb=1")).toBe("https://static.wikia.nocookie.net/x/a.jpg/revision/latest?cb=1");
  });

  test("a site's resized copy (\"-600x910.jpg\") is offered as its original, with the copy to fall back on", () => {
    const [image] = parseImageSearchResponse({ images: [{ url: "https://www.spidermancrawlspace.com/wp-content/uploads/2011/10/FearItself_7_Cover-600x910.jpg", description: "The cover of Fear Itself #7." }] });
    expect(image).toMatchObject({ url: "https://www.spidermancrawlspace.com/wp-content/uploads/2011/10/FearItself_7_Cover.jpg", fallbackUrl: "https://www.spidermancrawlspace.com/wp-content/uploads/2011/10/FearItself_7_Cover-600x910.jpg", site: "Spidermancrawlspace" });
    // An address that is already the original has nothing to fall back on; a year range is not a size.
    const [plain, year] = parseImageSearchResponse({ images: ["https://a.test/uploads/cover.jpg", "https://a.test/uploads/best-of-2010x2020.jpg"] });
    expect(plain.fallbackUrl).toBeUndefined();
    expect(year).toMatchObject({ url: "https://a.test/uploads/best-of.jpg", fallbackUrl: "https://a.test/uploads/best-of-2010x2020.jpg" });
  });

  test("which loaded pictures are worth offering", () => {
    expect(worthOffering({ width: 1988, height: 3056 })).toBe(true);
    expect(worthOffering({ width: 600, height: 910 })).toBe(true);
    // Thumbnails, and banners or strips, are not.
    expect(worthOffering({ width: 250, height: 187 })).toBe(false);
    expect(worthOffering({ width: 960, height: 72 })).toBe(false);
    expect(worthOffering({ width: 300, height: 1400 })).toBe(false);
    expect(worthOffering({ width: 1600, height: 420 })).toBe(false);
    expect(isHdImage({ width: 1080, height: 1350 })).toBe(true);
    expect(isHdImage({ width: 900, height: 1366 })).toBe(false);
  });

  test("the search words when the AI cannot be asked: the page's title and its Via line", () => {
    expect(fallbackImageQuery({ title: "Batman Pernah **Kehilangan Tangan Kanannya** Di Gotham", subtitle: "Via : Comic Batman #134 (published in 2023)" })).toBe("Batman #134 2023 Batman Pernah Kehilangan Tangan Kanannya Di Gotham");
    expect(fallbackImageQuery({ title: "", subtitle: "" , fallback: "Levi Ackerman Akhirnya Menangis" })).toBe("Levi Ackerman Akhirnya Menangis");
    expect(fallbackImageQuery({})).toBe("");
  });
});

describe("sumber gambar di caption", () => {
  test("the credit line", () => {
    expect(imageCreditLine(["cbr.com"])).toBe("Sumber gambar: cbr.com");
    expect(imageCreditLine(["cbr.com", "reddit.com", "cbr.com", " "])).toBe("Sumber gambar: cbr.com, reddit.com");
    expect(imageCreditLine([])).toBe("");
    expect(isImageCreditLine("Sumber gambar: cbr.com")).toBe(true);
    expect(isImageCreditLine("  sumber gambar : reddit.com")).toBe(true);
    expect(isImageCreditLine("© Marvel")).toBe(false);
  });

  test("it joins the Hak cipta lines, replaces an older one, and goes when no picture is left", () => {
    expect(withImageCredit(["© Marvel"], "Sumber gambar: cbr.com")).toEqual(["© Marvel", "Sumber gambar: cbr.com"]);
    expect(withImageCredit(["Sumber gambar: reddit.com", "© Marvel"], "Sumber gambar: cbr.com")).toEqual(["© Marvel", "Sumber gambar: cbr.com"]);
    expect(withImageCredit(["© Marvel", "Sumber gambar: cbr.com"], "")).toEqual(["© Marvel"]);
  });

  test("the caption follows the pictures only when they change", () => {
    // A web picture is used for the first time.
    expect(nextImageCredit({ copyright: ["© Marvel"], recorded: undefined, sites: ["cbr.com"] })).toEqual({ copyright: ["© Marvel", "Sumber gambar: cbr.com"], sites: ["cbr.com"] });
    // Nothing changed since: the caption is left alone, even after the person reworded or removed the line.
    expect(nextImageCredit({ copyright: ["© Marvel", "Foto: cbr.com"], recorded: ["cbr.com"], sites: ["cbr.com"] })).toBeNull();
    expect(nextImageCredit({ copyright: [], recorded: ["cbr.com"], sites: ["cbr.com"] })).toBeNull();
    // Another picture: the line is written again.
    expect(nextImageCredit({ copyright: ["Sumber gambar: cbr.com"], recorded: ["cbr.com"], sites: ["reddit.com", "cbr.com"] })).toEqual({ copyright: ["Sumber gambar: reddit.com, cbr.com"], sites: ["reddit.com", "cbr.com"] });
    // The web picture was replaced by an upload: the line goes.
    expect(nextImageCredit({ copyright: ["© Marvel", "Sumber gambar: cbr.com"], recorded: ["cbr.com"], sites: [] })).toEqual({ copyright: ["© Marvel"], sites: [] });
    // A caption with no record (written before, or edited since) is read from its own line.
    expect(nextImageCredit({ copyright: ["Sumber gambar: cbr.com"], recorded: undefined, sites: ["cbr.com"] })).toBeNull();
    expect(nextImageCredit({ copyright: [], recorded: undefined, sites: [] })).toBeNull();
  });

  test("only web pictures a design uses are credited", () => {
    const assets = [
      { id: "ast_a", metadata: { source: { url: "https://x.test/a.jpg", site: "cbr.com", pageUrl: "https://www.cbr.com/story/" } } },
      { id: "ast_b", metadata: { source: { url: "https://x.test/b.jpg", site: "reddit.com" } } },
      { id: "ast_c", metadata: { fileDigest: "abc" } },
      { id: "ast_d", metadata: { source: { url: "https://x.test/d.jpg", site: "cbr.com" } } },
    ];
    expect(imageSourceOf(assets[0])).toEqual({ url: "https://x.test/a.jpg", site: "cbr.com", pageUrl: "https://www.cbr.com/story/", title: "" });
    expect(imageSourceOf(assets[2])).toBeNull();
    const used = JSON.stringify([{ image: "ast_b", secondaryImage: "ast_c" }, { config: { cover: "ast_d" } }]);
    expect(usedImageSites(assets, used)).toEqual(["reddit.com", "cbr.com"]);
    expect(usedImageSites(assets, "[]")).toEqual([]);
  });

  test("the line survives the caption's own round trips", () => {
    const caption = sanitizeStructuredCaption({ headline: "Judul", hook: "Pembuka.", body: "Isi.", metadata: {}, engagement: "Menurut kalian?", copyright: ["© Marvel", "Sumber gambar: cbr.com"], disclaimer: "Disclaimer.", hashtags: ["#a", "#b", "#c", "#d", "#e"] });
    expect(caption.renderedCaption).toContain("© Marvel\nSumber gambar: cbr.com");
    // Edited as free text and read back into parts: still a Hak cipta line, not part of the question.
    const read = parseRenderedCaption(caption.renderedCaption, caption);
    expect(read.copyright).toEqual(["© Marvel", "Sumber gambar: cbr.com"]);
    expect(read.engagement).toBe("Menurut kalian?");
    // On its own, without a © line.
    const alone = sanitizeStructuredCaption({ ...caption, copyright: ["Sumber gambar: reddit.com"] });
    expect(parseRenderedCaption(alone.renderedCaption, alone).copyright).toEqual(["Sumber gambar: reddit.com"]);
  });
});
