import { describe, expect, test } from "bun:test";
import { parseArticle } from "../packages/source-adapters/src/article";
import { buildBedahMessages, fallbackBrief, parseBedahReply, planSlides, captionSourceText } from "../apps/worker/src/bedah";
import { EMPTY_CONTENT_BRIEF } from "../packages/shared/src/content-brief";

const HTML = `<html><head><title>Fallback</title>
<meta property="og:title" content="EA shuts down BioWare &amp; cancels Mass Effect">
<meta property="og:site_name" content="Dexerto"><meta property="og:image" content="/img/hero.jpg">
<meta property="article:published_time" content="2026-10-22T03:00:00Z"><meta name="description" content="Big news.">
</head><body><nav><p>Menu menu menu menu menu menu menu menu menu menu menu</p></nav>
<article><h2>What happened</h2><p>Electronic Arts has reportedly closed BioWare, the studio behind Mass Effect and Dragon Age.</p>
<p>Short.</p><p>Read more: something else entirely that is long enough to pass the filter.</p>
<img src="https://cdn.example.com/logo.svg"><img src="https://cdn.example.com/still.jpg" width="1200" height="675"><img src="https://cdn.example.com/avatar.png">
<blockquote>"We are proud of what the team built over 30 years," said a former BioWare lead.</blockquote>
<script>var x = "<p>not text, not text, not text, not text, not text</p>";</script></article></body></html>`;

describe("article page", () => {
  test("title, site, image candidates and the body's readable text", () => {
    const page = parseArticle(HTML, "https://www.dexerto.com/gaming/ea-bioware-123/");
    expect(page.title).toBe("EA shuts down BioWare & cancels Mass Effect");
    expect(page.siteName).toBe("Dexerto");
    expect(page.publishedAt).toBe("2026-10-22T03:00:00Z");
    expect(page.images).toEqual(["https://www.dexerto.com/img/hero.jpg", "https://cdn.example.com/still.jpg"]);
    expect(page.text).toContain("## What happened");
    expect(page.text).toContain("Electronic Arts has reportedly closed BioWare");
    expect(page.text).toContain("We are proud");
    expect(page.text).not.toContain("Menu menu");
    expect(page.text).not.toContain("Short.");
    expect(page.text).not.toContain("Read more");
    expect(page.text).not.toContain("not text");
  });
});

const REPLY = "```json\n" + JSON.stringify({
  headline: "EA **tutup** BioWare", summary: "EA menutup BioWare. Mass Effect berikutnya batal.", category: "Game",
  points: ["BioWare ditutup", "Mass Effect 5 batal"], facts: [{ label: "Studio", value: "BioWare" }, { label: "", value: "x" }],
  quotes: [{ text: "Kami bangga", by: "Mantan lead BioWare" }], keyNumber: { value: "30 tahun", sentence: "BioWare berdiri 30 tahun." },
  funFact: { opener: "", text: "BioWare didirikan tiga dokter." }, cover: { label: "Game · Kabar", title: "EA **tutup** BioWare", subtitle: "Akhir sebuah era." },
  pages: [{ title: "Apa yang terjadi", body: "EA menutup studio." }, { title: "Nasib Mass Effect", body: "Game berikutnya batal." }, { title: "Reaksi fans", body: "Fans kecewa." }],
  cta: "Game BioWare **favoritmu**?",
}) + "\n```";

