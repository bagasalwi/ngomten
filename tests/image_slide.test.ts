import { expect, test } from "bun:test";
import { mergeSlideStyle, renderImageSlideHtml } from "../packages/template-engine/src/index";

test("mergeSlideStyle: override slide menang atas config output", () => {
  const style = mergeSlideStyle({ a: 1, editorialStyle: { b: 1 } }, { a: 2, editorialStyle: { b: 2 } });
  expect(style.a).toBe(2);
  expect(style.b).toBe(2);
});

test("fullImage selalu dirender sebagai full image, apa pun desainnya", () => {
  const html = renderImageSlideHtml({ design: "classic", slideType: "fullImage", content: {}, images: { primary: "/a.jpg" }, style: {} });
  expect(html).toContain('alt="Visual slide"');
});

test("fact-card memakai renderer Kartu Fakta", () => {
  const html = renderImageSlideHtml({ design: "fact-card", content: { title: "X", facts: "Studio: WB" }, images: { primary: "/a.jpg" }, style: {} });
  expect(html).toContain("<dt>Studio</dt>");
});

test("news-new menerima tiga gambar", () => {
  const html = renderImageSlideHtml({ design: "news-new", content: { title: "X" }, images: { primary: "/1.jpg", secondary: "/2.jpg", tertiary: "/3.jpg" }, style: {} });
  expect(html).toContain("/3.jpg");
});

test("inset hanya untuk spotlight", () => {
  const classic = renderImageSlideHtml({ design: "classic", content: {}, images: { primary: "/1.jpg", secondary: "/inset.jpg" }, style: {} });
  const spotlight = renderImageSlideHtml({ design: "spotlight", content: {}, images: { primary: "/1.jpg", secondary: "/inset.jpg" }, style: {} });
  expect(classic).not.toContain("/inset.jpg");
  expect(spotlight).toContain("/inset.jpg");
});
