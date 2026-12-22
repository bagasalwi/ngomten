import { ARCADE_FIELD_LABELS, ARCADE_PAGES, ARCADE_ROWS, type ArcadeKind } from "./arcade-templates";
import type { MascotPose } from "./brand";
import { CAHAYA_FIELD_LABELS, CAHAYA_ROWS, cahayaPagesFor, resolveCahayaStyle, type CahayaKind, type CahayaRows, type FamilyFieldLabels } from "./cahaya-templates";
import { familyPage, type FamilyTemplate } from "./families";

/**
 * What the editor asks for on one page of a Cahaya or Arcade output: the words for each field ("" hides
 * it), the rows it takes, its photos with the frame they fill, the arrangements it can switch to and
 * the mascot's pose. tests/family_fields.test.ts checks every page against what it draws.
 */
export interface FamilyPagePhoto { key: "image" | "secondaryImage"; label: string; aspect: number }
export interface FamilyPageEditor {
  kind: CahayaKind | ArcadeKind;
  fields: FamilyFieldLabels;
  /** The second text is a list of accounts, one per line (closing pages); empty takes the workspace's. */
  accounts: boolean;
  rows: CahayaRows | null;
  photos: FamilyPagePhoto[];
  pages: { key: "chPage" | "arPage"; value: string; options: ReadonlyArray<{ id: string; name: string }> } | null;
  /** The pose the page draws until a person picks another; null: no mascot here. */
  pose: MascotPose | null;
}

const CREDIT = { source: "Kredit", sourcePlaceholder: "Nama situs atau © pemilik karya" };
const PAGE = { badge: "", title: "Judul halaman (2 baris)", subtitle: "Isi", subtitleLong: true, ...CREDIT } as const;
const OWN_NUMBER = { number: "Nomor", numberHint: "Kosongkan untuk nomor urut otomatis." } as const;
const BIG_NUMBER = { number: "Angka besar", numberPlaceholder: "Contoh: 50%", numberHint: "Isi sendiri dari sumbernya. AI tidak mengisi angka ini, dan halaman tanpa angka belum bisa dirender." } as const;
const CLOSING = { badge: "", title: "Judul penutup", subtitle: "Akun (satu per baris)", source: "" } as const;
/** Content and closing pages; a cover's words are its layout's (CAHAYA_FIELD_LABELS, ARCADE_FIELD_LABELS). */
const PAGE_FIELDS: Partial<Record<CahayaKind | ArcadeKind, FamilyFieldLabels>> = {
  bawah: { ...PAGE, ...OWN_NUMBER },
  atas: { ...PAGE, ...OWN_NUMBER },
  angka: { ...PAGE, ...BIG_NUMBER },
  penutup: { ...CLOSING, source: "Catatan di kiri bawah (opsional)", sourcePlaceholder: "Contoh: Di TikTok: @akunanda" },
  "daftar-isi": { ...PAGE, badge: "Keterangan (opsional)", badgePlaceholder: "Contoh: tahun atau pembuatnya", title: "Nama item", subtitle: "Alasannya", source: "", ...OWN_NUMBER },
  "daftar-penutup": CLOSING,
  "panorama-teks": PAGE,
  "panorama-tanggal": { ...PAGE, subtitle: "Tanggal", subtitleLong: false, subtitlePlaceholder: "Contoh: 8 April 2027" },
  "panorama-kisi": { ...PAGE, subtitle: "" },
  "panorama-linimasa": { ...PAGE, subtitle: "" },
  "panorama-penutup": CLOSING,
  "stage-level": { ...PAGE, title: "Judul level (2 baris)", ...OWN_NUMBER, number: "Nomor level" },
  "stage-data": { ...PAGE, title: "Judul halaman", subtitle: "Arti angkanya", ...BIG_NUMBER },
  "stage-penutup": { ...CLOSING, source: "Catatan (opsional)", sourcePlaceholder: "Contoh: Di TikTok: @akunanda" },
};

