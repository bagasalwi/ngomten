/**
 * Image slots: the places in a template document that take an image (a row still, a title logo,
 * a cover photo). In the editor preview a document marks each slot (`data-slot="rows.2.still"`),
 * shows a placeholder in the empty ones and runs a small script that tells the editor which slot
 * was clicked, where it is, and what was pasted or dropped on it. Renders and exports never get any
 * of this: every helper returns "" unless the document's preview-only `imageSlots` flag is on.
 *
 * Adopting it in a template:
 *   1. take `imageSlots?: boolean` in the document input (editor preview only);
 *   2. put `imageSlotAttrs(on, { id, label, empty })` on each slot's element and
 *      `imageSlotPlaceholder(on)` inside the empty ones;
 *   3. put `imageSlotHead(on)` in <head> (styles and the frame script; it is static, so the
 *      preview's live body updates keep working).
 * The web app's `use:imageSlots` action and ImageSlotBar do the rest. Browser-safe, no DOM here.
 */

/** Frame → editor messages (select, rect, slots, paste, drop, escape). */
export const IMAGE_SLOT_MESSAGE = "mokusocial:image-slot";
/** Editor → frame commands ({ action: "select", slot }). */
export const IMAGE_SLOT_COMMAND = "mokusocial:image-slot-command";
/** The placeholder text in an empty slot. */
export const IMAGE_SLOT_PLACEHOLDER = "Klik atau Ctrl+V untuk menempel gambar";

export type ImageSlotKind = "image" | "logo";
export interface ImageSlotInfo {
  /** Dot path into the content, e.g. "rows.2.still". */
  id: string;
  /** Indonesian name for messages, e.g. "Gambar baris 3". */
  label: string;
  kind: ImageSlotKind;
  empty: boolean;
}
/** A slot's box in the frame's CSS pixels. */
export interface ImageSlotRect { left: number; top: number; width: number; height: number }

export type ImageSlotFrameMessage =
  | { type: typeof IMAGE_SLOT_MESSAGE; action: "slots"; slots: ImageSlotInfo[]; width: number }
  | { type: typeof IMAGE_SLOT_MESSAGE; action: "select" | "rect"; slot: string | null; rect: ImageSlotRect | null; width: number }
  | { type: typeof IMAGE_SLOT_MESSAGE; action: "paste" | "drop"; slot: string | null; files: File[]; text: boolean }
  | { type: typeof IMAGE_SLOT_MESSAGE; action: "escape" };

const SLOT_ID = /^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+){0,5}$/;
/** A well-formed slot id (dot path of short keys and indexes). */
export const isImageSlotId = (value: unknown): value is string => typeof value === "string" && value.length <= 80 && SLOT_ID.test(value);

const escAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Attributes for a slot's element (with a leading space), or "" outside the editor preview. */
export function imageSlotAttrs(enabled: boolean | undefined, slot: { id: string; label: string; empty: boolean; kind?: ImageSlotKind }): string {
  if (!enabled) return "";
  if (!isImageSlotId(slot.id)) throw new Error(`Invalid image slot id: ${slot.id}`);
  return ` data-slot="${slot.id}" data-slot-label="${escAttr(slot.label)}" data-slot-kind="${slot.kind || "image"}"${slot.empty ? " data-slot-empty" : ""}`;
}

/** The placeholder for an empty slot (fills its positioned parent), or "" outside the editor preview. */
export function imageSlotPlaceholder(enabled: boolean | undefined, style = ""): string {
  if (!enabled) return "";
  return `<div class="ms-slot-ph" aria-hidden="true"${style ? ` style="${escAttr(style)}"` : ""}><svg viewBox="0 0 24 24" width="1.6em" height="1.6em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 8h.01"/><path d="M12.5 21H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6.5"/><path d="m3 16 5-5c.928-.893 2.072-.893 3 0l4 4"/><path d="m14 14 1-1c.67-.644 1.45-.824 2.182-.54"/><path d="M16 19h6"/><path d="M19 16v6"/></svg><span>${IMAGE_SLOT_PLACEHOLDER}</span></div>`;
}

const SLOT_CSS = `[data-slot]{cursor:pointer}[data-slot]:hover:not(:has([data-slot]:hover)),[data-slot].ms-slot-over{outline:.45cqw dashed rgba(255,255,255,.85);outline-offset:-.9cqw}.ms-slot-ph{position:absolute;display:flex;align-items:center;justify-content:center;gap:.5em;padding:.5em .8em;border:.25cqw dashed rgba(255,255,255,.8);border-radius:1.2cqw;background:rgba(10,14,24,.55);color:#fff;font:700 2.3cqw/1.2 Inter,Arial,sans-serif;text-align:left;text-wrap:balance;pointer-events:none;z-index:1}.ms-slot-ph svg{flex:none}`;

/**
 * Frame side: reports the slot list and the selected slot's box (on load, on body updates and
 * resizes), posts clicks, Escape, and image files pasted or dropped on the document. Takes
 * { type: IMAGE_SLOT_COMMAND, action: "select", slot } from its parent only.
 */
