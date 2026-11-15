<script lang="ts">
  import { requestPartTask, taskForPart } from "$lib/editor-tasks";
  import { requestInlineEdit } from "$lib/inline-edit";
  import { onMount, createEventDispatcher } from "svelte";
  import { CLASSIC_WHITE_SIZES, classicWhiteMediaBox, type ClassicWhitePart } from "@mokusocial/template-engine";
  import { DRAG_THRESHOLD, nudgeStep, sizeClamp, sizeKeyDirection, union, type Box } from "$lib/element-edit";
  import { classicWhiteMovePatch, classicWhiteOffsets, classicWhiteSelection, classicWhiteSize, classicWhiteSizePatch, classicWhiteSizeSpec, classicWhiteStepPatch } from "$lib/classic-white-edit";
  import SelectionFrame from "./SelectionFrame.svelte";

  /**
   * Drag and resize layer over the Classic White preview markup in CanvaEditor. It measures the
   * elements marked data-cw-part in its parent, draws a transparent handle over each, and keeps
   * pointer state in export pixels (1080 × 1920). `live` holds the values while a pointer is down;
   * the editor renders `{ ...config, ...live }` and saves on release (one `change`).
   */
  export let config: Record<string, any>;
  export let live: Record<string, number> = {};
  /** Height of the frame being edited, in export pixels (1920, or 1350 in the 4:5 frame). */
  export let frameHeight = 1920;
  const dispatch = createEventDispatcher<{ change: Record<string, any>; activate: void }>();

  let stage: HTMLDivElement;
  const parts: { part: ClassicWhitePart; label: string }[] = [
    { part: "media", label: "Geser video" }, { part: "logo", label: "Geser logo" }, { part: "footer", label: "Geser footer" },
    { part: "badge", label: "Geser badge kategori" }, { part: "headline", label: "Geser judul" }, { part: "source", label: "Geser sumber" },
  ];
  /** Measured boxes of the text and image elements; the video box comes from its geometry. */
  let boxes: Partial<Record<ClassicWhitePart, Box | null>> = {};
  $: mediaBox = classicWhiteMediaBox({ ...config, ...live });
  $: boxFor = (part: ClassicWhitePart): Box | null => part === "media" ? mediaBox : boxes[part] ?? null;

  /** Element boxes in export pixels, from the preview DOM (which is drawn at a third). */
  function measure() {
    const root = stage?.parentElement;
    if (!root) return;
    const s = stage.getBoundingClientRect();
    if (!s.width) return;
    const k = 1080 / s.width;
    const toBox = (r: Box | null): Box | null => r && r.width > 0 && r.height > 0
      ? { left: (r.left - s.left) * k, top: (r.top - s.top) * k, width: r.width * k, height: r.height * k } : null;
    const rects = (els: Element[]) => union(els.map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0));
    const text = (el: Element) => { const range = document.createRange(); range.selectNodeContents(el); const r = range.getBoundingClientRect(); return r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null; };
    const el = (part: ClassicWhitePart) => root.querySelector(`[data-cw-part="${part}"]`);
    const next: Partial<Record<ClassicWhitePart, Box | null>> = {};
    const logo = el("logo"), badge = el("badge"), headline = el("headline"), source = el("source"), footer = el("footer");
    next.logo = logo ? toBox(rects(Array.from(logo.querySelectorAll("img")))) : null;
    next.badge = badge ? toBox(rects(Array.from(badge.children))) : null;
    next.headline = headline ? toBox(text(headline)) : null;
    next.source = source ? toBox(text(source)) : null;
    next.footer = footer ? toBox(rects(Array.from(footer.querySelectorAll("img, span")))) : null;
    const same = (a?: Box | null, b?: Box | null) => (!a && !b) || (!!a && !!b && Math.abs(a.left - b.left) < .5 && Math.abs(a.top - b.top) < .5 && Math.abs(a.width - b.width) < .5 && Math.abs(a.height - b.height) < .5);
    if (parts.some(({ part }) => part !== "media" && !same(next[part], boxes[part]))) boxes = next;
  }
  let frame = 0;
  const scheduleMeasure = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); }); };

  // Dragging.
  let drag: { part: ClassicWhitePart; pointerId: number; x: number; y: number; scale: number; from: { x: number; y: number }; box: Box | null; moved: boolean } | null = null;
  let dragged = false;
  function startDrag(event: PointerEvent, part: ClassicWhitePart) {
    if (event.button !== 0 || !stage) return;
    dragged = false;
    select(part);
    // Touch on the video scrolls the page (and a tap plays it); text and logos grab touch.
    if (part === "media" && event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    drag = { part, pointerId: event.pointerId, x: event.clientX, y: event.clientY, scale: 1080 / rect.width, from: classicWhiteOffsets(config, part), box: boxFor(part), moved: false };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function moveDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = (event.clientX - drag.x) * drag.scale, dy = (event.clientY - drag.y) * drag.scale;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    live = classicWhiteMovePatch(config, drag.part, drag.from, dx, dy, drag.box, true);
  }
  function endDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const moved = drag.moved && Object.keys(live).length > 0;
    const next = live;
    dragged = drag.moved;
    drag = null;
    live = {};
    if (moved) dispatch("change", { ...config, ...next });
  }
  /** A press on the video that did not drag plays or pauses it, as the canvas always did. */
  /**
   * A double click on a text (badge, title, source): typing in place, on the element the design
   * draws in the page. The text is found by where the click was, not by what it landed on: after
   * the first click the text is selected and a resize handle may sit under the pointer.
   */
  function typeInPlace(event: MouseEvent) {
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const k = 1080 / rect.width, x = (event.clientX - rect.left) * k, y = (event.clientY - rect.top) * k, reach = 24;
    // The text the click is in, else the nearest one within reach (the three sit close together).
    let part: ClassicWhitePart | null = null, nearest = reach;
    for (const name of ["headline", "badge", "source"] as ClassicWhitePart[]) {
      const box = boxFor(name);
      if (!box) continue;
      const away = Math.hypot(Math.max(box.left - x, 0, x - box.left - box.width), Math.max(box.top - y, 0, y - box.top - box.height));
      if (away < nearest || (away === 0 && nearest > 0)) { part = name; nearest = away; }
    }
    if (part) requestInlineEdit(stage, stage.parentElement?.querySelector<HTMLElement>(`[data-cw-part="${part}"]`), taskForPart(part));
  }
  function click(part: ClassicWhitePart) {
    if (part === "media" && !dragged) dispatch("activate");
    dragged = false;
  }
  function keydown(event: KeyboardEvent, part: ClassicWhitePart) {
    const step = nudgeStep(event);
    if (step) {
      event.preventDefault();
      select(part);
      dispatch("change", { ...config, ...classicWhiteMovePatch(config, part, classicWhiteOffsets(config, part), step[0], step[1], boxFor(part), false) });
      return;
    }
    keySize(event, part);
  }

  // Selection + resize.
  $: selected = $classicWhiteSelection;
  $: selSpec = selected ? classicWhiteSizeSpec(selected) : null;
  $: selBox = selected ? boxFor(selected) : null;
  const select = (part: ClassicWhitePart | null) => { classicWhiteSelection.set(part); if (part) requestPartTask(stage, part); };
  let resize: { part: ClassicWhitePart; pointerId: number; cx: number; cy: number; startDist: number; from: number } | null = null;
  function startResize(event: PointerEvent) {
    if (event.button !== 0 || !stage || !selected || !selBox) return;
    const rect = stage.getBoundingClientRect();
    const k = rect.width / 1080;
    const cx = rect.left + (selBox.left + selBox.width / 2) * k, cy = rect.top + (selBox.top + selBox.height / 2) * k;
    resize = { part: selected, pointerId: event.pointerId, cx, cy, startDist: Math.max(8, Math.hypot(event.clientX - cx, event.clientY - cy)),
      from: sizeClamp(classicWhiteSizeSpec(selected), classicWhiteSize(config, selected)) };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  }
  function moveResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    const factor = Math.hypot(event.clientX - resize.cx, event.clientY - resize.cy) / resize.startDist;
    live = classicWhiteSizePatch(config, resize.part, resize.from * factor);
  }
  function endResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    const next = live;
    resize = null;
    live = {};
    if (Object.keys(next).length) dispatch("change", { ...config, ...next });
  }
  function keySize(event: KeyboardEvent, part: ClassicWhitePart) {
    const direction = sizeKeyDirection(event);
    if (!direction) return;
    event.preventDefault();
    select(part);
    const patch = classicWhiteStepPatch(config, part, direction);
    if (patch) dispatch("change", { ...config, ...patch });
  }

  onMount(() => {
    const root = stage.parentElement!;
    // Re-measure when the preview markup, its images or its fonts change (not for this layer's own updates).
    const observer = new MutationObserver(records => { if (records.some(r => !stage.contains(r.target))) scheduleMeasure(); });
    observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    const resized = new ResizeObserver(scheduleMeasure);
    resized.observe(root);
    root.addEventListener("load", scheduleMeasure, true);
    // Clicking the canvas outside every element clears the selection.
    const outside = (event: PointerEvent) => { if (!stage.contains(event.target as Node)) select(null); };
    root.addEventListener("pointerdown", outside);
    stage.addEventListener("dblclick", typeInPlace);
    document.fonts?.ready.then(scheduleMeasure);
    scheduleMeasure();
    return () => {
      observer.disconnect();
      resized.disconnect();
      root.removeEventListener("load", scheduleMeasure, true);
      root.removeEventListener("pointerdown", outside);
      stage?.removeEventListener("dblclick", typeInPlace);
      cancelAnimationFrame(frame);
      classicWhiteSelection.set(null);
    };
  });
