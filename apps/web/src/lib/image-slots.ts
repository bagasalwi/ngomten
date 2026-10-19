import { writable, type Readable } from "svelte/store";
import { IMAGE_SLOT_COMMAND, readImageSlotMessage, type ImageSlotInfo, type ImageSlotRect } from "@mokusocial/template-engine";
import { uploadLimitError } from "./upload-limits";

/**
 * Image slots in an editor preview: click a slot to select it, paste (Ctrl+V / Cmd+V) or drop an
 * image to upload it there. The template document marks the slots (template-engine image-slots.ts);
 * this module holds the editor side:
 *   - createImageSlots(): the shared selection, slot list, outline box and status, plus the paste
 *     flow (checks, GIF → PNG, upload through the editor's `assign` handler, messages);
 *   - imageSlots: the action on the preview <iframe> (messages both ways, paste on the page,
 *     Escape, clicks elsewhere);
 *   - ImageSlotOutline.svelte (inside the preview, next to the iframe) and ImageSlotBar.svelte
 *     (under the preview) draw it.
 * A template's editor panel registers `assign` (and `pick` for its image picker) with
 * `controller.handle(...)` and highlights the selected slot's control.
 */

export type ImageSlotOrigin = "preview" | "panel";
export interface ImageSlotStatus { tone: "busy" | "success" | "error" | "hint"; text: string }
export interface ImageSlotState {
  selected: string | null;
  origin: ImageSlotOrigin | null;
  /** The selected slot's box in the iframe's CSS pixels, or null (not reported yet, or gone). */
  box: ImageSlotRect | null;
  slots: ImageSlotInfo[];
  status: ImageSlotStatus | null;
  busy: boolean;
}
export interface ImageSlotHandlers {
  /** Uploads `file` and puts it in `slot`; throws an Error with an Indonesian message. */
  assign: (slot: string, file: File) => Promise<void>;
  /** Opens the editor's own image picker for `slot`. */
  pick?: (slot: string) => void;
}
export type ImageSlotSource = "paste" | "drop" | "frame-paste";

export interface ImageSlotController extends Readable<ImageSlotState> {
  select(slot: string | null, origin?: ImageSlotOrigin): void;
  clear(): void;
  /** The frame's slot list (also drops a selection whose slot is gone). */
  setSlots(slots: ImageSlotInfo[]): void;
  setBox(slot: string, box: ImageSlotRect | null): void;
  /** Registers the editor's handlers; returns the unregister function. */
  handle(handlers: ImageSlotHandlers): () => void;
  /** Opens the editor's picker for the selected slot. */
  pick(slot?: string | null): void;
  /** Files from a paste or drop, for `slot` or the selected one (or the only empty one). */
  paste(files: File[], options?: { slot?: string | null; source?: ImageSlotSource; text?: boolean }): Promise<void>;
  /** Runs after each selection change (scroll the panel, switch its tab). */
  onSelect(listener: (slot: string | null, origin: ImageSlotOrigin | null) => void): () => void;
  label(slot: string | null): string;
}

export const PASTE_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const IMAGE_SLOT_MESSAGES = {
  noImage: "Clipboard tidak berisi gambar.",
  notImageFile: "File ini bukan gambar.",
  format: "Format gambar harus PNG, JPG, WebP, atau GIF.",
  chooseSlot: "Klik kotak gambar di preview dulu, lalu tempel lagi.",
  busy: "Tunggu, gambar sebelumnya masih diunggah.",
  failed: "Gambar gagal diunggah. Coba lagi.",
  noHandler: "Bagian ini belum bisa menerima gambar.",
} as const;

/** The image files in a clipboard or drag payload (files first, then file items). */
export function transferImages(transfer: DataTransfer | null | undefined): File[] {
  if (!transfer) return [];
  const files = Array.from(transfer.files || []);
  if (!files.length) for (const item of Array.from(transfer.items || [])) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return files.filter((file) => file.type.startsWith("image/"));
}

/**
 * Where a paste goes: the given or selected slot, else the only empty slot (optional ones, such as
 * an inset or a second source, never count), else null (the editor asks to click a slot first).
 */
export function pasteTarget(slot: string | null | undefined, selected: string | null, slots: ImageSlotInfo[]): string | null {
  if (slot) return slot;
  if (selected) return selected;
  const empty = slots.filter((item) => item.empty && !item.optional);
  return empty.length === 1 ? empty[0].id : null;
}

/** A first problem with a pasted or dropped image, as an Indonesian message, or null. */
export function pastedImageError(file: Pick<File, "name" | "type" | "size">): string | null {
  if (!(PASTE_IMAGE_TYPES as readonly string[]).includes(file.type)) return IMAGE_SLOT_MESSAGES.format;
  return uploadLimitError([file]);
}

const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "png" };

/**
 * A pasted image ready to upload: GIFs become a PNG of their first frame (the uploads take PNG, JPG
 * and WebP), and clipboard files get a dated name instead of "image.png".
 */