const POSES: Partial<Record<CahayaKind, MascotPose>> = {
  maskot: "tunjuk", catatan: "tawa", tanya: "pikir", penutup: "sapa", "daftar-penutup": "jempol", "panorama-penutup": "hati", "reels-maskot": "tunjuk",
};
const ARCADE_POSES: Partial<Record<ArcadeKind, MascotPose>> = { tanya: "pikir", "stage-penutup": "sapa", "reels-maskot": "tunjuk" };

/** Width ÷ height of the frame each photo fills, in the pages' pixels; the rest fill a 3:4 page. */
const FRAMES: Partial<Record<CahayaKind, readonly [number, number]>> = {
  kaca: [1080, 960], bawah: [1080, 820], atas: [1080, 970], maskot: [1080, 960], tanggal: [1080, 960], kronologi: [1080, 1000], duafoto: [1080, 700],
  ringkasan: [1080, 1512], ulasan: [1080, 810], reels: [1080, 1920],
};
const ARCADE_FRAMES: Partial<Record<ArcadeKind, readonly [number, number]>> = {
  dialog: [1080, 1530], rilis: [1080, 960], versus: [750, 1000], ulasan: [1080, 810], polling: [1080, 1000], "stage-level": [1080, 980], reels: [1080, 1920],
};
/** The second photo of a page with two. */
const SECOND: Partial<Record<CahayaKind | ArcadeKind, { names: readonly [string, string]; frame: readonly [number, number] }>> = {
  duafoto: { names: ["Foto atas", "Foto bawah"], frame: [1080, 640] },
  versus: { names: ["Foto kiri", "Foto kanan"], frame: [640, 1000] },
};

/** `part`: the page's half of a Panorama's wide photo (cahayaPanorama); the right half shows the left page's. */
export function familyPageEditor(template: FamilyTemplate, slideType: string | null | undefined, style: Record<string, any> | null | undefined, part?: "kiri" | "kanan" | "utuh"): FamilyPageEditor {
  const cahaya = template.design === "cahaya";
  const own = { ...(style || {}), [cahaya ? "chLayout" : "arLayout"]: template.layout };
  const page = familyPage(template.design, slideType, own)!;
  const { kind } = page;
  const content = slideType === "textImage", closing = slideType === "closing";
  const options = !content ? [] : cahaya ? cahayaPagesFor(template.layout) : ARCADE_PAGES;
  const frame = (cahaya ? FRAMES[kind as CahayaKind] : ARCADE_FRAMES[kind as ArcadeKind]) || [1080, 1440];
  const second = page.secondPhoto ? SECOND[kind] : undefined;
  const wide = template.layout === "panorama" && part === "kiri";
  return {
    kind,
    fields: PAGE_FIELDS[kind] || (cahaya ? CAHAYA_FIELD_LABELS[template.layout] : ARCADE_FIELD_LABELS[template.layout]),
    accounts: closing,
    rows: (cahaya ? CAHAYA_ROWS[kind as CahayaKind] : ARCADE_ROWS[kind as ArcadeKind]) || null,
    photos: !page.needsPhoto || part === "kanan" ? [] : [
      { key: "image", label: second?.names[0] || (wide ? "Foto lebar (untuk dua halaman)" : "Foto"), aspect: (wide ? 2 : 1) * frame[0] / frame[1] },
      ...(second ? [{ key: "secondaryImage" as const, label: second.names[1], aspect: second.frame[0] / second.frame[1] }] : []),
    ],
    pages: options.length < 2 ? null : cahaya
      ? { key: "chPage", value: resolveCahayaStyle(own).page, options }
      : { key: "arPage", value: kind === "stage-data" ? "data" : "level", options },
    pose: (cahaya ? POSES[kind as CahayaKind] : ARCADE_POSES[kind as ArcadeKind]) || null,
  };
}
