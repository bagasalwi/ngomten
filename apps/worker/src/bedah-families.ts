/**
 * The brief's copy for the Cahaya and Arcade templates. Each layout reads its own fields: a date, the
 * platforms, the years of a timeline, a quote and its speaker. The AI fills them only when the article
 * says so, and it never fills a score, a rating, a verdict, a duel's bars or a big number: a person
 * types those.
 */
import type { ContentBrief } from "@ngomten/shared";
import { CAHAYA_ROWS, familyAddedStyle, familyOwnPhotos, familyPage, familyPageKind, familyTakesCredit, type FamilyTemplate } from "../../../packages/template-engine/src/index";
import type { PlannedSlide, SlideRow } from "./bedah";

type Brief = Omit<ContentBrief, "images" | "webSources" | "article">;
type Row = { value: string; label: string };

const empty = (value: unknown) => value === undefined || value === null || (Array.isArray(value) ? !value.length : String(value).trim() === "");
/** Only fields still empty take the brief's copy: a person's text is never replaced. */
export function fill(content: Record<string, any>, patch: Record<string, unknown>): Record<string, any> {
  const next = { ...content };
  for (const [key, value] of Object.entries(patch)) if (!empty(value) && empty(next[key])) next[key] = value;
  return next;
}

const JUDGEMENT = /skor|nilai|rating|score|ulasan|review/i;
const factsOf = (brief: Brief) => brief.facts.filter((fact) => !JUDGEMENT.test(fact.label));
/** The first fact whose label names it, when its value is short enough for one line. Never a score or a rating. */
const factLike = (brief: Brief, label: RegExp, max: number) => factsOf(brief).find((fact) => label.test(fact.label) && fact.value.length <= max);
const WORK = /^(judul|karya|game|gim|film|anime|serial|series|manga|komik|album|lagu)\b/i;
const DATE = /tanggal|rilis|tayang|jadwal|premier/i;
const PLACE = /platform|konsol|tersedia|bioskop|streaming|kanal/i;
const EVENT = /^(acara|event|ajang|diumumkan|diungkap|diperlihatkan)\b/i;
const PERSON = /^(nama|tokoh|aktor|aktris|penulis|mangaka|sutradara|musisi|pengisi suara)\b/i;

const work = (brief: Brief, max = 48) => factLike(brief, WORK, max)?.value;
/** A date has a digit in it: "8 April 2027", never "segera". */
const date = (brief: Brief) => factsOf(brief).find((fact) => DATE.test(fact.label) && /\d/.test(fact.value) && fact.value.length <= 28);
const platforms = (brief: Brief, max: number): Row[] => (factLike(brief, PLACE, 160)?.value || "")
  .split(/\s*(?:,|;|\/|\bdan\b|&)\s*/i).map((name) => name.trim()).filter((name) => name && name.length <= 24).slice(0, max).map((label) => ({ value: "", label }));
/** Facts that name a year, oldest first: "2024: Bagian kedua" or "Bagian pertama: 2020". Fewer than two are no timeline. */
function years(brief: Brief, max: number): Row[] {
  const year = /^(19|20)\d{2}$/;
  const rows = factsOf(brief).flatMap(({ label, value }): Row[] => (year.test(label.trim()) ? [{ value: label.trim(), label: value }] : year.test(value.trim()) ? [{ value: value.trim(), label }] : []))
    .filter((row) => row.label.length <= 40).sort((a, b) => Number(a.value) - Number(b.value));
  return rows.length < 2 ? [] : rows.slice(-max);
}
/** "1950 – 2026", when the article gives both years. */
function lifetime(brief: Brief): string | undefined {
  const yearOf = (label: RegExp) => /\b(19|20)\d{2}\b/.exec(factLike(brief, label, 60)?.value || "")?.[0];
  const born = yearOf(/lahir/i), died = yearOf(/wafat|meninggal|berpulang/i);
  return born && died ? `${born} – ${died}` : undefined;
}
const release = (brief: Brief) => { const fact = date(brief); return fact && (/rilis/i.test(fact.label) ? `Rilis ${fact.value}` : fact.value); };

/** A post's (or a carousel cover's) fields, without the credit and the pictures. */
function coverCopy(template: FamilyTemplate, brief: Brief): Record<string, unknown> {
  const title = brief.cover.title || brief.headline, quote = brief.quotes[0];
  const key = `${template.design}:${template.layout}`;
  switch (key) {
    // Berita Kaca: the date and, in its bottom line, the platforms.
    case "cahaya:kaca": return { title, subtitle: date(brief)?.value, source: factLike(brief, PLACE, 44)?.value };
    case "cahaya:maskot": return { title, subtitle: factLike(brief, PLACE, 44)?.value };
    case "cahaya:tanggal": return { title: work(brief) || title, subtitle: date(brief)?.value };
    case "cahaya:kronologi": return { title, stats: years(brief, CAHAYA_ROWS.kronologi!.max) };
    case "cahaya:ringkasan": return { title, subtitle: brief.summary, nkExtra: release(brief) };
    // The words of a person, or nothing: a headline is not a quote.
    case "cahaya:kutipan": return { title: quote?.text, subtitle: quote?.by };
    case "cahaya:duka": return { title: factLike(brief, PERSON, 40)?.value, subtitle: lifetime(brief), source: work(brief) };
    // A review: only the work's name. Score, verdict and pros and cons are a person's.
    case "cahaya:ulasan": case "arcade:ulasan": return { title: work(brief) || title };
    case "arcade:rilis": return { title: work(brief) || title, subtitle: date(brief)?.value, badge: factLike(brief, EVENT, 44)?.value, stats: platforms(brief, 4) };
    case "arcade:versus": return { title, badge: work(brief) };
    case "cahaya:berita": case "cahaya:duafoto": case "arcade:dialog": return { title, subtitle: work(brief) };
    default: return { title };
  }
}