</script>

<svelte:window on:keydown={e => { if (e.key === "Escape" && selected && !resize) select(null); }} />

<!-- Export coordinates (1080 × the frame's height) over the 360 px preview. Only the handles take pointer events. -->
<div bind:this={stage} class="cw-stage" data-cw-stage style="height: {frameHeight}px;">
  {#each parts as { part, label } (part)}
    {@const box = boxFor(part)}
    {#if box}
      <button type="button" class="drag-layer" class:drag-layer--media={part === 'media'} class:is-dragging={drag?.part === part && drag.moved} class:is-selected={selected === part}
        aria-label={`${label}. Panah untuk memindahkan, + atau − untuk mengubah ukuran.${part === 'media' ? ' Enter untuk memutar.' : ''}`}
        style="left:{box.left}px;top:{box.top}px;width:{box.width}px;height:{box.height}px"
        on:pointerdown={e => startDrag(e, part)} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}
        on:click={() => click(part)} on:keydown={e => keydown(e, part)} on:focus={() => select(part)}></button>
    {/if}
  {/each}
  {#if drag?.moved}<div class="center-guide" aria-hidden="true"></div>{/if}
  {#if selected && selBox && selSpec && !drag?.moved}
    <SelectionFrame box={selBox} label={CLASSIC_WHITE_SIZES[selected].label.toLowerCase()} active={!!resize}
      onStart={startResize} onMove={moveResize} onEnd={endResize} onKey={e => selected && keySize(e, selected)} />
  {/if}
</div>

<style>
  /* Export pixels, shown at a third inside the 360 px preview. */
  .cw-stage { position: absolute; left: 0; top: 0; z-index: 30; width: 1080px; height: 1920px; transform: scale(0.3333333333); transform-origin: top left; pointer-events: none; }
  /* The canvas is white: outlines and guides use ink so they stay visible on white and on neon. */
  .drag-layer {
    position: absolute; padding: 0; border: 0; background: transparent; pointer-events: auto;
    cursor: grab; touch-action: none; outline: 5px dashed transparent; outline-offset: 8px;
    transition: outline-color 120ms ease;
  }
  .drag-layer--media { touch-action: auto; outline-offset: 0; }
  .drag-layer:hover, .drag-layer:focus-visible, .drag-layer.is-dragging { outline-color: rgba(17, 17, 15, .75); }
  .drag-layer.is-selected { outline-color: transparent; }
  .drag-layer.is-dragging { cursor: grabbing; }
  .center-guide { position: absolute; top: 0; bottom: 0; left: 539px; width: 2px; background: rgba(17, 17, 15, .55); pointer-events: none; }
</style>