function slotScript(): string {
  return `<script data-image-slots>(()=>{const T=${JSON.stringify(IMAGE_SLOT_MESSAGE)},C=${JSON.stringify(IMAGE_SLOT_COMMAND)};let selected=null,raf=0,last="",lastRect="";const post=m=>{try{if(parent!==window)parent.postMessage(Object.assign({type:T},m),"*")}catch{}};const all=()=>Array.from(document.querySelectorAll("[data-slot]"));const find=id=>id?all().find(e=>e.dataset.slot===id)||null:null;const box=el=>{if(!el)return null;const r=el.getBoundingClientRect();return{left:r.left,top:r.top,width:r.width,height:r.height}};const report=()=>{raf=0;if(!document.body)return;const slots=all().map(e=>({id:e.dataset.slot,label:e.dataset.slotLabel||"",kind:e.dataset.slotKind==="logo"?"logo":"image",empty:e.hasAttribute("data-slot-empty")}));const key=JSON.stringify(slots)+innerWidth;if(key!==last){last=key;post({action:"slots",slots,width:innerWidth})}if(selected){const rect=box(find(selected)),k=JSON.stringify(rect);if(k!==lastRect){lastRect=k;post({action:"rect",slot:selected,rect,width:innerWidth})}}};const schedule=()=>{if(!raf)raf=requestAnimationFrame(report)};const slotOf=t=>t&&t.closest?t.closest("[data-slot]"):null;const files=dt=>{if(!dt)return[];const out=Array.from(dt.files||[]);if(!out.length)for(const item of Array.from(dt.items||[]))if(item.kind==="file"){const f=item.getAsFile();if(f)out.push(f)}return out.filter(f=>/^image\\//.test(f.type))};const hasFiles=dt=>!!dt&&Array.from(dt.types||[]).includes("Files");let over=null;const mark=el=>{if(over===el)return;if(over)over.classList.remove("ms-slot-over");over=el;if(el)el.classList.add("ms-slot-over")};document.addEventListener("click",e=>{const el=slotOf(e.target);selected=el?el.dataset.slot:null;lastRect="";post({action:"select",slot:selected,rect:box(el),width:innerWidth})});document.addEventListener("keydown",e=>{if(e.key==="Escape")post({action:"escape"})});document.addEventListener("paste",e=>{const dt=e.clipboardData;e.preventDefault();post({action:"paste",slot:selected,files:files(dt),text:!!dt&&Array.from(dt.types||[]).some(t=>t.startsWith("text/"))})});document.addEventListener("dragover",e=>{if(!hasFiles(e.dataTransfer))return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect="copy";mark(slotOf(e.target))});document.addEventListener("dragleave",e=>{if(!e.relatedTarget)mark(null)});document.addEventListener("drop",e=>{if(!hasFiles(e.dataTransfer))return;e.preventDefault();const el=slotOf(e.target);mark(null);post({action:"drop",slot:el?el.dataset.slot:null,files:files(e.dataTransfer),text:false})});addEventListener("message",e=>{const d=e.data;if(e.source!==parent||!d||d.type!==C||d.action!=="select")return;selected=typeof d.slot==="string"?d.slot:null;lastRect="";last="";schedule()});new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true,attributes:true});addEventListener("resize",schedule);addEventListener("load",schedule);if(document.fonts)document.fonts.ready.then(schedule);schedule()})();</script>`;
}

/** Styles and the frame script for <head>, or "" outside the editor preview. */
export function imageSlotHead(enabled: boolean | undefined): string {
  return enabled ? `<style data-image-slots>${SLOT_CSS}</style>${slotScript()}` : "";
}

const finite = (value: unknown) => typeof value === "number" && Number.isFinite(value);
function readRect(value: unknown): ImageSlotRect | null | undefined {
  if (value === null) return null;
  const r = value as Record<string, unknown>;
  if (!r || typeof r !== "object" || !finite(r.left) || !finite(r.top) || !finite(r.width) || !finite(r.height) || (r.width as number) < 0 || (r.height as number) < 0) return undefined;
  return { left: r.left as number, top: r.top as number, width: r.width as number, height: r.height as number };
}

/**
 * A frame message checked for type and shape, or null. The caller also checks that it came from
 * its own frame's window (`event.source === iframe.contentWindow`).
 */
export function readImageSlotMessage(data: unknown): ImageSlotFrameMessage | null {
  const d = data as Record<string, any>;
  if (!d || typeof d !== "object" || d.type !== IMAGE_SLOT_MESSAGE) return null;
  const slot = d.slot === null || d.slot === undefined ? null : isImageSlotId(d.slot) ? d.slot : undefined;
  switch (d.action) {
    case "escape":
      return { type: IMAGE_SLOT_MESSAGE, action: "escape" };
    case "slots": {
      if (!Array.isArray(d.slots) || d.slots.length > 64 || !finite(d.width)) return null;
      const slots: ImageSlotInfo[] = [];
      for (const s of d.slots) {
        if (!s || !isImageSlotId(s.id) || typeof s.label !== "string" || typeof s.empty !== "boolean") return null;
        slots.push({ id: s.id, label: s.label.slice(0, 80), kind: s.kind === "logo" ? "logo" : "image", empty: s.empty });
      }
      return { type: IMAGE_SLOT_MESSAGE, action: "slots", slots, width: d.width };
    }
    case "select":
    case "rect": {
      const rect = readRect(d.rect);
      if (slot === undefined || rect === undefined || !finite(d.width) || (d.action === "rect" && !slot)) return null;
      return { type: IMAGE_SLOT_MESSAGE, action: d.action, slot, rect, width: d.width };
    }
    case "paste":
    case "drop": {
      if (slot === undefined || !Array.isArray(d.files) || d.files.length > 16) return null;
      const files = typeof File === "undefined" ? [] : d.files.filter((file: unknown): file is File => file instanceof File);
      if (files.length !== d.files.length) return null;
      return { type: IMAGE_SLOT_MESSAGE, action: d.action, slot, files, text: d.text === true };
    }
    default:
      return null;
  }
}
