import { isReelsCoverTemplate, type LayerDoc, type LayerFormat } from "@ngomten/template-engine";
import { templateSize, type CatalogTemplate } from "$lib/template-catalog";

/**
 * What the Template pages put on a card. A design drawn in the builder often exists twice, once as
 * a Post and once as Reels: two templates with one name and the size behind it. They are one card
 * with a tag per size. The bank's own templates fall into families (Cahaya, Arcade, Musik, …).
 */
export type DesignRow = { id: string; name: string; doc: LayerDoc; updatedAt: string | Date };
export type DesignVersion = DesignRow & { format: LayerFormat; tag: string };
export type DesignCard = { key: string; name: string; versions: DesignVersion[] };

/** The sizes in the order a card shows them. */
export const DESIGN_FORMATS: ReadonlyArray<{ format: LayerFormat; tag: string; suffix: string }> = [
  { format: "4:5", tag: "Post 4:5", suffix: "Post" }, { format: "1:1", tag: "Post 1:1", suffix: "1:1" }, { format: "9:16", tag: "Reels 9:16", suffix: "Reels" },
];
const NAME_LIMIT = 120;
const SIZE_AT_END = /\s+\((?:post|feed|reels?|story|persegi|4:5|1:1|9:16)\)\s*$/i;

/** "Kaca · Lembar (Reels)" → "Kaca · Lembar". */
export const designBaseName = (name: string) => name.replace(SIZE_AT_END, "").trim() || name.trim();
/** The name of a design's version in another size: it lands on the same card. */
export function versionName(base: string, format: LayerFormat) {
  const suffix = ` (${DESIGN_FORMATS.find((item) => item.format === format)?.suffix ?? format})`;
  return base.slice(0, NAME_LIMIT - suffix.length) + suffix;
}

export function groupDesigns(rows: DesignRow[]): DesignCard[] {
  const cards: DesignCard[] = [];
  for (const row of rows) {
    const name = designBaseName(row.name), format = row.doc.format;
    const version: DesignVersion = { ...row, format, tag: DESIGN_FORMATS.find((item) => item.format === format)?.tag ?? format };
    const card = cards.find((item) => item.name.toLowerCase() === name.toLowerCase() && !item.versions.some((other) => other.format === format));
    if (card) card.versions.push(version);
    else cards.push({ key: row.id, name, versions: [version] });
  }
  const place = (version: DesignVersion) => DESIGN_FORMATS.findIndex((item) => item.format === version.format);
  for (const card of cards) card.versions.sort((a, b) => place(a) - place(b));
  return cards;
}

const RATIOS: Array<[number, string]> = [[9 / 16, "9:16"], [4 / 5, "4:5"], [3 / 4, "3:4"], [1, "1:1"]];
/** "Post 4:5", "Reels 9:16", "Cover Reels 9:16". */
export function templateTag(template: CatalogTemplate) {
  const { w, h } = templateSize(template);
  const ratio = RATIOS.find(([value]) => Math.abs(value - w / h) < 0.005)?.[1] ?? `${w} × ${h}`;
  return `${isReelsCoverTemplate(template.id) ? "Cover Reels" : template.type === "video" ? "Reels" : "Post"} ${ratio}`;
}

const FAMILIES: Array<[RegExp, string]> = [
  [/^tmpl_cahaya_/, "Cahaya"], [/^tmpl_arcade_/, "Arcade"], [/^tmpl_bincang_/, "Bincang"], [/^tmpl_stiker_/, "Stiker"], [/^tmpl_(music_|song_)/, "Musik"], [/^tmpl_news_/, "Berita"],
];
export const templateFamily = (template: CatalogTemplate) => FAMILIES.find(([pattern]) => pattern.test(template.id))?.[1] ?? (template.type === "video" ? "Reels" : "Gambar");
/** The bank per family, in the order the families first appear; the templates keep their own order. */
export function groupFamilies<T extends CatalogTemplate>(templates: T[]): Array<{ name: string; templates: T[] }> {
  const families = new Map<string, T[]>();
  for (const template of templates) {
    const name = templateFamily(template);
    families.set(name, [...(families.get(name) ?? []), template]);
  }
  return [...families].map(([name, list]) => ({ name, templates: list }));
}
