import { describe, expect, test } from "bun:test";
/** Current value of a store (svelte/store resolves from apps/web only). */
const get = <T>(store: { subscribe: (run: (value: T) => void) => () => void }): T => { let value!: T; store.subscribe((v) => (value = v))(); return value; };
import { IMAGE_SLOT_MESSAGES, createImageSlots, pastedImageError, pasteTarget, preparePastedImage } from "../apps/web/src/lib/image-slots";

/** The editor side of image slots: where a paste goes, what is refused, and the upload flow's messages. */
const slot = (id: string, empty: boolean) => ({ id, label: id === "rows.1.logo" ? "Logo baris 2" : `Gambar baris ${Number(id.split(".")[1]) + 1}`, kind: id.endsWith("logo") ? "logo" as const : "image" as const, empty });
const png = (bytes = 10, type = "image/png", name = "image.png") => new File([new Uint8Array(bytes)], name, { type });

describe("paste target and checks", () => {
  test("the given slot, else the selected one, else the only empty slot", () => {
    const slots = [slot("rows.0.still", false), slot("rows.1.still", true), slot("rows.2.still", false)];
    expect(pasteTarget("rows.2.still", "rows.0.still", slots)).toBe("rows.2.still");
    expect(pasteTarget(null, "rows.0.still", slots)).toBe("rows.0.still");
    expect(pasteTarget(null, null, slots)).toBe("rows.1.still");
    expect(pasteTarget(null, null, [...slots, slot("rows.3.still", true)])).toBeNull();
    expect(pasteTarget(null, null, slots.map((item) => ({ ...item, empty: false })))).toBeNull();
  });

  test("PNG, JPEG, WebP and GIF up to 20 MB", () => {
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif"]) expect(pastedImageError(png(10, type))).toBeNull();
    expect(pastedImageError(png(10, "image/svg+xml"))).toBe(IMAGE_SLOT_MESSAGES.format);
    expect(pastedImageError(png(10, "image/bmp"))).toBe(IMAGE_SLOT_MESSAGES.format);
    expect(pastedImageError({ name: "big.png", type: "image/png", size: 20 * 1024 * 1024 + 1 })).toBe("Ukuran gambar maksimal 20 MB per file. Pilih gambar yang lebih kecil.");
  });

  test("clipboard files get a dated name", async () => {
    const file = await preparePastedImage(png(10, "image/jpeg", "image.jpg"), new Date("2026-10-14T08:09:10Z"));
    expect(file.name).toBe("tempel-20261014080910.jpg");
    expect(file.type).toBe("image/jpeg");
    expect(file.size).toBe(10);
  });
});

describe("createImageSlots", () => {
  test("select, listeners, slot list and box", () => {
    const slots = createImageSlots();
    const seen: Array<[string | null, string | null]> = [];
    const stop = slots.onSelect((id, origin) => seen.push([id, origin]));
    slots.setSlots([slot("rows.0.still", true), slot("rows.1.logo", false)]);
    slots.select("rows.1.logo", "preview");
    slots.setBox("rows.1.logo", { left: 1, top: 2, width: 3, height: 4 });
    slots.setBox("rows.0.still", { left: 9, top: 9, width: 9, height: 9 });
    expect(get(slots)).toMatchObject({ selected: "rows.1.logo", origin: "preview", box: { left: 1, top: 2, width: 3, height: 4 } });
    expect(slots.label("rows.1.logo")).toBe("Logo baris 2");
    slots.select("rows.0.still", "panel");
    expect(get(slots).box).toBeNull();
    // A slot that leaves the document is no longer selected.
    slots.setSlots([slot("rows.1.logo", false)]);
    expect(get(slots).selected).toBeNull();
    stop();
    slots.select("rows.1.logo");
    expect(seen).toEqual([["rows.1.logo", "preview"], ["rows.0.still", "panel"], [null, null]]);
  });

  test("a paste uploads into the selected slot and reports progress and success", async () => {
    const slots = createImageSlots();
    const calls: Array<[string, string]> = [];
    let release!: () => void;
    slots.handle({ assign: (id, file) => { calls.push([id, file.type]); return new Promise<void>((resolve) => (release = resolve)); } });
    slots.setSlots([slot("rows.0.still", false), slot("rows.1.still", false)]);
    slots.select("rows.1.still");
    const done = slots.paste([png()]);
    await Bun.sleep(0);
    expect(get(slots)).toMatchObject({ busy: true, status: { tone: "busy", text: "Mengunggah gambar baris 2…" } });
    // A second paste while uploading waits.
    await slots.paste([png()]);
    expect(get(slots).status).toEqual({ tone: "hint", text: IMAGE_SLOT_MESSAGES.busy });
    release();
    await done;
    expect(calls).toEqual([["rows.1.still", "image/png"]]);
    expect(get(slots)).toMatchObject({ busy: false, status: { tone: "success", text: "Gambar baris 2 diganti." } });
  });

  test("no image, no target, a bad file or a failed upload give Indonesian messages", async () => {
    const slots = createImageSlots();
    const calls: string[] = [];
    slots.handle({ assign: async (id) => { calls.push(id); if (id === "rows.2.still") throw new Error("Hanya file gambar yang dapat diunggah."); } });
    slots.setSlots([slot("rows.0.still", false), slot("rows.1.still", true), slot("rows.2.still", true)]);
    await slots.paste([]);
    expect(get(slots).status).toEqual({ tone: "error", text: "Clipboard tidak berisi gambar." });
    await slots.paste([new File(["x"], "a.txt", { type: "text/plain" })], { source: "drop" });
    expect(get(slots).status).toEqual({ tone: "error", text: IMAGE_SLOT_MESSAGES.notImageFile });
    // Two empty slots and nothing selected: ask for a click first.
    await slots.paste([png()]);
    expect(get(slots).status).toEqual({ tone: "hint", text: "Klik kotak gambar di pratinjau dulu, lalu tempel lagi." });
    await slots.paste([png(10, "image/svg+xml")], { slot: "rows.0.still" });
    expect(get(slots).status?.text).toBe(IMAGE_SLOT_MESSAGES.format);
    await slots.paste([png()], { slot: "rows.2.still", source: "drop" });
    expect(get(slots)).toMatchObject({ selected: "rows.2.still", busy: false, status: { tone: "error", text: "Hanya file gambar yang dapat diunggah." } });
    expect(calls).toEqual(["rows.2.still"]);
  });

  test("with nothing selected and exactly one empty slot, the paste fills it", async () => {
    const slots = createImageSlots();
    const calls: string[] = [];
    slots.handle({ assign: async (id) => { calls.push(id); } });
    slots.setSlots([slot("rows.0.still", false), slot("rows.1.still", true)]);
    await slots.paste([png()]);
    expect(calls).toEqual(["rows.1.still"]);
    expect(get(slots).selected).toBe("rows.1.still");
  });

  test("without a handler nothing uploads", async () => {
    const slots = createImageSlots();
    const release = slots.handle({ assign: async () => {} });
    release();
    slots.setSlots([slot("rows.0.still", true)]);
    await slots.paste([png()]);
    expect(get(slots).status).toEqual({ tone: "error", text: IMAGE_SLOT_MESSAGES.noHandler });
  });
});
