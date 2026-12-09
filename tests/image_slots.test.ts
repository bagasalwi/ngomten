import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  IMAGE_SLOT_COMMAND, IMAGE_SLOT_MESSAGE, IMAGE_SLOT_PLACEHOLDER, IMAGE_SLOT_PLACEHOLDER_TOUCH, defaultRankingContent, imageSlotAttrs, imageSlotHead, imageSlotPlaceholder,
  isImageSlotId, parseRankingSlot, rankingSlotId, readImageSlotMessage, renderImageSlideHtml, renderRankingListHtml,
} from "../packages/template-engine/src";

/**
 * Image slots (click to select, Ctrl+V paste): the editor preview marks each image slot and shows
 * placeholders; renders and exports (the flag off) stay byte for byte what they were before slots
 * existed. The hashes below were taken from 18b271d, before this feature.
 * Retaken 9 Dec 2026 when the app's message names became ngomten:… (that was the only byte change).
 */
const sha = (html: string) => createHash("sha256").update(html).digest("hex");
const base = defaultRankingContent();
// Row 2 has no still; row 3 a title logo; row 4 a logo title without a logo yet.
const content = {
  ...base,
  rows: base.rows.map((row, i) => ({
    ...row, image: i === 1 ? "" : `ast_${i}`,
    ...(i === 2 ? { titleMode: "logo", titleLogo: "/api/storage/branding/ws/logo.png" } : {}),
    ...(i === 3 ? { titleMode: "logo", titleLogo: "" } : {}),
  })),
};
const rowImages = content.rows.map((row) => (row.image ? `/api/storage/${row.image}.jpg` : undefined));
const rowLogos = content.rows.map((row: any) => row.titleLogo || undefined);
const direct = (extra: Record<string, unknown> = {}) => renderRankingListHtml({ content, rowImages, rowLogos, logoUrl: "/logo.png", logoAltUrl: "/alt.png", ...extra });
const viaSlide = (extra: Record<string, unknown> = {}) => renderImageSlideHtml({ design: "ranking-list", content, images: { rows: rowImages, rowLogos }, style: { rankingFormat: "9:16", rankingDesaturate: 0 }, logoUrl: "/logo.png", fontOrigin: "http://127.0.0.1:3005", ...extra });

describe("image slot helpers", () => {
  test("return nothing unless the preview flag is on", () => {
    expect(imageSlotAttrs(false, { id: "rows.0.still", label: "Gambar", empty: true })).toBe("");
    expect(imageSlotAttrs(undefined, { id: "rows.0.still", label: "Gambar", empty: true })).toBe("");
    expect(imageSlotPlaceholder(false)).toBe("");
    expect(imageSlotHead(false)).toBe("");
  });

  test("mark a slot with its id, label, kind and emptiness", () => {
    expect(imageSlotAttrs(true, { id: "rows.2.still", label: "Gambar baris 3", empty: true })).toBe(' data-slot="rows.2.still" data-slot-label="Gambar baris 3" data-slot-kind="image" data-slot-empty');
    expect(imageSlotAttrs(true, { id: "rows.2.logo", label: 'Logo "A" <b>', kind: "logo", empty: false })).toBe(' data-slot="rows.2.logo" data-slot-label="Logo &quot;A&quot; &lt;b&gt;" data-slot-kind="logo"');
    expect(() => imageSlotAttrs(true, { id: 'x" onclick="1', label: "", empty: true })).toThrow();
    expect(imageSlotPlaceholder(true)).toContain(IMAGE_SLOT_PLACEHOLDER);
    expect(IMAGE_SLOT_PLACEHOLDER).toBe("Klik atau Ctrl+V untuk menempel gambar");
    // Phones have no Ctrl+V and no click: the same placeholder carries the touch wording, and the
    // frame shows the one that fits the device (12 Nov 2026).
    expect(IMAGE_SLOT_PLACEHOLDER_TOUCH).toBe("Ketuk untuk memilih gambar");
    expect(imageSlotPlaceholder(true)).toContain(`<span class="ms-ph-fine">${IMAGE_SLOT_PLACEHOLDER}</span><span class="ms-ph-touch">${IMAGE_SLOT_PLACEHOLDER_TOUCH}</span>`);
    expect(imageSlotHead(true)).toContain("@media (hover:none) and (pointer:coarse){.ms-ph-fine{display:none}.ms-ph-touch{display:inline}}");
    // A large placeholder sits in the upper third of its slot, clear of a title drawn low on the photo.
    expect(imageSlotHead(true)).toContain(".ms-slot-ph--lg::before{content:\"\";flex:1 1 0}.ms-slot-ph--lg::after{content:\"\";flex:2 1 0}");
    expect(imageSlotHead(true)).toContain("<script data-image-slots>");
    expect(imageSlotHead(true)).toContain(IMAGE_SLOT_COMMAND);
  });

  test("slot ids are short dot paths", () => {
    for (const id of ["rows.0.still", "rows.7.logo", "image", "cover.secondaryImage"]) expect(isImageSlotId(id)).toBe(true);
    for (const id of ["", "0.rows", "rows..still", "rows.0.still<", "a b", "x".repeat(81), 3, null]) expect(isImageSlotId(id)).toBe(false);
    expect(rankingSlotId(2, "still")).toBe("rows.2.still");
    expect(parseRankingSlot("rows.2.logo")).toEqual({ index: 2, part: "logo" });
    expect(parseRankingSlot("rows.x.still")).toBeNull();
    expect(parseRankingSlot("image")).toBeNull();
  });

  test("frame messages are checked for type and shape", () => {
    const T = IMAGE_SLOT_MESSAGE;
    expect(readImageSlotMessage({ type: T, action: "select", slot: "rows.1.still", rect: { left: 1, top: 2, width: 3, height: 4 }, width: 360 }))
      .toEqual({ type: T, action: "select", slot: "rows.1.still", rect: { left: 1, top: 2, width: 3, height: 4 }, width: 360 });
    expect(readImageSlotMessage({ type: T, action: "select", slot: null, rect: null, width: 360 })).toMatchObject({ slot: null, rect: null });
    expect(readImageSlotMessage({ type: T, action: "escape", extra: 1 })).toEqual({ type: T, action: "escape" });
    expect(readImageSlotMessage({ type: T, action: "slots", slots: [{ id: "rows.0.still", label: "Gambar baris 1", kind: "image", empty: true }], width: 360 })?.action).toBe("slots");
    const file = new File([new Uint8Array([1])], "a.png", { type: "image/png" });
    expect(readImageSlotMessage({ type: T, action: "paste", slot: "rows.0.still", files: [file], text: false })).toMatchObject({ action: "paste", files: [file] });
    // Wrong type, unknown action, bad slot id, bad rect, non-file payloads.
    for (const bad of [
      null, "x", { type: "other", action: "escape" }, { type: T, action: "boom" },
      { type: T, action: "select", slot: "<script>", rect: null, width: 1 },
      { type: T, action: "select", slot: "rows.0.still", rect: { left: "1" }, width: 1 },
      { type: T, action: "rect", slot: null, rect: null, width: 1 },
      { type: T, action: "paste", slot: null, files: ["not a file"] },
      { type: T, action: "slots", slots: [{ id: "rows.0.still" }], width: 1 },
    ]) expect(readImageSlotMessage(bad)).toBeNull();
  });
});

