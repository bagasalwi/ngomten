<script lang="ts">
  import { onMount, createEventDispatcher } from "svelte";
  import { renderHighlightHtml, resolveHighlight, highlightOverflow, validateHighlight, highlightFrameHeight, highlightHeadlineLeft, HIGHLIGHT_FIELDS } from "@mokusocial/template-engine";
  import { highlightSelection, type HighlightPart } from "$lib/highlight-selection";
  import { previewMuted } from "$lib/preview-sound";
  import ScaledPreview from "./ScaledPreview.svelte";
  import Icon from "./Icon.svelte";
  export let config: Record<string, any>;
  export let asset: any = null;
  export let showSafeZone = false;
  const dispatch = createEventDispatcher();
  let iframe: HTMLIFrameElement;
  let video: HTMLVideoElement;
  let stage: HTMLDivElement;
  let time = 0, playing = false, measuredDuration = 0;
  let layoutIssue = "", mediaIssue = "";
  let previousAsset = "";
  $: c = resolveHighlight(config);
  $: isVideo = asset?.type === 'video' || asset?.mimeType?.startsWith('video/');
  $: duration = isVideo ? Math.min(measuredDuration || asset?.duration || 180, 180) : c.mediaDuration;
  $: validationIssue = validateHighlight(c, duration);
  $: html = validationIssue ? "" : renderHighlightHtml(c);
  $: issue = validationIssue || layoutIssue || mediaIssue || (!asset ? 'Pilih media utama sebelum render.' : '');
  $: dispatch('validation', issue);
  $: if ((asset?.id || '') !== previousAsset) { previousAsset = asset?.id || ''; time = 0; playing = false; measuredDuration = 0; mediaIssue = ''; }
  // Preview sound follows this device; the rendered file always keeps its audio.
  $: if (video) video.muted = $previewMuted;
  $: frameH = live.frameHeight ?? highlightFrameHeight(c);

  // Dragging: live values while a pointer is down, committed to config on release.
  type DragKind = "logo" | "headline" | "label" | "media";
  type Box = { left: number; top: number; width: number; height: number };
  let drag: { kind: DragKind; pointerId: number; x: number; y: number; scale: number; from: Record<string, number>; box: Box | null; moved: boolean } | null = null;
  let live: Record<string, number> = {};
  let boxes: Record<"logo" | "headline" | "label", Box | null> = { logo: null, headline: null, label: null };
  $: mediaX = live.mediaOffsetX ?? c.mediaOffsetX;
  $: mediaY = live.mediaOffsetY ?? c.mediaOffsetY;
  // Same geometry as the ffmpeg graph: cover the frame, zoom about its centre, then offset.
  $: mediaStyle = `position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:translate(${mediaX}px,${mediaY}px) scale(${live.mediaScale ?? c.mediaScale});`;

  function union(rects: DOMRect[]): Box | null {
    if (!rects.length) return null;
    const left = Math.min(...rects.map(r => r.left)), top = Math.min(...rects.map(r => r.top));
    return { left, top, width: Math.max(...rects.map(r => r.right)) - left, height: Math.max(...rects.map(r => r.bottom)) - top };
  }
  function measure() {
    const doc = iframe?.contentDocument;
    if (!doc) return;
    const logos = doc.getElementById('hl-logos');
    const text = doc.getElementById('hl-headline-text');
    const label = doc.getElementById('hl-label');
    boxes = {
      logo: logos ? union(Array.from(logos.children).map(el => el.getBoundingClientRect())) : null,
      headline: text ? union(Array.from(text.getClientRects())) : null,
      label: label ? union([label.getBoundingClientRect()]) : null,
    };
  }
  async function loaded() {
    const doc = iframe.contentDocument;
    if (!doc) return;
    try {
      await doc.fonts.load('400 64px Inter');
      await doc.fonts.load('800 64px Inter');
      await doc.fonts.ready;
      await Promise.all(Array.from(doc.images).map(img => img.decode()));
      if (doc !== iframe.contentDocument) return;
      layoutIssue = highlightOverflow(doc) || '';
      measure();
    } catch { layoutIssue = 'Logo atau font gagal dimuat. Periksa logo partner.'; }
  }
  function seek(next: number) {
    time = Math.max(0, Math.min(next, duration));
    if (video) video.currentTime = time;
  }
  async function toggle() {
    if (!video) return;
    try {
      if (playing) { video.pause(); playing = false; }
      else { await video.play(); playing = true; }
    } catch { mediaIssue = 'Video tidak dapat diputar. Periksa format media.'; }
  }

  const clamp = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)));
  /** Snap to the canvas centre line when within a few export pixels. */
  const SNAP = 14;
  const headlineXLimit = () => (1080 - c.headlineWidth) / 2;

  /** Next position for one layer after moving it by (dx, dy) export pixels from `from`. */
  function position(kind: DragKind, from: Record<string, number>, dx: number, dy: number, box: Box | null, snap: boolean): Record<string, number> {
    if (kind === "logo") {
      let logoX = clamp(from.logoX + dx, -500, 500);
      if (snap && Math.abs(logoX) < SNAP) logoX = 0;
      return { logoX, logoTop: clamp(from.logoTop + dy, 0, Math.min(1700, 1920 - (box?.height || 0))) };
    }
    if (kind === "headline") {
      let headlineX = clamp(from.headlineX + dx, -headlineXLimit(), headlineXLimit());
      if (snap && Math.abs(headlineX) < SNAP) headlineX = 0;
      return { headlineX, headlineTop: clamp(from.headlineTop + dy, 0, Math.min(1800, 1920 - (box?.height || 0))) };
    }
    if (kind === "label") {
      return { labelX: clamp(from.labelX + dx, 0, Math.min(1000, 1080 - (box?.width || 80))), labelY: clamp(from.labelY + dy, 0, Math.max(0, frameH - (box?.height || 20))) };
    }
    let mediaOffsetX = clamp(from.mediaOffsetX + dx, -1080, 1080);
    let mediaOffsetY = clamp(from.mediaOffsetY + dy, -1920, 1920);
    if (snap && Math.abs(mediaOffsetX) < SNAP) mediaOffsetX = 0;
    if (snap && Math.abs(mediaOffsetY) < SNAP) mediaOffsetY = 0;
    return { mediaOffsetX, mediaOffsetY };
  }
  const layers: { kind: "logo" | "headline" | "label"; label: string }[] = [{ kind: "logo", label: "Geser logo" }, { kind: "headline", label: "Geser judul" }, { kind: "label", label: "Geser label" }];
  const fromValues = (kind: DragKind): Record<string, number> => kind === "logo" ? { logoX: c.logoX, logoTop: c.logoTop }
    : kind === "headline" ? { headlineX: c.headlineX, headlineTop: c.headlineTop }
    : kind === "label" ? { labelX: c.labelX, labelY: c.labelY }
    : { mediaOffsetX: c.mediaOffsetX, mediaOffsetY: c.mediaOffsetY };

  function startDrag(event: PointerEvent, kind: DragKind) {
    if (event.button !== 0 || !stage) return;
    // Touch on the video area scrolls the page; only the text layers and logos grab touch.
    if (kind === "media" && event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    drag = { kind, pointerId: event.pointerId, x: event.clientX, y: event.clientY, scale: 1080 / rect.width, from: fromValues(kind), box: kind === "media" ? null : boxes[kind], moved: false };
    select(kind);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function moveDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = (event.clientX - drag.x) * drag.scale;
    const dy = (event.clientY - drag.y) * drag.scale;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    live = position(drag.kind, drag.from, dx, dy, drag.box, true);
    const doc = iframe?.contentDocument;
    const shift = (id: string, kind: "logo" | "headline" | "label", left: number, top: number, offsetX: number, offsetY: number) => {
      const el = doc?.getElementById(id);
      if (el) { el.style.left = `${left}px`; el.style.top = `${top}px`; }
      if (drag?.box) boxes = { ...boxes, [kind]: { ...drag.box, left: drag.box.left + offsetX, top: drag.box.top + offsetY } };
    };
    if (drag.kind === "logo") shift('hl-logos', 'logo', live.logoX, live.logoTop, live.logoX - drag.from.logoX, live.logoTop - drag.from.logoTop);
    else if (drag.kind === "headline") shift('hl-headline', 'headline', highlightHeadlineLeft({ ...c, headlineX: live.headlineX }), live.headlineTop, live.headlineX - drag.from.headlineX, live.headlineTop - drag.from.headlineTop);
    else if (drag.kind === "label") shift('hl-label', 'label', live.labelX, c.frameTop + live.labelY, live.labelX - drag.from.labelX, live.labelY - drag.from.labelY);
  }
  function endDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const moved = drag.moved && Object.keys(live).length > 0;
    const next = live;
    drag = null;
    live = {};
    if (moved) dispatch('change', { ...config, ...next });
  }
  /** Arrow keys nudge the focused layer: 10 px, or 1 px with Alt. */
  function nudge(event: KeyboardEvent, kind: "logo" | "headline" | "label") {
    const step = event.altKey ? 1 : 10;
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[event.key];
    if (!dir) return;
    event.preventDefault();
    dispatch('change', { ...config, ...position(kind, fromValues(kind), dir[0] * step, dir[1] * step, boxes[kind], false) });
  }

  // Selection + resize: click an element (or focus its inspector field) to select it, then drag a
  // corner handle or use the bar under the preview. Sizes are the same config keys as the inspector.
  type SizeSpec = { key: string; label: string; min: number; max: number; step: number; unit: string };
  const field = (key: string) => HIGHLIGHT_FIELDS.find((f: any) => f.key === key) as any;
  const spec = (key: string, label: string, step: number, unit: string): SizeSpec => ({ key, label, min: field(key)?.min ?? 1, max: field(key)?.max ?? 999, step, unit });
  const SIZES: Record<HighlightPart, SizeSpec> = {
    logo: spec("logoHeight", "Logo", 4, "px"),
    headline: spec("headlineSize", "Judul", 2, "px"),
    label: spec("labelSize", "Label", 2, "px"),
    media: spec("mediaScale", "Video", 0.05, "×"),
  };
  $: selected = $highlightSelection;
  $: selSpec = selected ? SIZES[selected] : null;
  $: selValue = selSpec ? Number(live[selSpec.key] ?? c[selSpec.key]) : 0;
  $: selBox = selected === "media" ? { left: 0, top: c.frameTop, width: 1080, height: frameH } : selected ? boxes[selected] : null;
  const corners = ["nw", "ne", "sw", "se"] as const;
  const select = (part: HighlightPart | null) => highlightSelection.set(part);
  const roundTo = (value: number, step: number) => Math.round(value / step) * step;
  const sizeClamp = (s: SizeSpec, v: number) => Number(Math.min(s.max, Math.max(s.min, roundTo(v, s.step))).toFixed(2));

  /** Write a size straight into the overlay document so the preview follows the pointer, then re-measure. */
  function applyLiveSize(part: HighlightPart, value: number) {
    const doc = iframe?.contentDocument;
    if (part === "headline") { const el = doc?.getElementById("hl-headline"); if (el) el.style.fontSize = `${value}px`; }
    if (part === "label") { const el = doc?.getElementById("hl-label")?.lastElementChild as HTMLElement | null; if (el) el.style.fontSize = `${value}px`; }
    if (part === "logo") doc?.querySelectorAll<HTMLImageElement>("#hl-logos img").forEach((img) => { img.style.height = `${value}px`; });
    if (part !== "media") measure();
  }

  let resize: { part: HighlightPart; mode: "corner" | "frame"; pointerId: number; cx: number; cy: number; startDist: number; y: number; scale: number; from: number } | null = null;
  function startResize(event: PointerEvent, mode: "corner" | "frame") {
    if (event.button !== 0 || !stage || !selected || !selSpec) return;
    const rect = stage.getBoundingClientRect();
    const k = rect.width / 1080;
    const box = selBox || { left: 0, top: 0, width: 1080, height: 1920 };
    const cx = rect.left + (box.left + box.width / 2) * k, cy = rect.top + (box.top + box.height / 2) * k;
    resize = { part: selected, mode, pointerId: event.pointerId, cx, cy, startDist: Math.max(8, Math.hypot(event.clientX - cx, event.clientY - cy)), y: event.clientY, scale: 1080 / rect.width,
      from: mode === "frame" ? frameH : Number(c[selSpec.key]) };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  }
  function moveResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    if (resize.mode === "frame") {
      const next = Math.min(1920 - c.frameTop, Math.max(200, Math.round((resize.from + (event.clientY - resize.y) * resize.scale) / 2) * 2));
      live = { ...live, frameHeight: next };
      return;
    }
    const s = SIZES[resize.part];
    const factor = Math.hypot(event.clientX - resize.cx, event.clientY - resize.cy) / resize.startDist;
    const next = sizeClamp(s, resize.from * factor);
    live = { ...live, [s.key]: next };
    applyLiveSize(resize.part, next);
  }
  function endResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    const next = live;
    resize = null;
    live = {};
    if (Object.keys(next).length) dispatch("change", { ...config, ...next });
  }
  /** −/+ in the selection bar and the +/− keys on a focused element. */
  function stepSize(direction: 1 | -1) {
    if (!selSpec) return;
    const next = sizeClamp(selSpec, Number(c[selSpec.key]) + direction * selSpec.step);
    if (next !== Number(c[selSpec.key])) dispatch("change", { ...config, [selSpec.key]: next });
  }
  function keySize(event: KeyboardEvent, part: HighlightPart) {
    if (event.key !== "+" && event.key !== "=" && event.key !== "-" && event.key !== "_") return;
    event.preventDefault();
    select(part);
    stepSize(event.key === "+" || event.key === "=" ? 1 : -1);
  }
  const displaySize = (s: SizeSpec | null, v: number) => !s ? "" : s.unit === "×" ? `${v.toFixed(2)}×` : `${Math.round(v)} px`;

  onMount(() => {
    // The server-rendered iframe can finish loading before hydration attaches on:load; measure now then.
    if (iframe?.contentDocument?.body?.childElementCount) loaded();
    return () => { video?.pause(); highlightSelection.set(null); };
  });
