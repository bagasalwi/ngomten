/**
 * Titles carry their emphasis as `**kata**`: that is what is saved, what the AI writes and what every
 * design reads. The title field shows the word in bold instead (editor/BoldField); this is the way
 * between the two, and between the field's own nodes and text positions.
 */
export interface BoldRun { text: string; bold: boolean }

/** As the designs read it: a pair of ** around text without a star. Any other star is just a star. */
export function toRuns(value: string): BoldRun[] {
  return value.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => (/^\*\*[^*]+\*\*$/.test(part) ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false }));
}

/** The title to save. Spaces and line breaks at the ends of a bold phrase go outside its marks. */
export function fromRuns(runs: BoldRun[]): string {
  const joined: BoldRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const last = joined[joined.length - 1];
    if (last && last.bold === run.bold) last.text += run.text;
    else joined.push({ ...run });
  }
  return joined.map(({ text, bold }) => (!bold || text.includes("*") ? text
    : text.split("\n").map((line) => { const words = line.trim(); return words ? line.replace(words, () => `**${words}**`) : line; }).join("\n"))).join("");
}

export const plainText = (value: string) => toRuns(value).map((run) => run.text).join("");
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** The runs as the field's nodes: bold words in <strong>, a line break as <br>. */
export const runsToHtml = (runs: BoldRun[]) => runs.map(({ text, bold }) => { const html = escapeHtml(text).replace(/\n/g, "<br>"); return bold ? `<strong>${html}</strong>` : html; }).join("");

const BLOCKS = new Set(["DIV", "P", "LI"]);
const isBlock = (node: Node | null): node is HTMLElement => node instanceof HTMLElement && BLOCKS.has(node.tagName);

/** Bold as the browser left it: <strong>, <b> or a style; the nearest one decides. */
function isBold(node: Node, root: HTMLElement): boolean {
  for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
    const weight = el.style.fontWeight;
    if (weight) return weight === "bold" || weight === "bolder" || Number(weight) >= 600;
    if (el.tagName === "STRONG" || el.tagName === "B") return true;
  }
  return false;
}
type Piece = { node: Node; text: string; bold: boolean };
/**
 * Every piece of text in the field, in order; a <br> and the start of a block are a "\n". A browser
 * keeps one line break more at the end of what it draws, as a <br> or a "\n", so the last line has a
 * height: that one is not part of the text.
 */
function pieces(root: HTMLElement, container: Node = root): Piece[] {
  const found: Piece[] = [];
  const last = () => found[found.length - 1] as Piece | undefined;
  const walk = (parent: Node) => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === 3) { if (node.nodeValue) found.push({ node, text: node.nodeValue, bold: isBold(node, root) }); }
      else if (node.nodeName === "BR") found.push({ node, text: "\n", bold: isBold(node, root) });
      else if (isBlock(node)) {
        const before = last();
        if (before && (isBlock(before.node) || !before.text.endsWith("\n"))) found.push({ node, text: "\n", bold: false });
        found.push(...pieces(root, node));
      } else walk(node);
    }
  };
  walk(container);
  const end = last();
  if (end && !isBlock(end.node) && end.text.endsWith("\n")) {
    if (end.text.length === 1) found.pop();
    else end.text = end.text.slice(0, -1);
  }
  return found;
}

export const readBold = (root: HTMLElement): string => fromRuns(pieces(root).map(({ text, bold }) => ({ text, bold })));
export const readPlain = (root: HTMLElement): string => pieces(root).map((piece) => piece.text).join("");
/** Draws a title in the field. A line break at the very end needs one more <br> to be seen. */
export function writeBold(root: HTMLElement, value: string) {
  root.innerHTML = runsToHtml(toRuns(value)) + (value.endsWith("\n") ? "<br>" : "");
}

/** Where the selection is, counted in the shown text; null when it is not in the field. */
export function readCaret(root: HTMLElement): { start: number; end: number } | null {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const list = pieces(root);
  const before = (container: Node, offset: number) => {
    let count = 0;
    for (const piece of list) {
      if (piece.node === container) return count + (container.nodeType === 3 ? Math.min(offset, piece.text.length) : 0);
      const place = root.ownerDocument.createRange();
      place.setStart(container, offset);
      place.collapse(true);
      // This piece starts at or after the position: everything before it has been counted.
      if (place.comparePoint(piece.node.nodeType === 3 ? piece.node : piece.node.parentNode!, piece.node.nodeType === 3 ? 0 : Array.prototype.indexOf.call(piece.node.parentNode!.childNodes, piece.node)) >= 0) return count;
      count += piece.text.length;
    }
    return count;
  };
  return { start: before(range.startContainer, range.startOffset), end: before(range.endContainer, range.endOffset) };
}

/** Selects from `start` to `end` of the shown text. */
export function placeCaret(root: HTMLElement, start: number, end = start) {
  const list = pieces(root);
  const place = (at: number): [Node, number] => {
    let count = 0;
    for (const piece of list) {
      if (piece.node.nodeType === 3 && at <= count + piece.text.length) return [piece.node, at - count];
      count += piece.text.length;
      if (piece.node.nodeType !== 3 && at === count) {
        const next = list[list.indexOf(piece) + 1];
        if (next?.node.nodeType === 3) return [next.node, 0];
        const parent = piece.node.parentNode!, index = Array.prototype.indexOf.call(parent.childNodes, piece.node);
        return isBlock(piece.node) ? [piece.node, 0] : [parent, index + 1];
      }
    }
    return [root, root.childNodes.length];
  };
  const range = root.ownerDocument.createRange();
  range.setStart(...place(Math.max(0, start)));
  range.setEnd(...place(Math.max(start, end)));
  const selection = root.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
