<script lang="ts">
  import { LAYER_FONT_OPTIONS, layerDocPage, layerDocSize, layerPreviewTask, type Layer, type LayerDoc } from "@mokusocial/template-engine";
  import { INLINE_EDIT_EVENT, isInlineTextTask, type InlineEditLook, type InlineEditTarget } from "$lib/inline-edit";
  import { canvasHandles, canvasMovable, dragLayer, layerEditText, resizeLayer, type CanvasGuide, type CanvasHandle } from "$lib/layer-canvas";
  import { PREVIEW_LAYER_EVENT } from "$lib/preview-tasks";

  /**
   * The canvas of a builder design inside a content editor: every element of the design can be
   * picked and moved right on the preview, the way the template builder does it. A press on an
   * element selects it (its panel opens with that element's controls) and a drag moves it,
   * snapping to the frame and the other elements with guide lines; a selected element shows its
   * handles (height for a boxed video or photo, the two sides for a text, the corner for other
   * things). Arrow keys nudge, Esc lets go, a double click on a text types in place. Drawn in
   * export pixels: the parent scales it with the design. Every change returns a new copy of the
   * design through `onchange`; the rules are the element panels' own (layer-canvas.ts).
   */
  let { doc, pageId = "", config = {}, exclude = [], onchange }: {
    doc: LayerDoc;
    pageId?: string;
    /** The content's texts (headline, category, source, …), to find the panel field when typing in place. */
    config?: Record<string, unknown>;
    /** Layer types this editor handles itself (the photo editor's picture slots). */
    exclude?: string[];
    onchange: (next: LayerDoc) => void;
  } = $props();

  let root: HTMLDivElement | undefined = $state();
  let selectedId = $state("");
  /** The design while a drag is under way (drawn at once; the editor gets it once per frame). */
  let live: LayerDoc | null = $state(null);
  let guides: CanvasGuide[] = $state([]);
  type Drag = { id: string; kind: "move" | CanvasHandle; pointerId: number; x0: number; y0: number; k: number; start: LayerDoc; moved: boolean };
  let drag: Drag | null = $state(null);

  const shown = $derived(live ?? doc);
  const size = $derived(layerDocSize(shown));
  /** The elements that can be picked: every visible one that has a panel, bottom to top. */
  const layers = $derived(layerDocPage(shown, pageId).layers.filter((l) => !l.hidden && layerPreviewTask(l) !== "" && !exclude.includes(l.type)));
  const selected = $derived(layers.find((l) => l.id === selectedId) ?? null);
  const handles = $derived(selected ? canvasHandles(selected, size) : []);
  const NAMES: Record<CanvasHandle, string> = { s: "Tinggi: tarik ke bawah atau ke atas", se: "Ukuran: tarik sudut", e: "Lebar: tarik sisi kanan", w: "Lebar: tarik sisi kiri" };

  function select(l: Layer) {
    selectedId = l.id;
    // The editor opens the element's panel with its controls (the same two events a click in the preview frame sends).
    root?.dispatchEvent(new CustomEvent(PREVIEW_LAYER_EVENT, { bubbles: true, detail: l.id }));
    root?.dispatchEvent(new CustomEvent("studio-task", { bubbles: true, detail: layerPreviewTask(l) }));
  }

  let frame = 0, pending: LayerDoc | null = null;
  function send(next: LayerDoc) {
    pending = next;
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; const out = pending; pending = null; if (out) onchange(out); });
  }
  function down(event: PointerEvent, l: Layer, kind: Drag["kind"]) {
    if (event.button !== 0 || !root) return;
    if (kind === "move") select(l);
    event.stopPropagation();
    if (kind === "move" && !canvasMovable(l, size)) return;
    const rect = root.getBoundingClientRect();
    drag = { id: l.id, kind, pointerId: event.pointerId, x0: event.clientX, y0: event.clientY, k: rect.width ? size.width / rect.width : 1, start: doc, moved: false };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const sx = event.clientX - drag.x0, sy = event.clientY - drag.y0;
    if (!drag.moved && Math.hypot(sx, sy) < 4) return;
    drag.moved = true;
    const dx = sx * drag.k, dy = sy * drag.k;
    // Alt lets go of the snapping, as in the template builder.
    const result = drag.kind === "move" ? dragLayer(drag.start, pageId, drag.id, dx, dy, { threshold: event.altKey ? 0 : 7 * drag.k })
      : { doc: resizeLayer(drag.start, pageId, drag.id, drag.kind, dx, dy), guides: [] as CanvasGuide[] };
    guides = result.guides;
    live = result.doc;
    send(result.doc);
  }
  function up(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const done = drag, last = live;
    drag = null;
    guides = [];
    live = null;
    if (frame) { cancelAnimationFrame(frame); frame = 0; pending = null; }
    if (done.moved && last && last !== done.start) onchange(last);
  }
  function key(event: KeyboardEvent, l: Layer) {
    if (event.key === "Escape") { selectedId = ""; (event.currentTarget as HTMLElement).blur(); return; }
    const step = event.shiftKey ? 30 : 3;
    const by = event.key === "ArrowLeft" ? [-step, 0] : event.key === "ArrowRight" ? [step, 0] : event.key === "ArrowUp" ? [0, -step] : event.key === "ArrowDown" ? [0, step] : null;
    if (!by) return;
    event.preventDefault();
    if (selectedId !== l.id) select(l);
    const next = dragLayer(doc, pageId, l.id, by[0], by[1], { threshold: 0 }).doc;
    if (next !== doc) onchange(next);
  }

  /** Typing in place on a text or the category: the field takes the layer's own type (inline-edit.ts). */
  function type(event: MouseEvent, l: Layer) {
    const task = layerPreviewTask(l);
    if ((l.type !== "text" && l.type !== "badge") || !isInlineTextTask(task)) return;
    const el = event.currentTarget as HTMLElement;
    const look = (): InlineEditLook | null => {
      if (!el.isConnected) return null;
      const rect = el.getBoundingClientRect();
      const scale = el.offsetWidth ? rect.width / el.offsetWidth : 1;
      return {
        left: rect.left, top: rect.top, width: rect.width, height: rect.height, fontSize: l.size * scale, lineHeight: l.lh * l.size * scale, letterSpacing: l.ls * scale,
        fontFamily: LAYER_FONT_OPTIONS.find((font) => font.id === l.font)?.value ?? "inherit", fontWeight: String(l.weight), color: l.color, textAlign: l.align, uppercase: l.upper,
      };
    };
    const now = look();
    if (!now) return;
    const target: InlineEditTarget = { ...now, task, text: layerEditText(l, config), read: look };
    el.dispatchEvent(new CustomEvent(INLINE_EDIT_EVENT, { bubbles: true, detail: target }));
  }

  // Esc lets go from anywhere; a press inside the preview frame (an empty spot of the design) too.
  $effect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && selectedId && !drag) selectedId = ""; };
    const onBlur = () => setTimeout(() => {
      const active = document.activeElement;
      if (active instanceof HTMLIFrameElement && root?.parentElement?.contains(active)) selectedId = "";
    });
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("blur", onBlur); if (frame) cancelAnimationFrame(frame); };
  });
