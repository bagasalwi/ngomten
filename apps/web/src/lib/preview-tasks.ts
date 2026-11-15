import { isEditorTaskId, taskForPart, type EditorTaskId } from "$lib/editor-tasks";
import { lockedNote, requestCanvasNote } from "$lib/canvas-note";
import { INLINE_EDIT_EVENT, hasWords, isDoublePress, isInlineTextTask, requestInlineEdit, type InlineEditTarget, type Press } from "$lib/inline-edit";

/**
 * Click-to-edit in the sandboxed design previews (carousel slides, single images, editorial
 * reels). The frame script finds what was clicked (the title, the badge, the source, a logo, the
 * footer, the photo) by the designs' class names and posts the task; `previewTasks` on the
 * <iframe> turns it into the `studio-task` event StudioShell listens for, so the panel shows that
 * task. Image slots keep their own click (select, paste, picker). Editor previews only.
 * A design can also name the task on an element (`data-preview-task="media"`), e.g. a reel's video
 * box or its page (Warna); the video box and the page get no hover outline.
 *
 * The reels designs (Reels Card, Music, Highlight, Reels designs) draw in same-origin frames under
 * drag layers: `taskAtPoint` reads what is drawn under the pointer there, so a click on the card's
 * title opens Judul rather than Kartu (requestTaskAt).
 */
export const PREVIEW_TASK_MESSAGE = "mokusocial:preview-task";
/** The DOM event that carries the id of a builder design's layer clicked in a preview (bubbles from the frame). */
export const PREVIEW_LAYER_EVENT = "studio-layer";

/** Innermost match wins (a headline inside a .brand block is the headline). */
const TASK_SELECTORS: Array<[string, string]> = [
  [".headline,.rc-headline,.rl-title,.heading,.closing-handle,h1", "judul"],
  [".editorial-category-row,.badge,.category,.kicker", "kategori"],
  [".source,.credit,.byline,.rl-credit", "sumber"],
  [".summary,.caption,.quote,.quote-who,.facts,.fact,.subtitle,.note", "teks"],
  [".logo,.logos,.header-logo,.top-logos,.brand,.brand-row,.brand-mark,.fx-logo,.closing-logo,.rl-logos,.logo-tile", "logo"],
  [".footer,.mk-footer,.foot,.fx-footer", "footer"],
  [".media,.photo,.photos,.media-panel,.inset,.rl-media", "media"],
  // The reels designs' parts by id (reels-card.ts, music-lyrics.ts, music-layouts-html.ts, reels-designs-html.ts, highlight.ts).
  ["#music-title,#ml-title,#ml-headline,#ml-header,#ml-tategaki,#ml-pill,#rc-headline,#hl-headline", "judul"],
  ["#rq-text,#rq-quote,#rq-sub,#rq-original,#rq-mark,#rc-label-a,#rc-label-b,#rc-vs,#rc-caption,#ml-note,[data-unit]", "teks"],
  ["#music-credit,#ml-credit,#ml-credit-block,#rq-credit", "sumber"],
  ["#reels-logo,#music-logo,#ml-logo,#rd-logo,#hl-logos", "logo"],
  ["#rf-footer,#ml-footer,#hl-footer", "footer"],
  ["#reels-card,#music-card,#rf-card,#ml-player", "kartu"],
  [".reels-insert", "sisipan"],
  ["#ml-record", "media"],
];

/** The part of a design an element belongs to, with its task: its own data-preview-task, else the innermost match. */
export function taskHit(target: Element | null | undefined): { el: HTMLElement; id: EditorTaskId } | null {
  for (let el: Element | null | undefined = target; el && el.tagName !== "BODY" && el.tagName !== "HTML"; el = el.parentElement) {
    if (el.closest("[data-slot]")) return null;
    const named = (el as HTMLElement).dataset?.previewTask;
    if (named) return isEditorTaskId(named) ? { el: el as HTMLElement, id: named } : null;
    for (const [selector, id] of TASK_SELECTORS) if (el.matches(selector)) return { el: el as HTMLElement, id: id as EditorTaskId };
  }
  return null;
}

/** The task of an element in a preview document. */
export const taskOfElement = (target: Element | null | undefined): EditorTaskId | null => taskHit(target)?.id ?? null;

/**
 * What is drawn under a page point in same-origin preview frames (sandbox="allow-same-origin", no
 * scripts), the top frame first. Frames scaled by the preview shell are measured back to their own px.
 */