export function planFamilyPost(template: FamilyTemplate, templateId: string, first: SlideRow, input: { brief: Brief; imageIds: string[]; siteName: string }): PlannedSlide[] {
  const page = familyPage(template.design, "cover", { chLayout: template.layout, arLayout: template.layout })!;
  const content = fill(first.content, {
    ...coverCopy(template, input.brief),
    ...(familyTakesCredit(templateId, "cover") ? { source: input.siteName } : {}),
    ...(page.needsPhoto ? { image: input.imageIds[0] } : {}),
    ...(page.secondPhoto ? { secondaryImage: input.imageIds.find((id) => id !== (first.content.image || input.imageIds[0])) } : {}),
  });
  return [{ id: first.id, templateSlideType: first.templateSlideType, content }];
}

const MAX_ITEMS = 8;
/**
 * A carousel: its text pages take the brief's pages in order, the rest of them follow before the
 * closing page, and a page for one kind of fact (a number, a date, a list, a timeline) goes when the
 * article has none and nobody wrote on it. Pictures go last, to the pages that hold one of their own.
 */
export function planFamilyCarousel(template: FamilyTemplate, templateId: string, ordered: SlideRow[], input: { brief: Brief; imageIds: string[]; siteName: string }): PlannedSlide[] {
  const { brief, siteName } = input;
  const copy = brief.pages.length ? brief.pages : brief.points.map((point) => ({ title: "", body: point }));
  const planned: Array<PlannedSlide & { style?: Record<string, any> | null }> = [];
  const credit = familyTakesCredit(templateId, "textImage") ? { source: siteName } : {};
  let used = 0, texts = 0;
  const written = (row: SlideRow) => ["heading", "body", "nkNumber", "stats", "image"].some((key) => !empty(row.content[key]));

  /** Pages for one kind of fact; undefined: a text page. */
  const factCopy = (row: SlideRow): Record<string, unknown> | null | undefined => {
    const kind = familyPageKind(template, { type: "textImage", style: row.styleOverrides });
    // The article's sentence about its key number, never the number itself (a person types that).
    if (kind === "angka" || kind === "stage-data") return brief.keyNumber && !JUDGEMENT.test(brief.keyNumber.sentence) ? { body: brief.keyNumber.sentence } : null;
    if (kind === "panorama-tanggal") { const fact = date(brief); return fact ? { heading: fact.label, body: fact.value } : null; }
    if (kind === "panorama-kisi") { const stats = platforms(brief, CAHAYA_ROWS["panorama-kisi"]!.max); return stats.length ? { heading: factLike(brief, PLACE, 160)?.label, stats } : null; }
    if (kind === "panorama-linimasa") { const stats = years(brief, CAHAYA_ROWS["panorama-linimasa"]!.max); return stats.length ? { heading: work(brief) || brief.headline, stats } : null; }
    return undefined;
  };
  const addText = (row?: SlideRow) => {
    const next = copy[used];
    used++;
    if (!next && row && !written(row)) return;
    const style = row ? row.styleOverrides : familyAddedStyle(template, texts);
    texts++;
    planned.push({ id: row?.id, templateSlideType: "textImage", content: fill(row?.content || {}, { heading: next?.title, body: next?.body, ...credit }), ...(row || !style ? {} : { styleOverrides: style }), style });
  };
  const addRest = () => { while (used < Math.min(copy.length, MAX_ITEMS)) addText(); };

  const items = ordered.filter((slide) => slide.templateSlideType === "textImage");
  for (const row of ordered) {
    const type = row.templateSlideType;
    if (type === "textImage") {
      const facts = factCopy(row);
      if (facts === undefined) addText(row);
      else if (written(row)) planned.push({ id: row.id, templateSlideType: type, content: row.content, style: row.styleOverrides });
      else if (facts) planned.push({ id: row.id, templateSlideType: type, content: fill(row.content, { ...facts, ...credit }), style: row.styleOverrides });
      if (row === items[items.length - 1]) addRest();
    } else if (type === "cover") {
      planned.push({ id: row.id, templateSlideType: type, content: fill(row.content, { ...coverCopy(template, brief), ...(familyTakesCredit(templateId, "cover") ? { source: siteName } : {}) }), style: row.styleOverrides });
    } else if (type === "closing") {
      if (!items.length) addRest();
      // A Stage ends on its own big "Lanjut?".
      planned.push({ id: row.id, templateSlideType: type, content: fill(row.content, template.layout === "stage" ? {} : { cta: brief.cta }), style: row.styleOverrides });
    } else planned.push({ id: row.id, templateSlideType: type, content: row.content, style: row.styleOverrides });
  }
  if (!items.length && !ordered.some((slide) => slide.templateSlideType === "closing")) addRest();

  const free = input.imageIds.filter((id) => !planned.some((page) => page.content.image === id));
  const own = familyOwnPhotos(template, planned.map((page) => ({ type: page.templateSlideType, style: page.style })));
  return planned.map(({ style: _style, ...page }, index) => (own[index] && empty(page.content.image) && free.length ? { ...page, content: { ...page.content, image: free.shift() } } : page));
}
