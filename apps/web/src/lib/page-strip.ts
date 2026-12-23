/**
 * The page strip of the photo editor: moving pages by dragging, and what undo needs once pages
 * can come and go (a page that was deleted and brought back has a new id).
 */

/**
 * One step of the photo editor's history: a page's text and look, the pages' order, a page that was
 * removed (`before`: the pages that stood before it; `done`: it is back already), or one that was added.
 */
export type PageEdit =
  | { kind: "page"; slideId: string; content: Record<string, any>; styleOverrides: Record<string, any> }
  | { kind: "order"; slideIds: string[] }
  | { kind: "removed"; page: { templateSlideType: string; content: Record<string, any>; styleOverrides: Record<string, any> }; oldId: string; before: string[]; done?: boolean }
  | { kind: "added"; slideId: string }
  /** The output's template (with its settings and name) and every page's own look, as they were before a template switch. */
  | { kind: "template"; config: Record<string, any>; templateId: string; name?: string; pageStyles: Array<{ id: string; styleOverrides: Record<string, any> }> }
  /** Several steps done as one (several pages removed or duplicated together), in the order they were done. */
  | { kind: "batch"; steps: PageEdit[] };

/** The ids with the page at `from` moved to place `to` (its place in the new order); the same array when nothing moves. */
export function movePage(ids: string[], from: number, to: number): string[] {
  if (from < 0 || from >= ids.length) return ids;
  const target = Math.max(0, Math.min(ids.length - 1, to));
  if (target === from) return ids;
  const next = ids.filter((_, index) => index !== from);
  next.splice(target, 0, ids[from]);
  return next;
}

/** The place the page at `from` lands when dropped with the pointer at `x`: after every other page whose middle the pointer has passed. */
export function dropIndex(cards: ReadonlyArray<{ left: number; width: number }>, x: number, from: number): number {
  let index = 0;
  cards.forEach((card, i) => { if (i !== from && card.left + card.width / 2 < x) index += 1; });
  return index;
}

/** The id a page answers to now (after being deleted and brought back, perhaps more than once). */
export function resolvePageId(aliases: ReadonlyMap<string, string>, id: string): string {
  let current = id;
  for (let hops = 0; hops < 50 && aliases.has(current); hops++) current = aliases.get(current)!;
  return current;
}

/** The page a removed page goes back after: the nearest of those before it that is still there. "" puts it first. */
export function pageBefore(before: string[], existing: string[], aliases: ReadonlyMap<string, string>): string {
  const here = new Set(existing);
  return [...before].reverse().map((id) => resolvePageId(aliases, id)).find((id) => here.has(id)) ?? "";
}

/** The single steps of a step, in the order they were done. */
export const singleSteps = (step: PageEdit): Array<Exclude<PageEdit, { kind: "batch" }>> => (step.kind === "batch" ? step.steps.flatMap(singleSteps) : [step]);

/** An earlier order, for the pages there are now: those of the earlier order first, in that order, then the pages added since. */
export function orderToRestore(wanted: string[], existing: string[], aliases: ReadonlyMap<string, string>): string[] {
  const here = new Set(existing);
  const first = [...new Set(wanted.map((id) => resolvePageId(aliases, id)).filter((id) => here.has(id)))];
  return [...first, ...existing.filter((id) => !first.includes(id))];
}

/**
 * The pages picked after a click on page `id`: alone ("one"), added or taken out ("toggle", Ctrl
 * or ⌘ + click; the last one stays), or everything from the page clicked before (`anchor`) to this
 * one ("range", Shift + click). The selection keeps the strip's order.
 */
export function pickPages(selection: string[], ids: string[], id: string, anchor: string, mode: "one" | "toggle" | "range"): { selection: string[]; anchor: string } {
  const inOrder = (picked: Iterable<string>) => { const set = new Set(picked); return ids.filter((item) => set.has(item)); };
  if (mode === "toggle") {
    const has = selection.includes(id);
    const next = has ? selection.filter((item) => item !== id) : [...selection, id];
    return { selection: inOrder(next.length ? next : [id]), anchor: id };
  }
  const from = ids.indexOf(anchor), to = ids.indexOf(id);
  if (mode === "range" && from >= 0 && to >= 0) return { selection: ids.slice(Math.min(from, to), Math.max(from, to) + 1), anchor };
  return { selection: [id], anchor: id };
}

/**
 * A page's look (its styleOverrides) as another page gets it: a page of the same kind takes all
 * of it; a page of another kind (an isi page after the cover) takes everything but the element
 * positions and the title's size, and keeps its own. How a Cahaya or Arcade page is arranged (chPage,
 * arPage) and its mascot's pose always stay.
 */
export function lookOnto(look: Record<string, any>, own: Record<string, any> | null | undefined, sameKind: boolean): Record<string, any> {
  const copy: Record<string, any> = JSON.parse(JSON.stringify(look || {}));
  const mine = own || {};
  for (const key of ["chPage", "arPage", "chPose"]) {
    delete copy[key];
    if (mine[key] !== undefined) copy[key] = mine[key];
  }
  if (sameKind) return copy;
  const { elementOffsets: _offsets, ...next } = copy;
  if (copy.headline || mine.headline?.fontSize !== undefined || mine.headline?.autoFit !== undefined) {
    const { fontSize: _size, autoFit: _fit, ...headline } = copy.headline || {};
    next.headline = { ...headline, ...(mine.headline?.fontSize !== undefined ? { fontSize: mine.headline.fontSize } : {}), ...(mine.headline?.autoFit !== undefined ? { autoFit: mine.headline.autoFit } : {}) };
  }
  if (mine.elementOffsets) next.elementOffsets = JSON.parse(JSON.stringify(mine.elementOffsets));
  return next;
}