export function hitAtPoint(frames: ReadonlyArray<HTMLIFrameElement | null | undefined>, clientX: number, clientY: number): { el: HTMLElement; id: EditorTaskId; frame: HTMLIFrameElement } | null {
  for (const frame of frames) {
    let doc: Document | null = null;
    try { doc = frame?.contentDocument ?? null; } catch { doc = null; }
    if (!frame || !doc) continue;
    const rect = frame.getBoundingClientRect();
    if (!rect.width || !frame.offsetWidth) continue;
    const k = frame.offsetWidth / rect.width;
    const hit = taskHit(doc.elementFromPoint((clientX - rect.left) * k, (clientY - rect.top) * k));
    if (hit) return { ...hit, frame };
  }
  return null;
}
export const taskAtPoint = (frames: ReadonlyArray<HTMLIFrameElement | null | undefined>, clientX: number, clientY: number): EditorTaskId | null =>
  hitAtPoint(frames, clientX, clientY)?.id ?? null;

/**
 * A press on a drag layer that ended without moving: the part drawn under the pointer (the card's
 * title, badge, credit…) when there is one, else the layer's own task. StudioShell shows it.
 */
export function requestTaskAt(from: Element | null | undefined, frames: ReadonlyArray<HTMLIFrameElement | null | undefined>, event: { clientX: number; clientY: number }, part: string, label = "") {
  const hit = hitAtPoint(frames, event.clientX, event.clientY);
  const id = hit?.id ?? taskForPart(part, label);
  if (from && id) from.dispatchEvent(new CustomEvent("studio-task", { bubbles: true, detail: id }));
  // The second press of a double click on a text: typing in place (inline-edit.ts).
  const press: Press = { x: event.clientX, y: event.clientY, t: typeof performance !== "undefined" ? performance.now() : Date.now() };
  const double = isDoublePress(lastPress, press);
  lastPress = double ? null : press;
  if (double && hit) { const text = textHit(hit); requestInlineEdit(from, text.el, text.id, hit.frame); }
}
/** A decoration of a text (the quote's big mark) stands for the text it belongs to: the part around it with the same task. */
function textHit<T extends { el: HTMLElement; id: EditorTaskId }>(hit: T): T {
  if (hasWords(hit.el.textContent)) return hit;
  const around = taskHit(hit.el.parentElement);
  return around && around.id === hit.id && hasWords(around.el.textContent) ? { ...hit, ...around } : hit;
}
let lastPress: Press | null = null;

/** A double click on a preview whose presses do not go through requestTaskAt (Highlight's text layers): typing in place on the text under the pointer. */
export function requestInlineEditAt(from: Element | null | undefined, frames: ReadonlyArray<HTMLIFrameElement | null | undefined>, event: { clientX: number; clientY: number }): boolean {
  const hit = hitAtPoint(frames, event.clientX, event.clientY);
  if (!hit) return false;
  const text = textHit(hit);
  return requestInlineEdit(from, text.el, text.id, hit.frame);
}

const SCRIPT = `<script data-preview-tasks>(()=>{const T=${JSON.stringify(PREVIEW_TASK_MESSAGE)},S=${JSON.stringify(TASK_SELECTORS)};`
  + `const task=t=>{for(let el=t&&t.nodeType===1?t:t&&t.parentElement;el&&el!==document.body;el=el.parentElement){if(el.closest("[data-slot]"))return null;if(el.dataset.previewTask)return{el,id:el.dataset.previewTask};for(const[s,id]of S)if(el.matches(s))return{el,id}}return null};`
  + `let hover=null;const mark=el=>{if(hover===el)return;if(hover)hover.removeAttribute("data-ms-task-hover");hover=el;if(el)el.setAttribute("data-ms-task-hover","")};`
  + `document.addEventListener("pointerover",e=>{const hit=task(e.target);mark(hit&&hit.id!=="media"&&hit.id!=="warna"?hit.el:null)});document.addEventListener("pointerleave",()=>mark(null));`
  + `document.addEventListener("click",e=>{const hit=task(e.target);if(hit&&parent!==window)parent.postMessage({type:T,task:hit.id,layer:hit.el.dataset.layer||""},"*")});`
  // A pull on a part (mouse or pen; a finger scrolls the page): these designs place their parts themselves, so the frame says which part was pulled and the editor explains (canvas-note.ts).
  + `let dn=null;document.addEventListener("pointerdown",e=>{const hit=e.button===0&&e.pointerType!=="touch"?task(e.target):null;dn=hit&&hit.id!=="warna"&&!hit.el.dataset.layer?{id:hit.id,x:e.clientX,y:e.clientY}:null});`
  + `document.addEventListener("pointermove",e=>{if(!dn||!(e.buttons&1)||Math.hypot(e.clientX-dn.x,e.clientY-dn.y)<Math.max(8,innerWidth*.03))return;if(parent!==window)parent.postMessage({type:T,task:dn.id,layer:"",locked:true},"*");dn=null});document.addEventListener("pointerup",()=>{dn=null});`
  // A double click on a text: the frame says where the text is and how it is set (typing in place, inline-edit.ts).
  + `document.addEventListener("dblclick",e=>{let hit=task(e.target);if(!hit||parent===window)return;const W=/[\\p{L}\\p{N}]/u;if(!W.test(hit.el.textContent||"")){const up=task(hit.el.parentElement);if(up&&up.id===hit.id&&W.test(up.el.textContent||""))hit=up}const el=hit.el,r=el.getBoundingClientRect(),deep=n=>{for(const c of n.childNodes)if(c.nodeType===3&&W.test(c.nodeValue))return n;for(const c of n.children){const d=deep(c);if(d)return d}return null},st=deep(el)||el,cs=getComputedStyle(st),bs=el.offsetWidth>=st.offsetWidth?el:st,br=bs===el?r:bs.getBoundingClientRect(),s=bs.offsetWidth&&br.width?br.width/bs.offsetWidth:1,px=v=>v==="normal"?0:(parseFloat(v)||0)*s;`
  + `parent.postMessage({type:T,task:hit.id,layer:"",edit:{text:(el.innerText||el.textContent||"").trim(),left:r.left,top:r.top,width:r.width,height:r.height,fontSize:(parseFloat(cs.fontSize)||16)*s,lineHeight:px(cs.lineHeight),letterSpacing:px(cs.letterSpacing),fontFamily:cs.fontFamily,fontWeight:cs.fontWeight,color:cs.color,textAlign:cs.textAlign,uppercase:cs.textTransform==="uppercase"}},"*")})})();</script>`
  + `<style data-preview-tasks>[data-ms-task-hover]{cursor:pointer;outline:.3cqw dashed currentColor;outline-offset:.6cqw;border-radius:.4cqw}</style>`;

