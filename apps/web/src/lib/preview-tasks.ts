import { isEditorTaskId } from "$lib/editor-tasks";

/**
 * Click-to-edit in the sandboxed design previews (carousel slides, single images, editorial
 * reels). The frame script finds what was clicked (the title, the badge, the source, a logo, the
 * footer, the photo) by the designs' class names and posts the task; `previewTasks` on the
 * <iframe> turns it into the `studio-task` event StudioShell listens for, so the panel shows that
 * task. Image slots keep their own click (select, paste, picker). Editor previews only.
 * A design can also name the task on an element (`data-preview-task="media"`), e.g. a reel's video
 * box or its page (Warna); the video box and the page get no hover outline.
 */
export const PREVIEW_TASK_MESSAGE = "mokusocial:preview-task";

/** Innermost match wins (a headline inside a .brand block is the headline). */
const TASK_SELECTORS: Array<[string, string]> = [
  [".headline,.rc-headline,.rl-title,.heading,.closing-handle,h1", "judul"],
  [".editorial-category-row,.badge,.category,.kicker", "kategori"],
  [".source,.credit,.byline,.rl-credit", "sumber"],
  [".summary,.caption,.quote,.quote-who,.facts,.fact,.subtitle,.note", "teks"],
  [".logo,.logos,.header-logo,.top-logos,.brand,.brand-row,.brand-mark,.fx-logo,.closing-logo,.rl-logos,.logo-tile", "logo"],
  [".footer,.mk-footer,.foot,.fx-footer", "footer"],
  [".media,.photo,.photos,.media-panel,.inset,.rl-media", "media"],
];

const SCRIPT = `<script data-preview-tasks>(()=>{const T=${JSON.stringify(PREVIEW_TASK_MESSAGE)},S=${JSON.stringify(TASK_SELECTORS)};`
  + `const task=t=>{for(let el=t&&t.nodeType===1?t:t&&t.parentElement;el&&el!==document.body;el=el.parentElement){if(el.closest("[data-slot]"))return null;if(el.dataset.previewTask)return{el,id:el.dataset.previewTask};for(const[s,id]of S)if(el.matches(s))return{el,id}}return null};`
  + `let hover=null;const mark=el=>{if(hover===el)return;if(hover)hover.removeAttribute("data-ms-task-hover");hover=el;if(el)el.setAttribute("data-ms-task-hover","")};`
  + `document.addEventListener("pointerover",e=>{const hit=task(e.target);mark(hit&&hit.id!=="media"&&hit.id!=="warna"?hit.el:null)});document.addEventListener("pointerleave",()=>mark(null));`
  + `document.addEventListener("click",e=>{const hit=task(e.target);if(hit&&parent!==window)parent.postMessage({type:T,task:hit.id},"*")})})();</script>`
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
    iframe.dispatchEvent(new CustomEvent("studio-task", { bubbles: true, detail: data.task }));
  };
  window.addEventListener("message", onMessage);
  return {
    update(next: boolean) { on = next; },
    destroy() { window.removeEventListener("message", onMessage); },
  };
}
