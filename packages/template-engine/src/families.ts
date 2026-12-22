import { arcadeCarouselPages, arcadeKind, arcadeLayoutFor, arcadeNeedsPhoto, arcadePageIssue, arcadeTakesCredit, type ArcadeKind, type ArcadeLayout } from "./arcade-templates";
import { cahayaCarouselPages, cahayaKind, cahayaLayoutFor, cahayaNeedsPhoto, cahayaPageIssue, cahayaTakesCredit, type CahayaKind, type CahayaLayout } from "./cahaya-templates";

/**
 * What the Cahaya and Arcade templates have in common, for the code that makes, fills, checks and
 * renders outputs: which pages a carousel starts with, which of them hold a photo of their own, whose
 * bottom line is a credit and what stops a page's render. Other templates get a neutral answer.
 */
export type FamilyTemplate = { design: "cahaya"; layout: CahayaLayout } | { design: "arcade"; layout: ArcadeLayout };
export function familyTemplate(templateId: string | null | undefined): FamilyTemplate | null {
  const cahaya = cahayaLayoutFor(templateId || undefined);
  if (cahaya) return { design: "cahaya", layout: cahaya };
  const arcade = arcadeLayoutFor(templateId || undefined);
  return arcade ? { design: "arcade", layout: arcade } : null;
}

/** A page of the two families: whether it draws a photo, takes a second one, and what stops its render. Null for other designs. */
export function familyPage(design: string | null | undefined, slideType: string | null | undefined, style: Record<string, any> | null | undefined): {
  kind: CahayaKind | ArcadeKind; needsPhoto: boolean; secondPhoto: boolean; issue: (content: Record<string, any> | null | undefined) => string | null;
} | null {
  if (design === "cahaya") {
    const kind = cahayaKind(style, slideType);
    return { kind, needsPhoto: cahayaNeedsPhoto(slideType, style), secondPhoto: kind === "duafoto", issue: (content) => cahayaPageIssue(slideType, content, style) };
  }
  if (design === "arcade") {
    const kind = arcadeKind(style, slideType);
    return { kind, needsPhoto: arcadeNeedsPhoto(slideType, style), secondPhoto: kind === "versus", issue: (content) => arcadePageIssue(slideType, content, style) };
  }
  return null;
}

/** A page as the planners know it: its type and what it changes from the output's style. */
export interface FamilyPageSeed { type: "cover" | "textImage" | "closing"; style?: Record<string, unknown> }
const pageOf = (template: FamilyTemplate, page: { type: string; style?: Record<string, any> | null }) =>
  familyPage(template.design, page.type, { ...(page.style || {}), [template.design === "cahaya" ? "chLayout" : "arLayout"]: template.layout })!;
export const familyPageKind = (template: FamilyTemplate, page: { type: string; style?: Record<string, any> | null }) => pageOf(template, page).kind;

/** The pages a new output starts with; a single post has its cover alone. */
export const familyStartPages = (template: FamilyTemplate): FamilyPageSeed[] =>
  template.design === "cahaya" ? cahayaCarouselPages(template.layout) : arcadeCarouselPages(template.layout);

/** The style of a page added after `count` pages like it: Tahukah Kamu's glass pages take turns, a Panorama gets a text page. */
export function familyAddedStyle(template: FamilyTemplate, count: number): Record<string, unknown> | undefined {
  if (template.layout === "kyc") return { chPage: count % 2 ? "atas" : "bawah" };
  if (template.layout === "panorama") return { chPage: "teks" };
  if (template.layout === "stage") return { arPage: "level" };
  return undefined;
}

/** Per page, whether it holds a photo of its own: a Panorama's right page shows the left one's. */
export const familyOwnPhotos = (template: FamilyTemplate, pages: ReadonlyArray<{ type: string; style?: Record<string, any> | null }>): boolean[] =>
  pages.map((page, index) => pageOf(template, page).needsPhoto && !(template.layout === "panorama" && index % 2 === 1));

/** Whether the page's bottom line is a credit, so the article's site may fill it. True for every other template. */
export function familyTakesCredit(templateId: string | null | undefined, slideType: string): boolean {
  const template = familyTemplate(templateId);
  return !template || (template.design === "cahaya" ? cahayaTakesCredit(template.layout, slideType) : arcadeTakesCredit(template.layout, slideType));
}