</script>

<svelte:window on:keydown={e => { if (e.key === "Escape" && selected && !resize) select(null); }} />

  <ScaledPreview baseWidth={360} ratio="9 / 16" fitPanel={true} class="canva-preview-canvas preview-host preview-host--light">
    <!-- Export coordinates (1080 × 1920) inside the 360px preview shell. -->
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div bind:this={stage} class="hl-stage" style="background:{c.canvasBg}" on:pointerdown={e => { if (e.target === stage) select(null); }}>
      <div class="hl-frame" style="top:{c.frameTop}px;height:{frameH}px;background:{c.frameBg};border-radius:{c.frameRadius}px">
        {#if asset}
          {#if isVideo}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video bind:this={video} src="/api/storage/{asset.storageKey}" playsinline loop style={mediaStyle}
              on:loadedmetadata={() => { measuredDuration = video.duration; seek(0); }} on:timeupdate={() => time = video.currentTime} on:seeked={() => time = video.currentTime}
              on:play={() => playing = true} on:pause={() => playing = false} on:error={() => mediaIssue = 'Media gagal dimuat.'}></video>
          {:else}<img src="/api/storage/{asset.storageKey}" alt="Media highlight" style={mediaStyle} on:error={() => mediaIssue = 'Media gagal dimuat.'} />{/if}
        {:else}<div class="hl-empty">Pilih video untuk highlight</div>{/if}
      </div>
      <iframe bind:this={iframe} title="Preview Mokultur Highlight" sandbox="allow-same-origin" srcdoc={html} on:load={loaded} class="hl-overlay"></iframe>
      {#if asset}
        <!-- svelte-ignore a11y-no-static-element-interactions -->
        <div class="drag-media" class:is-dragging={drag?.kind === 'media'} title="Geser untuk memindahkan video di dalam bingkai" style="top:{c.frameTop}px;height:{frameH}px"
          on:pointerdown={e => startDrag(e, 'media')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}></div>
      {/if}
      {#if !validationIssue}
        {#each layers as layer (layer.kind)}
          {@const box = boxes[layer.kind]}
          {#if box}
            <button type="button" class="drag-layer" class:is-dragging={drag?.kind === layer.kind} aria-label={`${layer.label}. Panah untuk memindahkan, + atau − untuk mengubah ukuran.`}
              style="left:{box.left}px;top:{box.top}px;width:{box.width}px;height:{box.height}px"
              on:pointerdown={e => startDrag(e, layer.kind)} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => { nudge(e, layer.kind); keySize(e, layer.kind); }} on:focus={() => select(layer.kind)}></button>
          {/if}
        {/each}
      {/if}
      {#if drag?.moved && drag.kind !== 'label'}<div class="center-guide" aria-hidden="true"></div>{/if}
      {#if selected && selBox && !validationIssue && !drag?.moved}
        <div class="sel-box" aria-hidden="true" style="left:{selBox.left}px;top:{selBox.top}px;width:{selBox.width}px;height:{selBox.height}px"></div>
        {#each corners as corner (corner)}
          <button type="button" class="sel-handle sel-handle--{corner}" class:is-active={resize?.mode === 'corner'} aria-label={`Ubah ukuran ${selSpec?.label.toLowerCase()}: tarik sudut, atau tekan + dan −`}
            style="left:{selBox.left + (corner.includes('e') ? selBox.width : 0)}px;top:{selBox.top + (corner.includes('s') ? selBox.height : 0)}px"
            on:pointerdown={e => startResize(e, 'corner')} on:pointermove={moveResize} on:pointerup={endResize} on:pointercancel={endResize} on:keydown={e => selected && keySize(e, selected)}></button>
        {/each}
        {#if selected === 'media'}
          <button type="button" class="sel-handle sel-handle--edge" aria-label="Ubah tinggi bingkai video: tarik ke atas atau ke bawah"
            style="left:540px;top:{selBox.top + selBox.height}px"
            on:pointerdown={e => startResize(e, 'frame')} on:pointermove={moveResize} on:pointerup={endResize} on:pointercancel={endResize}></button>
        {/if}
      {/if}
      {#if showSafeZone}<div aria-hidden="true" class="safe-zone"></div>{/if}
    </div>
  </ScaledPreview>
  {#if isVideo}
    <div class="playback-bar">
      <button type="button" aria-label={playing ? "Pause" : "Putar Video"} title={playing ? "Pause" : "Putar video"} class="btn btn-sm btn-outline-secondary reels-play-toggle" on:click={toggle} disabled={!asset}>
        <Icon name={playing ? 'pause' : 'play'} size={14} />
      </button>
      <button type="button" class="btn btn-sm btn-outline-secondary" aria-label={$previewMuted ? "Nyalakan suara preview" : "Matikan suara preview"} aria-pressed={$previewMuted} title={$previewMuted ? "Suara mati · klik untuk menyalakan" : "Suara nyala · klik untuk mematikan"} on:click={() => previewMuted.update(m => !m)}>
        <Icon name={$previewMuted ? 'volume-off' : 'volume'} size={14} />
      </button>
      <label class="playback-bar__range"><span class="visually-hidden">Posisi playback</span><input aria-label="Posisi playback" type="range" min="0" max={duration} step={1 / 30} value={time} on:input={e => seek(e.currentTarget.valueAsNumber)} /></label>
      <output class="playback-bar__time">{time.toFixed(1)} / {Number(duration).toFixed(1)} dtk</output>
    </div>
  {/if}
  {#if selected && selSpec}
    <div class="hl-selection" role="toolbar" aria-label={`Ukuran ${selSpec.label.toLowerCase()}`}>
      <span class="hl-selection__name">{selSpec.label}</span>
      <button type="button" class="btn btn-sm btn-outline-secondary" aria-label={`Perkecil ${selSpec.label.toLowerCase()}`} disabled={selValue <= selSpec.min} on:click={() => stepSize(-1)}><Icon name="minus" size={14} /></button>
      <output class="hl-selection__value tabular-nums" aria-live="polite">{displaySize(selSpec, selValue)}</output>
      <button type="button" class="btn btn-sm btn-outline-secondary" aria-label={`Perbesar ${selSpec.label.toLowerCase()}`} disabled={selValue >= selSpec.max} on:click={() => stepSize(1)}><Icon name="plus" size={14} /></button>
      {#if selected === 'media'}<span class="hl-selection__hint">Tarik tepi bawah untuk tinggi bingkai</span>{/if}
      <button type="button" class="btn btn-sm btn-ghost-secondary ms-auto" on:click={() => select(null)}>Selesai</button>
    </div>
  {/if}
  {#if issue}<p role="alert" class="text-danger small mb-0">{issue}</p>{/if}

<style>
  /* Coordinates are export pixels (1080 × 1920); the stage is scaled to fit. */
  .hl-stage { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; overflow: hidden; transform: scale(0.3333333333); transform-origin: top left; }
  .hl-frame { position: absolute; left: 0; width: 1080px; overflow: hidden; }
  .hl-empty { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; font: 600 40px Inter, sans-serif; }
  .hl-overlay { position: absolute; inset: 0; width: 1080px; height: 1920px; border: 0; pointer-events: none; }
  .drag-media { position: absolute; left: 0; width: 1080px; cursor: grab; touch-action: auto; }
  .drag-media.is-dragging { cursor: grabbing; }
  /* The canvas is light: outlines and guides use ink so they stay visible on white and on neon. */
  .drag-layer {
    position: absolute; padding: 0; border: 0; background: transparent;
    cursor: grab; touch-action: none; outline: 5px dashed transparent; outline-offset: 8px;
    transition: outline-color 120ms ease;
  }
  .drag-layer:hover, .drag-layer:focus-visible, .drag-layer.is-dragging { outline-color: rgba(17, 17, 15, .75); }
  .drag-layer.is-dragging { cursor: grabbing; }
  .center-guide { position: absolute; top: 0; bottom: 0; left: 539px; width: 2px; background: rgba(17, 17, 15, .55); pointer-events: none; }
  .safe-zone { position: absolute; inset: 100px 90px 240px 28px; border: 3px dashed #B7442B; pointer-events: none; }
  /* Selection: solid ink outline plus corner handles (export px; the stage is shown at about 1/3). */
  .sel-box { position: absolute; outline: 5px solid rgba(17, 17, 15, .85); outline-offset: 8px; pointer-events: none; }
  .sel-handle {
    position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0;
    border: 5px solid #11110F; border-radius: 10px; background: #FFFFFF; touch-action: none;
  }
  /* A larger invisible hit area than the visible square, for fingers. */
  .sel-handle::before { content: ""; position: absolute; inset: -40px; }
  .sel-handle--nw, .sel-handle--se { cursor: nwse-resize; }
  .sel-handle--ne, .sel-handle--sw { cursor: nesw-resize; }
  .sel-handle--edge { width: 120px; height: 36px; margin: -18px 0 0 -60px; border-radius: 18px; cursor: ns-resize; }
  .sel-handle:focus-visible { outline: 6px solid #B7442B; outline-offset: 6px; }
  .sel-handle.is-active { background: #F1FF32; }
  .hl-selection { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .5rem .75rem; border: 1px solid var(--tblr-border-color); border-radius: .75rem; background: var(--tblr-bg-surface); }
  .hl-selection__name { font-size: .8125rem; font-weight: 700; }
  .hl-selection__value { min-width: 4.25rem; text-align: center; font-size: .8125rem; font-weight: 600; }
  .hl-selection__hint { color: var(--tblr-secondary-color); font-size: .75rem; }
</style>
