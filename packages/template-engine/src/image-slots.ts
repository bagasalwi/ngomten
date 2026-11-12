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
 *
 * Slides of the editorial image designs (Single Image, News Poster, Classic White, Spotlight, News
 * New, Kartu Fakta, Cinema, Editorial Notes, Editorial V1) use `slides.<slideId>.<key>` ids
 * (slideSlotId; keys image, secondaryImage, tertiaryImage and footer). An optional empty slot (an
 * inset, a second source) shows as a small "+ label" button instead of a placeholder, so the
 * preview keeps the composition the render has.
 */

/** Frame → editor messages (select, rect, slots, paste, drop, escape). */
export const IMAGE_SLOT_MESSAGE = "mokusocial:image-slot";
/** Editor → frame commands ({ action: "select", slot }). */
export const IMAGE_SLOT_COMMAND = "mokusocial:image-slot-command";
/** The placeholder text in an empty slot. */
export const IMAGE_SLOT_PLACEHOLDER = "Klik atau Ctrl+V untuk menempel gambar";
/** The same on a touch screen (no Ctrl+V, no click); the frame shows the one that fits the device. */
export const IMAGE_SLOT_PLACEHOLDER_TOUCH = "Ketuk untuk memilih gambar";

/** "image": a content image; "logo" and "footer": branding uploads (title logo, custom footer). */
export type ImageSlotKind = "image" | "logo" | "footer";
export interface ImageSlotInfo {
  /** Dot path into the content, e.g. "rows.2.still" or "slides.<slideId>.image". */
  id: string;
  /** Indonesian name for messages, e.g. "Gambar baris 3". */
  label: string;
  kind: ImageSlotKind;
  empty: boolean;
  /**
   * An empty slot the design does without (an inset, a second or third source, a footer): a paste
   * with nothing selected never lands in it on its own (pasteTarget).
   */
  optional?: boolean;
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
export function imageSlotAttrs(enabled: boolean | undefined, slot: { id: string; label: string; empty: boolean; kind?: ImageSlotKind; optional?: boolean }): string {
  if (!enabled) return "";
  if (!isImageSlotId(slot.id)) throw new Error(`Invalid image slot id: ${slot.id}`);
  return ` data-slot="${slot.id}" data-slot-label="${escAttr(slot.label)}" data-slot-kind="${slot.kind || "image"}"${slot.empty ? " data-slot-empty" : ""}${slot.optional ? " data-slot-optional" : ""}`;
}

const ICON_IMAGE = `<svg viewBox="0 0 24 24" width="1.6em" height="1.6em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 8h.01"/><path d="M12.5 21H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6.5"/><path d="m3 16 5-5c.928-.893 2.072-.893 3 0l4 4"/><path d="m14 14 1-1c.67-.644 1.45-.824 2.182-.54"/><path d="M16 19h6"/><path d="M19 16v6"/></svg>`;
const ICON_PLUS = `<svg viewBox="0 0 24 24" width="1.2em" height="1.2em" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>`;

/**
 * Placeholder sizes: "lg" for a photo area (a large icon over the text: about 14 px text and a
 * 42 px icon in a 360 px preview), "md" for a row or a strip (the icon beside the text).
 */
export type ImageSlotPlaceholderSize = "lg" | "md";

/** The placeholder for an empty slot (fills its positioned parent), or "" outside the editor preview. */
export function imageSlotPlaceholder(enabled: boolean | undefined, style = "", size: ImageSlotPlaceholderSize = "md"): string {
  if (!enabled) return "";
  return `<div class="ms-slot-ph${size === "lg" ? " ms-slot-ph--lg" : ""}" aria-hidden="true"${style ? ` style="${escAttr(style)}"` : ""}>${ICON_IMAGE}<span class="ms-ph-fine">${IMAGE_SLOT_PLACEHOLDER}</span><span class="ms-ph-touch">${IMAGE_SLOT_PLACEHOLDER_TOUCH}</span></div>`;
}

/**
 * An optional empty slot as a small "+ label" button over the design (an inset, a second source),
 * so the composition stays what the render shows. "" outside the editor preview.
 */
export function imageSlotAddButton(enabled: boolean | undefined, slot: { id: string; label: string; kind?: ImageSlotKind; optional?: boolean }): string {
  if (!enabled) return "";
  return `<div class="ms-slot-add"${imageSlotAttrs(true, { optional: true, ...slot, empty: true })}>${ICON_PLUS}<span>${escAttr(slot.label)}</span></div>`;
}

/** A row of add buttons (imageSlotAddButton) placed by `style` in a positioned box; "" without buttons. */
export function imageSlotAddRow(buttons: string, style: string): string {
  return buttons ? `<div class="ms-slot-adds" style="${escAttr(style)}">${buttons}</div>` : "";
}

// Hover: a dashed white line over a dark ring, so it shows on light and dark designs alike.
const SLOT_CSS = `[data-slot]{cursor:pointer}[data-slot]:hover:not(:has([data-slot]:hover)),[data-slot].ms-slot-over{outline:.45cqw dashed rgba(255,255,255,.95);outline-offset:-.9cqw;box-shadow:inset 0 0 0 1.35cqw rgba(17,17,15,.28)}`
  + `.ms-slot-ph{position:absolute;display:flex;align-items:center;justify-content:center;gap:.55em;padding:.6em .9em;border:.3cqw dashed rgba(255,255,255,.85);border-radius:1.4cqw;background:rgba(10,14,24,.66);color:#fff;font:700 3cqw/1.2 Inter,Arial,sans-serif;text-align:left;text-wrap:balance;overflow:hidden;pointer-events:none;z-index:1}.ms-slot-ph svg{flex:none;width:2.1em;height:2.1em}`
  + `.ms-slot-ph--lg{flex-direction:column;gap:.7em;padding:1em 1.4em;font-size:3.9cqw;text-align:center;border-width:.4cqw}.ms-slot-ph--lg svg{width:3em;height:3em}.ms-slot-ph--lg span{max-width:16em}`
  // A large placeholder sits in the upper third of its slot, clear of a title drawn low on the photo.
  + `.ms-slot-ph--lg::before{content:"";flex:1 1 0}.ms-slot-ph--lg::after{content:"";flex:2 1 0}`
  + `.ms-ph-touch{display:none}@media (hover:none) and (pointer:coarse){.ms-ph-fine{display:none}.ms-ph-touch{display:inline}}`
  + `.ms-slot-adds{position:absolute;z-index:3;display:flex;flex-wrap:wrap;gap:1.2cqw;pointer-events:none}`
  + `.ms-slot-add{display:inline-flex;align-items:center;gap:.45em;min-height:2.6em;padding:.5em 1em;border:.3cqw dashed rgba(255,255,255,.95);border-radius:99em;background:rgba(10,14,24,.78);color:#fff;font:700 3.3cqw/1 Inter,Arial,sans-serif;white-space:nowrap;pointer-events:auto;box-shadow:0 .4cqw 1.6cqw rgba(0,0,0,.3)}.ms-slot-add svg{flex:none}`;

/**
 * Frame side: reports the slot list and the selected slot's box (on load, on body updates and
 * resizes), posts clicks, Escape, and image files pasted or dropped on the document. Takes
 * { type: IMAGE_SLOT_COMMAND, action: "select", slot } from its parent only.
 */
function slotScript(): string {
  return `<script data-image-slots>(()=>{const T=${JSON.stringify(IMAGE_SLOT_MESSAGE)},C=${JSON.stringify(IMAGE_SLOT_COMMAND)};let selected=null,raf=0,last="",lastRect="";const post=m=>{try{if(parent!==window)parent.postMessage(Object.assign({type:T},m),"*")}catch{}};const all=()=>Array.from(document.querySelectorAll("[data-slot]"));const find=id=>id?all().find(e=>e.dataset.slot===id)||null:null;const box=el=>{if(!el)return null;const r=el.getBoundingClientRect();return{left:r.left,top:r.top,width:r.width,height:r.height}};const report=()=>{raf=0;if(!document.body)return;const slots=all().map(e=>({id:e.dataset.slot,label:e.dataset.slotLabel||"",kind:e.dataset.slotKind==="logo"||e.dataset.slotKind==="footer"?e.dataset.slotKind:"image",empty:e.hasAttribute("data-slot-empty"),optional:e.hasAttribute("data-slot-optional")}));const key=JSON.stringify(slots)+innerWidth;if(key!==last){last=key;post({action:"slots",slots,width:innerWidth})}if(selected){const rect=box(find(selected)),k=JSON.stringify(rect);if(k!==lastRect){lastRect=k;post({action:"rect",slot:selected,rect,width:innerWidth})}}};const schedule=()=>{if(!raf)raf=requestAnimationFrame(report)};const slotOf=t=>t&&t.closest?t.closest("[data-slot]"):null;const files=dt=>{if(!dt)return[];const out=Array.from(dt.files||[]);if(!out.length)for(const item of Array.from(dt.items||[]))if(item.kind==="file"){const f=item.getAsFile();if(f)out.push(f)}return out.filter(f=>/^image\\//.test(f.type))};const hasFiles=dt=>!!dt&&Array.from(dt.types||[]).includes("Files");let over=null;const mark=el=>{if(over===el)return;if(over)over.classList.remove("ms-slot-over");over=el;if(el)el.classList.add("ms-slot-over")};document.addEventListener("click",e=>{const el=slotOf(e.target);selected=el?el.dataset.slot:null;lastRect="";post({action:"select",slot:selected,rect:box(el),width:innerWidth})});document.addEventListener("keydown",e=>{if(e.key==="Escape")post({action:"escape"})});document.addEventListener("paste",e=>{const dt=e.clipboardData;e.preventDefault();post({action:"paste",slot:selected,files:files(dt),text:!!dt&&Array.from(dt.types||[]).some(t=>t.startsWith("text/"))})});document.addEventListener("dragover",e=>{if(!hasFiles(e.dataTransfer))return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect="copy";mark(slotOf(e.target))});document.addEventListener("dragleave",e=>{if(!e.relatedTarget)mark(null)});document.addEventListener("drop",e=>{if(!hasFiles(e.dataTransfer))return;e.preventDefault();const el=slotOf(e.target);mark(null);post({action:"drop",slot:el?el.dataset.slot:null,files:files(e.dataTransfer),text:false})});addEventListener("message",e=>{const d=e.data;if(e.source!==parent||!d||d.type!==C||d.action!=="select")return;selected=typeof d.slot==="string"?d.slot:null;lastRect="";last="";schedule()});new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true,attributes:true});addEventListener("resize",schedule);addEventListener("load",schedule);if(document.fonts)document.fonts.ready.then(schedule);schedule()})();</script>`;
}

/** Styles and the frame script for <head>, or "" outside the editor preview. */
export function imageSlotHead(enabled: boolean | undefined): string {
  return enabled ? `<style data-image-slots>${SLOT_CSS}</style>${slotScript()}` : "";
}

/** The image keys of a slide (content.image, …) and its custom footer (style). */
export const SLIDE_SLOT_KEYS = ["image", "secondaryImage", "tertiaryImage", "quaternaryImage", "footer"] as const;
export type SlideSlotKey = (typeof SLIDE_SLOT_KEYS)[number];
const SLIDE_ID = /^[A-Za-z0-9_-]{1,56}$/;

/**
 * A slide's slot id, `slides.<slideId>.<key>`, or the bare key when the preview has no slide id
 * (or one a slot path cannot carry).
 */
export function slideSlotId(slideId: string | undefined | null, key: SlideSlotKey): string {
  return slideId && SLIDE_ID.test(slideId) ? `slides.${slideId}.${key}` : key;
}

/** The slide id (null for a bare key) and key of a slide slot id, or null. */
export function parseSlideSlot(slot: string | null | undefined): { slideId: string | null; key: SlideSlotKey } | null {
  if (!slot) return null;
  const match = /^(?:slides\.([A-Za-z0-9_-]{1,56})\.)?(image|secondaryImage|tertiaryImage|quaternaryImage|footer)$/.exec(slot);
  return match ? { slideId: match[1] || null, key: match[2] as SlideSlotKey } : null;
}

/** What a design needs to mark a slide's slots: the preview flag and the slide id. */
export interface SlideSlots { on: boolean; slideId?: string }
/** Attributes of a slide slot (see imageSlotAttrs), "" when off. */
export function slideSlotAttrs(slots: SlideSlots, key: SlideSlotKey, label: string, empty: boolean, extra: { kind?: ImageSlotKind; optional?: boolean } = {}): string {
  return slots.on ? imageSlotAttrs(true, { id: slideSlotId(slots.slideId, key), label, empty, ...extra }) : "";
}
/** An add button for an optional empty slide slot (see imageSlotAddButton), "" when off. */
export function slideSlotAddButton(slots: SlideSlots, key: SlideSlotKey, label: string, optional = true): string {
  return slots.on ? imageSlotAddButton(true, { id: slideSlotId(slots.slideId, key), label, optional }) : "";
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
        slots.push({ id: s.id, label: s.label.slice(0, 80), kind: s.kind === "logo" || s.kind === "footer" ? s.kind : "image", empty: s.empty, ...(s.optional === true ? { optional: true } : {}) });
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
