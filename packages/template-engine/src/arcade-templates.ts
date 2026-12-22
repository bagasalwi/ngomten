/**
 * The Arcade family's templates (arcade.ts draws them). Imports nothing: editorial-designs.ts and
 * editorial-style.ts list them.
 *
 * The look: one post is one screen of a game. Titles, numbers and menus use the pixel face
 * Jersey 10, only at multiples of 18.67 px (its grid); explanations and credits stay in Archivo.
 * The photo is sharp and full bleed, the interface sits on it. Yellow is for the cursor, the main
 * number and one key word.
 */
export type ArcadeLayout = "dialog";
export const ARCADE_LAYOUTS: readonly ArcadeLayout[] = ["dialog"];
export const ARCADE_DIMENSIONS = { width: 1080, height: 1440 } as const;

export type ArcadeRubrik = "berita" | "rilis" | "versus" | "polling" | "ulasan" | "hottake" | "tanya" | "kyc";

type FamilyTemplate = { id: string; slug: string; name: string; layout: ArcadeLayout; modes: readonly ("single" | "carousel")[]; rubrik: ArcadeRubrik };
export const ARCADE_TEMPLATES: ReadonlyArray<FamilyTemplate> = [
  { id: "tmpl_arcade_berita", slug: "arcade-berita", name: "Arcade · Berita", layout: "dialog", modes: ["single"], rubrik: "berita" },
];
export const arcadeLayoutFor = (templateId?: string | null): ArcadeLayout | undefined => ARCADE_TEMPLATES.find((template) => template.id === templateId)?.layout;

/** Each rubrik's tile colour and its 8 × 8 icon, one string per row (# = a pixel). */
const QUESTION = [".#####..", "##...##.", ".....##.", "...###..", "...##...", "........", "...##...", "...##..."];
export const ARCADE_RUBRIKS: Record<ArcadeRubrik, { name: string; tile: string; icon: readonly string[] }> = {
  berita: { name: "Berita", tile: "#EEFF33", icon: ["...##...", "...##...", "...##...", "...##...", "...##...", "........", "...##...", "...##..."] },
  rilis: { name: "Rilis", tile: "#EEFF33", icon: ["##......", "######..", "#######.", "######..", "##......", "##......", "##......", "##......"] },
  versus: { name: "Versus", tile: "#EEFF33", icon: ["##....##", "###..###", ".######.", "..####..", "..####..", ".######.", "###..###", "##....##"] },
  polling: { name: "Polling", tile: "#EEFF33", icon: QUESTION },
  ulasan: { name: "Ulasan", tile: "#FF9ECF", icon: ["...##...", "...##...", "########", ".######.", "..####..", ".######.", ".##..##.", ".#....#."] },
  hottake: { name: "Hot Take", tile: "#FF8A3D", icon: ["...#....", "..##....", "..###.#.", ".######.", "########", "###..###", "##....##", ".##..##."] },
  tanya: { name: "Tanya", tile: "#8CEBD0", icon: QUESTION },
  kyc: { name: "Tahukah Kamu", tile: "#9EC5FF", icon: ["########", "#..##..#", "#..##..#", "#..##..#", "#..##..#", "########", "...##...", "........"] },
};

/** An icon's rows as an SVG path of one-pixel squares. */
export const pixelIconPath = (rows: readonly string[]): string =>
  rows.flatMap((row, y) => [...row].map((cell, x) => (cell === "#" ? `M${x} ${y}h1v1h-1z` : ""))).join("");

export interface ArcadeStyle { layout: ArcadeLayout; rubrik: ArcadeRubrik; autoFit: boolean }

export function resolveArcadeStyle(style: Record<string, any> | undefined, layoutFallback: ArcadeLayout = "dialog"): ArcadeStyle {
  const s = style || {};
  const layout = (ARCADE_LAYOUTS as readonly string[]).includes(s.arLayout) ? s.arLayout as ArcadeLayout : layoutFallback;
  return {
    layout,
    rubrik: typeof s.arRubrik === "string" && Object.hasOwn(ARCADE_RUBRIKS, s.arRubrik) ? s.arRubrik as ArcadeRubrik : ARCADE_TEMPLATES.find((template) => template.layout === layout)?.rubrik || "berita",
    autoFit: s.headline?.autoFit !== false,
  };
}

/** An Indonesian message for a page style the family cannot draw, else null. */
export function validateArcadeStyle(value: Record<string, any>): string | null {
  if (value.arLayout !== undefined && !(ARCADE_LAYOUTS as readonly string[]).includes(value.arLayout)) return "Tata letak Arcade tidak dikenal.";
  if (value.arRubrik !== undefined && !Object.hasOwn(ARCADE_RUBRIKS, String(value.arRubrik))) return "Rubrik Arcade tidak dikenal.";
  return null;
}

/** Editor labels per layout (cover fields); "" hides a field. Badge = the line at the bottom left. */
export const ARCADE_FIELD_LABELS: Record<ArcadeLayout, { badge: string; title: string; subtitle: string; source: string; badgePlaceholder?: string; subtitlePlaceholder?: string; sourcePlaceholder?: string }> = {
  dialog: { badge: "Acara atau asal kabar (opsional)", title: "Isi dialog (3 baris)", subtitle: "Nama game", source: "Kredit", badgePlaceholder: "Contoh: nama acara", subtitlePlaceholder: "Contoh: judul game lengkap", sourcePlaceholder: "Contoh: © pemilik karya" },
};

/** Sample words for template pictures (bank, pickers). */
export const ARCADE_SAMPLES: Record<ArcadeLayout, { headline: string; badge: string; summary: string; source: string }> = {
  dialog: { headline: "Kabar\ngame baru\nhari ini", badge: "Nama acara", summary: "Judul Game", source: "© Pemilik karya" },
};
