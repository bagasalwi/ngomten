import { isEditorTaskId, taskForPart, type EditorTaskId } from "$lib/editor-tasks";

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

/** The task of an element in a preview document: its own data-preview-task, else the innermost match. */
export function taskOfElement(target: Element | null | undefined): EditorTaskId | null {
  for (let el: Element | null | undefined = target; el && el.tagName !== "BODY" && el.tagName !== "HTML"; el = el.parentElement) {
    if (el.closest("[data-slot]")) return null;
    const named = (el as HTMLElement).dataset?.previewTask;
    if (named) return isEditorTaskId(named) ? named : null;
    for (const [selector, id] of TASK_SELECTORS) if (el.matches(selector)) return id as EditorTaskId;
  }
  return null;
}

/**
 * What is drawn under a page point in same-origin preview frames (sandbox="allow-same-origin", no
 * scripts), the top frame first. Frames scaled by the preview shell are measured back to their own px.
 */
export function taskAtPoint(frames: ReadonlyArray<HTMLIFrameElement | null | undefined>, clientX: number, clientY: number): EditorTaskId | null {
  for (const frame of frames) {
    let doc: Document | null = null;
    try { doc = frame?.contentDocument ?? null; } catch { doc = null; }
    if (!frame || !doc) continue;
    const rect = frame.getBoundingClientRect();
    if (!rect.width || !frame.offsetWidth) continue;
    const k = frame.offsetWidth / rect.width;
    const task = taskOfElement(doc.elementFromPoint((clientX - rect.left) * k, (clientY - rect.top) * k));
    if (task) return task;
  }
  return null;
}

/**
 * A press on a drag layer that ended without moving: the part drawn under the pointer (the card's
 * title, badge, credit…) when there is one, else the layer's own task. StudioShell shows it.
 */
export function requestTaskAt(from: Element | null | undefined, frames: ReadonlyArray<HTMLIFrameElement | null | undefined>, event: { clientX: number; clientY: number }, part: string, label = "") {
  const id = taskAtPoint(frames, event.clientX, event.clientY) ?? taskForPart(part, label);
  if (from && id) from.dispatchEvent(new CustomEvent("studio-task", { bubbles: true, detail: id }));
}

const SCRIPT = `<script data-preview-tasks>(()=>{const T=${JSON.stringify(PREVIEW_TASK_MESSAGE)},S=${JSON.stringify(TASK_SELECTORS)};`
  + `const task=t=>{for(let el=t&&t.nodeType===1?t:t&&t.parentElement;el&&el!==document.body;el=el.parentElement){if(el.closest("[data-slot]"))return null;if(el.dataset.previewTask)return{el,id:el.dataset.previewTask};for(const[s,id]of S)if(el.matches(s))return{el,id}}return null};`
  + `let hover=null;const mark=el=>{if(hover===el)return;if(hover)hover.removeAttribute("data-ms-task-hover");hover=el;if(el)el.setAttribute("data-ms-task-hover","")};`
  + `document.addEventListener("pointerover",e=>{const hit=task(e.target);mark(hit&&hit.id!=="media"&&hit.id!=="warna"?hit.el:null)});document.addEventListener("pointerleave",()=>mark(null));`
  + `document.addEventListener("click",e=>{const hit=task(e.target);if(hit&&parent!==window)parent.postMessage({type:T,task:hit.id,layer:hit.el.dataset.layer||""},"*")})})();</script>`
  + `<style data-preview-tasks>[data-ms-task-hover]{cursor:pointer;outline:.3cqw dashed currentColor;outline-offset:.6cqw;border-radius:.4cqw}</style>`;

/** Adds the click script to a preview document's <head>. */
export function withPreviewTasks(html: string): string {
  const at = html.indexOf("</head>");
  return at < 0 ? html : html.slice(0, at) + SCRIPT + html.slice(at);
}

/** On the preview <iframe>: its task clicks become `studio-task` events (bubbling to StudioShell). */
export function previewTasks(iframe: HTMLIFrameElement, enabled: boolean) {
  let on = enabled;
  const onMessage = (event: MessageEvent) => {
    const data = event.data;
    if (!on || event.source !== iframe.contentWindow || !data || data.type !== PREVIEW_TASK_MESSAGE || !isEditorTaskId(data.task)) return;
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