/** Adds the click script to a preview document's <head>. */
export function withPreviewTasks(html: string): string {
  const at = html.indexOf("</head>");
  return at < 0 ? html : html.slice(0, at) + SCRIPT + html.slice(at);
}

/** What a sandboxed frame reported about a double-clicked text, in page pixels; null when it is not a text or the numbers are not usable. */
export function inlineTargetFromFrame(iframe: HTMLIFrameElement, task: EditorTaskId, edit: Record<string, unknown>): InlineEditTarget | null {
  const n = (key: string) => (typeof edit[key] === "number" && Number.isFinite(edit[key] as number) ? (edit[key] as number) : NaN);
  const text = typeof edit.text === "string" ? edit.text.slice(0, 2000) : "";
  const shown = iframe.getBoundingClientRect();
  const k = iframe.offsetWidth ? shown.width / iframe.offsetWidth : 1;
  const box = [n("left"), n("top"), n("width"), n("height"), n("fontSize")];
  if (!isInlineTextTask(task) || box.some((value) => Number.isNaN(value)) || !(box[2] > 0) || !(box[3] > 0)) return null;
  const word = (key: string, fallback: string) => (typeof edit[key] === "string" ? (edit[key] as string).slice(0, 200) : fallback);
  return {
    task, text, left: shown.left + box[0] * k, top: shown.top + box[1] * k, width: box[2] * k, height: box[3] * k, fontSize: box[4] * k,
    lineHeight: (n("lineHeight") || 0) * k, letterSpacing: (n("letterSpacing") || 0) * k,
    fontFamily: word("fontFamily", "inherit"), fontWeight: word("fontWeight", "400"), color: word("color", "rgb(0, 0, 0)"), textAlign: word("textAlign", "left"), uppercase: edit.uppercase === true,
  };
}

/** On the preview <iframe>: its task clicks become `studio-task` events (bubbling to StudioShell). */
export function previewTasks(iframe: HTMLIFrameElement, enabled: boolean) {
  let on = enabled;
  const onMessage = (event: MessageEvent) => {
    const data = event.data;
    if (!on || event.source !== iframe.contentWindow || !data || data.type !== PREVIEW_TASK_MESSAGE || !isEditorTaskId(data.task)) return;
    // A part was pulled: nothing moves in these designs; the note says so.
    if (data.locked === true) { requestCanvasNote(iframe, lockedNote(data.task)); return; }
    if (data.edit) {
      // A double click on a text: the frame's own pixels become the page's (the frame is drawn scaled).
      const target = inlineTargetFromFrame(iframe, data.task, data.edit);
      if (target) iframe.dispatchEvent(new CustomEvent(INLINE_EDIT_EVENT, { bubbles: true, detail: target }));
      return;
    }
    // Builder designs name the layer that was clicked: the editor opens that element's controls in the panel.
    if (typeof data.layer === "string" && data.layer) iframe.dispatchEvent(new CustomEvent(PREVIEW_LAYER_EVENT, { bubbles: true, detail: data.layer }));
    iframe.dispatchEvent(new CustomEvent("studio-task", { bubbles: true, detail: data.task }));
  };
  window.addEventListener("message", onMessage);
  return {
    update(next: boolean) { on = next; },
    destroy() { window.removeEventListener("message", onMessage); },
  };
}
