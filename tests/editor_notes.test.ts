import { describe, expect, test } from "bun:test";
import { groupChromeItems, noteChip, type EditorNote } from "../apps/web/src/lib/editor-layout";
import { shortProgress } from "../apps/web/src/lib/workflow";

/** The editor's one chip and one "⋯" (audit A1 and B2, 23 Dec 2026). */
const note = (id: string, tone: EditorNote["tone"], change: Partial<EditorNote> = {}): EditorNote => ({ id, tone, title: `Judul ${id}`, ...change });
const checks = (blocking: boolean, count = 1) => ({ blocking, items: Array.from({ length: count }, (_, index) => ({ message: `m${index}`, action: "Isi", onOpen() {} })) });

describe("the chip says what is most pressing", () => {
  test("nothing to say, no chip", () => { expect(noteChip([], null)).toBeNull(); });
  test("notices and what is left before publishing are counted together", () => {
    expect(noteChip([note("a", "check")], checks(false, 2))).toEqual({ tone: "check", count: 3, label: "perlu dicek" });
    expect(noteChip([], checks(true, 2))).toEqual({ tone: "blocking", count: 2, label: "perlu dilengkapi" });
    expect(noteChip([note("a", "check")], checks(true))).toEqual({ tone: "blocking", count: 2, label: "perlu dicek" });
    expect(noteChip([note("a", "error")], null)).toEqual({ tone: "blocking", count: 1, label: "perlu dicek" });
  });
  test("waiting and a quiet note are said in words, and never counted", () => {
    const busy = note("sumber", "busy", { short: "Menyiapkan konten…" }), archived = note("arsip", "info", { short: "Di Arsip" });
    expect(noteChip([archived], null)).toEqual({ tone: "info", count: 0, label: "Di Arsip" });
    expect(noteChip([archived, busy], null)).toEqual({ tone: "busy", count: 0, label: "Menyiapkan konten…" });
    expect(noteChip([archived, busy, note("a", "check")], null)).toEqual({ tone: "check", count: 1, label: "perlu dicek" });
  });
});

test("the menu's groups keep one order, whoever fills them", () => {
  const item = (label: string, group?: string) => ({ label, group, icon: "x" });
  expect(groupChromeItems([item("Layar penuh", "Tampilan"), item("Tambah desain", "Desain"), item("Sumber", "Konten"), item("Terapkan brand kit…", "Desain"), item("Hapus halaman ini", "Halaman")]).map((group) => [group.label, group.items.map((entry) => entry.label)]))
    .toEqual([["Konten", ["Sumber"]], ["Halaman", ["Hapus halaman ini"]], ["Desain", ["Tambah desain", "Terapkan brand kit…"]], ["Tampilan", ["Layar penuh"]]]);
});

test("how far a render is, in a word that fits the button", () => {
  expect(["Merender video di server… 40%", "Merender halaman 2 dari 5…", "Menyimpan halaman 3 dari 5…", "Menyiapkan render…", ""].map(shortProgress)).toEqual(["40%", "2 dari 5", "3 dari 5", "", ""]);
});