export async function preparePastedImage(file: File, now = new Date()): Promise<File> {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:T]/g, "");
  const name = `tempel-${stamp}.${EXTENSIONS[file.type] || "png"}`;
  if (file.type !== "image/gif") return new File([file], name, { type: file.type });
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("GIF tidak bisa dibaca.");
    canvas.width = canvas.height = 0;
    return new File([blob], name, { type: "image/png" });
  } finally {
    bitmap.close();
  }
}

export function createImageSlots(): ImageSlotController {
  const initial: ImageSlotState = { selected: null, origin: null, box: null, slots: [], status: null, busy: false };
  const store = writable<ImageSlotState>(initial);
  let state = initial;
  store.subscribe((value) => (state = value));
  let handlers: ImageSlotHandlers | null = null;
  const listeners = new Set<(slot: string | null, origin: ImageSlotOrigin | null) => void>();
  let statusTimer: ReturnType<typeof setTimeout> | undefined;

  const setStatus = (status: ImageSlotStatus | null) => {
    clearTimeout(statusTimer);
    store.update((s) => ({ ...s, status }));
    // Success and hints fade; errors stay until the next action.
    if (status && (status.tone === "success" || status.tone === "hint")) statusTimer = setTimeout(() => store.update((s) => (s.status === status ? { ...s, status: null } : s)), 5000);
  };
  const label = (slot: string | null) => (slot && state.slots.find((item) => item.id === slot)?.label) || "Gambar";

  const controller: ImageSlotController = {
    subscribe: store.subscribe,
    label,
    select(slot, origin = "preview") {
      if (slot === state.selected && origin === state.origin) return;
      store.update((s) => ({ ...s, selected: slot, origin: slot ? origin : null, box: slot === s.selected ? s.box : null, status: s.busy ? s.status : null }));
      for (const listener of listeners) listener(slot, slot ? origin : null);
    },
    clear() { controller.select(null); },
    setSlots(slots) {
      store.update((s) => ({ ...s, slots }));
      if (state.selected && !slots.some((item) => item.id === state.selected)) controller.clear();
    },
    setBox(slot, box) {
      store.update((s) => (s.selected === slot ? { ...s, box } : s));
    },
    handle(next) {
      handlers = next;
      return () => { if (handlers === next) handlers = null; };
    },
    pick(slot = state.selected) {
      if (slot) handlers?.pick?.(slot);
    },
    onSelect(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async paste(files, options = {}) {
      const source = options.source || "paste";
      const images = files.filter((file) => file.type.startsWith("image/"));
      if (state.busy) return setStatus({ tone: "hint", text: IMAGE_SLOT_MESSAGES.busy });
      if (!images.length) return setStatus({ tone: "error", text: source === "drop" ? IMAGE_SLOT_MESSAGES.notImageFile : IMAGE_SLOT_MESSAGES.noImage });
      const slot = pasteTarget(options.slot, state.selected, state.slots);
      if (!slot) return setStatus({ tone: "hint", text: IMAGE_SLOT_MESSAGES.chooseSlot });
      const problem = pastedImageError(images[0]);
      if (problem) return setStatus({ tone: "error", text: problem });
      if (!handlers) return setStatus({ tone: "error", text: IMAGE_SLOT_MESSAGES.noHandler });
      if (slot !== state.selected) controller.select(slot, "preview");
      const name = label(slot);
      store.update((s) => ({ ...s, busy: true }));
      setStatus({ tone: "busy", text: `Mengunggah ${name.toLowerCase()}…` });
      try {
        const file = await preparePastedImage(images[0]);
        await handlers.assign(slot, file);
        store.update((s) => ({ ...s, busy: false }));
        setStatus({ tone: "success", text: `${name} diganti.` });
      } catch (error) {
        store.update((s) => ({ ...s, busy: false }));
        setStatus({ tone: "error", text: error instanceof Error && error.message ? error.message : IMAGE_SLOT_MESSAGES.failed });
      }
    },
  };
  return controller;
}

/**
 * Shows an editor control for the selected slot (e.g. its row) inside its own scrolling panel only,
 * so the page and the preview beside it stay put: a short control comes fully into view, a tall
 * one shows its top. Without a scrolling panel (phones, where the page scrolls) the page scrolls,
 * honouring the control's scroll-margin.
 */
export function revealSlotControl(element: HTMLElement, margin = 16) {
  // The tasks layout shows the task this control belongs to first.
  element.dispatchEvent(new CustomEvent("studio-task", { bubbles: true }));
  let panel: HTMLElement | null = element.parentElement;
  while (panel && panel !== document.body) {
    const overflow = getComputedStyle(panel).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && panel.scrollHeight > panel.clientHeight) break;
    panel = panel.parentElement;
  }
  if (!panel || panel === document.body) {
    element.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  const box = panel.getBoundingClientRect(), rect = element.getBoundingClientRect();
  // A sticky heading at the top of the panel (e.g. the split inspector's "Teks") covers that much.
  let cover = 0;
  for (let node = element.parentElement; node && node !== panel.parentElement; node = node.parentElement) {
    for (const child of Array.from(node.children)) {
      if (child === element || child.contains(element) || getComputedStyle(child).position !== "sticky") continue;
      const sticky = child.getBoundingClientRect();
      if (sticky.top <= box.top + 2) cover = Math.max(cover, sticky.bottom - box.top);
    }
  }
  const top = box.top + cover;
  let delta = 0;
  if (rect.height > box.bottom - top - margin * 2 || rect.top < top + margin) delta = rect.top - top - margin;
  else if (rect.bottom > box.bottom - margin) delta = rect.bottom - box.bottom + margin;
  if (delta) panel.scrollTo({ top: panel.scrollTop + delta, behavior: "smooth" });
}

const TEXT_INPUTS = new Set(["text", "search", "url", "email", "tel", "number", "password", ""]);
/** A text field has focus: its paste is the browser's, never an image upload. */
export function isTextField(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return TEXT_INPUTS.has(element.type);
  return (element as HTMLElement).isContentEditable === true;
}

/** Elements inside these keep the selection when pressed (the preview, the bar, the editor's slot controls, dialogs). */
const KEEP_SELECTOR = "[data-image-slot-keep], dialog, [role=\"dialog\"]";

export interface ImageSlotsActionOptions { controller: ImageSlotController | null }

/**
 * On the preview <iframe> (sandbox="allow-scripts", opaque origin): takes the frame's slot
 * messages (only from this frame's window, checked for shape), sends it the selection, handles
 * Ctrl+V / Cmd+V on the page (not in text fields), Escape, and presses outside the slot UI.
 */
export function imageSlots(iframe: HTMLIFrameElement, options: ImageSlotsActionOptions) {
  let controller = options.controller;
  let unsubscribe = () => {};
  let lastSent: string | null | undefined;

  const send = (slot: string | null) => {
    lastSent = slot;
    iframe.contentWindow?.postMessage({ type: IMAGE_SLOT_COMMAND, action: "select", slot }, "*");
  };
  /** Frame px → iframe CSS px (the frame's viewport can differ from the element's width). */
  const scaled = (rect: ImageSlotRect | null, width: number): ImageSlotRect | null => {
    if (!rect) return null;
    const k = width > 0 && iframe.clientWidth > 0 ? iframe.clientWidth / width : 1;
    return { left: rect.left * k, top: rect.top * k, width: rect.width * k, height: rect.height * k };
  };
  const bind = () => {
    unsubscribe();
    lastSent = undefined;
    unsubscribe = controller ? controller.subscribe((state) => { if (state.selected !== lastSent) send(state.selected); }) : () => {};
  };

  const onMessage = (event: MessageEvent) => {
    if (!controller || event.source !== iframe.contentWindow) return;
    const message = readImageSlotMessage(event.data);
    if (!message) return;
    switch (message.action) {
      case "slots": controller.setSlots(message.slots); break;
      case "select":
        lastSent = message.slot;
        controller.select(message.slot, "preview");
        if (message.slot) controller.setBox(message.slot, scaled(message.rect, message.width));
        break;
      case "rect": if (message.slot) controller.setBox(message.slot, scaled(message.rect, message.width)); break;
      case "escape": controller.clear(); break;
      case "paste": void controller.paste(message.files, { slot: message.slot, source: "frame-paste", text: message.text }); break;
      case "drop": void controller.paste(message.files, { slot: message.slot, source: "drop" }); break;
    }
  };
  const onPaste = (event: ClipboardEvent) => {
    if (!controller || event.defaultPrevented || isTextField(document.activeElement) || isTextField(event.target as Element | null)) return;
    const files = transferImages(event.clipboardData);
    let selected: string | null = null;
    controller.subscribe((state) => (selected = state.selected))();
    // Without a selection, a paste that holds no image is someone else's (nothing to say).
    if (!files.length && !selected) return;
    event.preventDefault();
    void controller.paste(files, { source: "paste" });
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (!controller || event.key !== "Escape" || document.querySelector("dialog[open], [role=\"dialog\"]")) return;
    controller.clear();
  };
  const onPointerdown = (event: PointerEvent) => {
    const target = event.target as Element | null;
    if (!controller || !target || (target.closest && target.closest(KEEP_SELECTOR))) return;
    controller.clear();
  };
  // A reloaded frame document starts without the selection: send it again.
  const onLoad = () => { if (lastSent) send(lastSent); };

  let attached = false;
  const attach = (on: boolean) => {
    if (on === attached) return;
    attached = on;
    const method = on ? "addEventListener" : "removeEventListener";
    window[method]("message", onMessage as EventListener);
    window[method]("paste", onPaste as EventListener);
    window[method]("keydown", onKeydown as EventListener);
    window[method]("pointerdown", onPointerdown as EventListener, true);
    iframe[method]("load", onLoad);
  };
  // Previews without slots (thumbnails) listen to nothing.
  attach(Boolean(controller));
  bind();

  return {
    update(next: ImageSlotsActionOptions) {
      if (next.controller === controller) return;
      controller?.clear();
      controller = next.controller;
      attach(Boolean(controller));
      bind();
    },
    destroy() {
      unsubscribe();
      attach(false);
    },
  };
}