describe("Bedah reply and pages", () => {
  const brief = parseBedahReply(REPLY)!;
  test("the reply is parsed, trimmed and incomplete entries dropped", () => {
    expect(brief.headline).toBe("EA **tutup** BioWare");
    expect(brief.facts).toEqual([{ label: "Studio", value: "BioWare" }]);
    expect(brief.funFact).toEqual({ opener: "Tahukah kamu?", text: "BioWare didirikan tiga dokter." });
    expect(brief.pages.length).toBe(3);
    expect(parseBedahReply("bukan json")).toBeNull();
    expect(parseBedahReply(null)).toBeNull();
  });

  test("the prompt carries the article, the web check and the page count, and forbids invention", () => {
    const messages = buildBedahMessages({ url: "https://x.com/a", siteName: "Dexerto", feed: { title: "T", summary: "S" }, article: parseArticle(HTML, "https://x.com/a"), web: { sources: [], supports: [{ text: "BioWare closed, says report" }] } as any, pages: 4 });
    expect(messages[0].content).toContain("jangan mengarang");
    expect(messages[1].content).toContain("Electronic Arts has reportedly closed BioWare");
    expect(messages[1].content).toContain("[web 1] BioWare closed");
    expect(messages[1].content).toContain("4 halaman isi");
  });

  const slides = [
    { id: "s1", position: 1, templateSlideType: "cover", content: { title: "", badge: "", image: "" } },
    { id: "s2", position: 2, templateSlideType: "textImage", content: { heading: "", body: "" } },
    { id: "s3", position: 3, templateSlideType: "closing", content: {} },
  ];
  test("a carousel gets one content page per brief page, images in order, the site as credit", () => {
    const plan = planSlides(slides, { templateId: "tmpl_bincang_carousel_foto", imageMode: "carousel", brief, imageIds: ["a1", "a2"], siteName: "Dexerto" });
    expect(plan.map((slide) => slide.templateSlideType)).toEqual(["cover", "textImage", "textImage", "textImage", "closing"]);
    expect(plan[0].content).toMatchObject({ title: "EA **tutup** BioWare", badge: "Game · Kabar", image: "a1", source: "Dexerto" });
    expect(plan[0].content.subtitle).toBeUndefined();
    expect(plan[1]).toMatchObject({ id: "s2", content: { heading: "Apa yang terjadi", body: "EA menutup studio.", image: "a2" } });
    expect(plan[2].id).toBeUndefined();
    expect(plan[2].content.image).toBeUndefined();
    expect(plan[4].content.cta).toBe("Game BioWare **favoritmu**?");
  });

  test("text a person already wrote is kept; empty extra pages go", () => {
    const written = [{ ...slides[0], content: { title: "Judul saya", image: "" } }, slides[1], { id: "s9", position: 3, templateSlideType: "textImage", content: {} }, { ...slides[2], position: 4 }];
    const plan = planSlides(written, { templateId: "tmpl_bincang_carousel", imageMode: "carousel", brief: { ...brief, pages: [brief.pages[0]] }, imageIds: [], siteName: "Dexerto" });
    expect(plan[0].content.title).toBe("Judul saya");
    expect(plan.map((slide) => slide.id)).toEqual(["s1", "s2", "s3"]);
  });

  test("single posts take the copy their layout reads", () => {
    const one = [{ id: "c", position: 1, templateSlideType: "cover", content: {} }];
    expect(planSlides(one, { templateId: "tmpl_bincang_fakta_angka", imageMode: "single", brief, imageIds: ["a1"], siteName: "Dexerto" })[0].content).toMatchObject({ title: "BioWare berdiri 30 tahun.", subtitle: "30 tahun", image: "a1", source: "Dexerto" });
    expect(planSlides(one, { templateId: "tmpl_bincang_kutipan", imageMode: "single", brief, imageIds: [], siteName: "" })[0].content).toMatchObject({ title: "Kami bangga", subtitle: "Mantan lead BioWare" });
    expect(planSlides(one, { templateId: "tmpl_bincang_berita_atas", imageMode: "single", brief, imageIds: [], siteName: "" })[0].content).toMatchObject({ badge: "Game · Kabar", title: "EA **tutup** BioWare", subtitle: "Akhir sebuah era." });
  });

  test("without the AI the feed's words still fill the pages; the caption text keeps the link", () => {
    const fallback = fallbackBrief({ url: "u", siteName: "", feed: { title: "Judul feed", summary: "Ringkasan feed" }, article: null, pages: 3 });
    expect(fallback.cover.title).toBe("Judul feed");
    expect(fallback.pages).toEqual([{ title: "", body: "Ringkasan feed" }]);
    const text = captionSourceText("T", { ...EMPTY_CONTENT_BRIEF, ...brief }, "https://x.com/a");
    expect(text.startsWith("EA tutup BioWare")).toBe(true);
    expect(text).toContain("Sumber: https://x.com/a");
  });
});
