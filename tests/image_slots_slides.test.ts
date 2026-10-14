import { describe, expect, test } from "bun:test";
import { IMAGE_SLOT_MESSAGE, readImageSlotMessage } from "../packages/template-engine/src";
import { pasteTarget } from "../apps/web/src/lib/image-slots";
import { slideSlotTarget, withCustomFooter } from "../apps/web/src/lib/slide-image-slots";

/** The editor side of slide image slots (`slides.<slideId>.<key>`): targets, optional slots, footers. */
const info = (id: string, empty: boolean, optional = false) => ({ id, label: id, kind: "image" as const, empty, ...(optional ? { optional } : {}) });

describe("slide image slots in the editor", () => {
  test("a slot points at its page, a bare key at the shown page", () => {
    expect(slideSlotTarget("slides.sld_2.secondaryImage", "sld_1")).toEqual({ slideId: "sld_2", key: "secondaryImage" });
    expect(slideSlotTarget("image", "sld_1")).toEqual({ slideId: "sld_1", key: "image" });
    expect(slideSlotTarget("footer", undefined)).toBeNull();
    expect(slideSlotTarget("rows.1.still", "sld_1")).toBeNull();
  });

  test("a paste with nothing selected never lands in an optional slot on its own", () => {
    const main = info("slides.s.image", true), inset = info("slides.s.secondaryImage", true, true), footer = info("slides.s.footer", true, true);
    expect(pasteTarget(null, null, [main, inset, footer])).toBe("slides.s.image");
    expect(pasteTarget(null, null, [{ ...main, empty: false }, inset])).toBeNull();
    // Selected or dropped on: an optional slot takes it.
    expect(pasteTarget(null, "slides.s.secondaryImage", [main, inset])).toBe("slides.s.secondaryImage");
    expect(pasteTarget("slides.s.footer", null, [main, footer])).toBe("slides.s.footer");
  });

  test("frame messages carry the footer kind and optional slots", () => {
    const message = readImageSlotMessage({ type: IMAGE_SLOT_MESSAGE, action: "slots", width: 360, slots: [
      { id: "slides.s.image", label: "Gambar utama", kind: "image", empty: false },
      { id: "slides.s.footer", label: "Gambar footer", kind: "footer", empty: true, optional: true },
      { id: "slides.s.secondaryImage", label: "Foto inset", kind: "weird", empty: true, optional: "yes" },
    ] });
    expect(message).toEqual({ type: IMAGE_SLOT_MESSAGE, action: "slots", width: 360, slots: [
      { id: "slides.s.image", label: "Gambar utama", kind: "image", empty: false },
      { id: "slides.s.footer", label: "Gambar footer", kind: "footer", empty: true, optional: true },
      { id: "slides.s.secondaryImage", label: "Foto inset", kind: "image", empty: true },
    ] });
  });

  test("an uploaded footer turns the page's footer to the custom one", () => {
    expect(withCustomFooter({ variantId: "classic", footerType: "text" }, "/api/storage/branding/ws/f.png"))
      .toEqual({ variantId: "classic", footerType: "custom", customFooterUrl: "/api/storage/branding/ws/f.png" });
    expect(withCustomFooter(undefined, "/u.png")).toEqual({ footerType: "custom", customFooterUrl: "/u.png" });
    // A nested editorialStyle that sets the footer would win in mergeSlideStyle: it changes too.
    expect(withCustomFooter({ editorialStyle: { footerType: "none", headline: { color: "#fff" } } }, "/u.png"))
      .toEqual({ footerType: "custom", customFooterUrl: "/u.png", editorialStyle: { footerType: "custom", customFooterUrl: "/u.png", headline: { color: "#fff" } } });
    expect(withCustomFooter({ editorialStyle: { headline: { color: "#fff" } } }, "/u.png").editorialStyle).toEqual({ headline: { color: "#fff" } });
  });
});