describe("Ranking List image slots", () => {
  test("render HTML is unchanged without the preview flag (hashes from before slots)", () => {
    expect(sha(direct())).toBe("3de990829cd26369284f2c35d5492809957dbce4820cd9a4f43451287ffdddd1");
    expect(sha(viaSlide())).toBe("9e53afdd5a911953507561cf6af1b4ea41909da9666fd6332d28d00dee1182f1");
    expect(sha(renderRankingListHtml({ content: {} }))).toBe("ee20f0223004465a1b67ed1b189593cc0b9f9ab4abe78aedd8ee11addce202ff");
    expect(direct({ imageSlots: false })).toBe(direct());
    for (const html of [direct(), viaSlide()]) {
      expect(html).not.toContain("data-slot");
      expect(html).not.toContain(IMAGE_SLOT_PLACEHOLDER);
      expect(html).not.toContain("ms-slot");
    }
  });

  test("the preview marks a still per row and a logo per logo title, with placeholders in the empty ones", () => {
    for (const html of [direct({ imageSlots: true }), viaSlide({ imageSlots: true })]) {
      const slots = [...html.matchAll(/data-slot="([^"]+)"([^>]*)>/g)].map((m) => `${m[1]}${m[2].includes(" data-slot-empty") ? ":empty" : ""}`);
      expect(slots).toEqual(["rows.0.still", "rows.1.still:empty", "rows.2.still", "rows.2.logo", "rows.3.still", "rows.3.logo:empty"]);
      expect(html.split(IMAGE_SLOT_PLACEHOLDER).length - 1).toBe(2);
      expect(html).toContain('data-slot-label="Gambar baris 2"');
      expect(html).toContain('data-slot-label="Logo baris 4"');
      expect(html.indexOf("<script data-image-slots>")).toBeLessThan(html.indexOf("</head>"));
    }
  });

  test("slot ids follow the stored rows when the image sorts them by value", () => {
    const sorted = { ...content, sortMode: "value", rows: content.rows.map((row, i) => ({ ...row, value: String(5 + i) })) };
    const html = renderRankingListHtml({ content: sorted, rowImages, rowLogos, imageSlots: true });
    // Highest value (stored row 4) first in the image, labelled by its place.
    expect([...html.matchAll(/data-slot="(rows\.\d\.still)" data-slot-label="([^"]+)"/g)].map((m) => `${m[1]}=${m[2]}`))
      .toEqual(["rows.3.still=Gambar baris 1", "rows.2.still=Gambar baris 2", "rows.1.still=Gambar baris 3", "rows.0.still=Gambar baris 4"]);
  });
});