</script>

<div bind:this={root} class="lc" class:is-dragging={drag?.moved} data-testid="layer-canvas" style="width:{size.width}px;height:{size.height}px">
  {#each layers as l (l.id)}
    <button type="button" class="lc-hit" class:is-selected={selectedId === l.id} class:is-fixed={!canvasMovable(l, size)} data-layer={l.id} data-testid="canvas-layer"
      aria-label="{l.name}. {canvasMovable(l, size) ? 'Seret untuk memindahkan, panah untuk menggeser sedikit.' : 'Klik untuk membuka pengaturannya.'}" aria-pressed={selectedId === l.id}
      style="left:{l.x}px;top:{l.y}px;width:{l.w}px;height:{l.h}px;{l.rot ? `transform:rotate(${l.rot}deg);` : ''}"
      onpointerdown={(e) => down(e, l, "move")} onpointermove={move} onpointerup={up} onpointercancel={up} ondblclick={(e) => type(e, l)} onkeydown={(e) => key(e, l)}></button>
  {/each}
  {#if selected && canvasMovable(selected, size)}
    <div class="lc-frame" aria-hidden="true" style="left:{selected.x}px;top:{selected.y}px;width:{selected.w}px;height:{selected.h}px;{selected.rot ? `transform:rotate(${selected.rot}deg);` : ''}"></div>
    {#each handles as handle (handle)}
      <button type="button" class="lc-handle lc-handle--{handle}" data-handle={handle} data-testid="canvas-handle" aria-label={NAMES[handle]} title={NAMES[handle]} tabindex="-1"
        style="left:{selected.x + (handle === 'w' ? 0 : handle === 's' ? selected.w / 2 : selected.w)}px;top:{selected.y + (handle === 's' || handle === 'se' ? selected.h : selected.h / 2)}px"
        onpointerdown={(e) => down(e, selected, handle)} onpointermove={move} onpointerup={up} onpointercancel={up}></button>
    {/each}
  {/if}
  {#each guides as guide, index (index)}
    <div class="lc-guide" aria-hidden="true" style={guide.axis === "x" ? `left:${guide.v}px;top:0;width:3px;height:100%;margin-left:-1.5px` : `top:${guide.v}px;left:0;height:3px;width:100%;margin-top:-1.5px`}></div>
  {/each}
</div>

<style>
  /* Export pixels: the parent scales this with the design (a third in the editors), so sizes here are three times what is seen. */
  .lc { position: absolute; left: 0; top: 0; z-index: 20; pointer-events: none; }
  .lc-hit {
    position: absolute; padding: 0; border: 0; background: transparent; pointer-events: auto; cursor: move; touch-action: none;
    outline: 5px dashed transparent; outline-offset: 4px; transition: outline-color 120ms ease;
  }
  .lc-hit.is-fixed { cursor: pointer; touch-action: auto; outline-offset: -8px; }
  .lc-hit:hover, .lc-hit:focus-visible { outline-color: rgb(59 130 246 / .85); }
  .lc-hit.is-selected, .lc.is-dragging .lc-hit { outline-color: transparent; }
  .lc-frame { position: absolute; outline: 6px solid #3b82f6; outline-offset: 4px; pointer-events: none; }
  .lc-handle {
    position: absolute; width: 42px; height: 42px; margin: -21px 0 0 -21px; padding: 0; border: 6px solid #3b82f6; border-radius: 50%;
    background: #ffffff; pointer-events: auto; touch-action: none; cursor: nwse-resize;
  }
  .lc-handle--s { width: 120px; height: 36px; margin: -18px 0 0 -60px; border-radius: 999px; cursor: ns-resize; }
  .lc-handle--e, .lc-handle--w { width: 36px; height: 96px; margin: -48px 0 0 -18px; border-radius: 999px; cursor: ew-resize; }
  .lc-guide { position: absolute; background: #e11d48; pointer-events: none; }
  /* Touch: larger handles. */
  @media (hover: none) {
    .lc-handle { width: 66px; height: 66px; margin: -33px 0 0 -33px; }
    .lc-handle--s { width: 168px; height: 54px; margin: -27px 0 0 -84px; }
    .lc-handle--e, .lc-handle--w { width: 54px; height: 132px; margin: -66px 0 0 -27px; }
  }
</style>
