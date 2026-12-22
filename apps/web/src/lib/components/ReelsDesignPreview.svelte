<script lang="ts">
  import { clockLabel } from "$lib/playback-time";
  import PlaybackBar from "./PlaybackBar.svelte";
  import { requestPartTask } from "$lib/editor-tasks";
  import { requestTaskAt } from "$lib/preview-tasks";
  import { playableVideoSrc } from "$lib/playable-video";
  import { onMount, createEventDispatcher } from "svelte";
  import {
    brandRenderAssets, comparePlayback, compareState, cutConfig, reelKeptRange, reelsDesignDuration, reelsDesignKind, reelsDesignOverflow, reelsUnitAnimations, renderReelsDesignHtml, resolveReelsDesign,
    unitOpacity, validateReelsDesign, type ReelsDesignPart, type ReelsMediaInfo, type ReelsUnitAnimation,
  } from "@ngomten/template-engine";
  import { previewGain, previewMuted, setPreviewSound } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { imagesReady, liveDocument } from "$lib/live-document";
  import { cornerResizeStart, cornerResizeValue, displaySize, nudgeStep, sizeKeyDirection, union, type Box, type CornerResize } from "$lib/element-edit";
  import { cardReelsStepValue } from "$lib/card-reels-edit";
  import { reelsClipMediaStyle, reelsClips, reelsDesignDragPatch, reelsDesignEdgePatch, reelsDesignParts, reelsDesignSelection, reelsDesignSizePatch, reelsPartSizeSpec } from "$lib/reels-design-edit";
  import { onCentreLine, pressStart, pressTravel, type Pressed } from "$lib/press-drag";
  import CentreGuide from "./CentreGuide.svelte";
  import { axisNote, sayOnce } from "$lib/canvas-note";
  import ScaledPreview from "./ScaledPreview.svelte";
  import VideoTimeline from "./VideoTimeline.svelte";
  import { keptPlayer, reelClock, sourceClock, type KeptRange } from "$lib/kept-playback";
  import SafeZoneOverlay from "./editor/SafeZoneOverlay.svelte";
  import SelectionFrame from "./SelectionFrame.svelte";
  import SelectionBar from "./SelectionBar.svelte";
  import Icon from "./Icon.svelte";
  import VideoBackdrop from "./VideoBackdrop.svelte";

  /**
   * Preview of the reels designs (reels-designs.ts): the overlay layers in iframes (the documents the
   * renderer captures), the clips cropped and placed like the ffmpeg graph, Compare's two playback
   * modes, and the animated units (quote words, fact contents) at the opacity ffmpeg gives each
   * frame. Clips, logos, texts, labels, the VS capsule and the card are selected, moved and resized
   * in place.
   */
  export let config: Record<string, any>;
  export let asset: any = null;
  /** Compare's media B. */
  export let secondary: any = null;
  export let showSafeZone = false;
  const dispatch = createEventDispatcher();
  const workspaceBrand = useWorkspaceBrand();

  let stage: HTMLDivElement;
  const videos: Record<string, HTMLVideoElement | undefined> = {};
  const frames: Record<string, HTMLIFrameElement | undefined> = {};
  let time = 0, playing = false, measuredA = 0, measuredB = 0;
  /** Restarts the playback clock (set on mount); it stops by itself when playback pauses. */
  let startClock = () => {};
  $: if (playing) startClock();
  let layoutIssue = "", mediaIssue = "";
  let overVersion = 0;
  let previousMedia = "";
  /** Values of a drag or resize in progress (committed on release). */
  let live: Record<string, number> = {};
  let drag: Pressed<{ part: ReelsDesignPart; from: Record<string, number>; shift: [number, number]; noted?: boolean }> | null = null;

  const isVideoAsset = (item: any) => item?.type === "video" || Boolean(item?.mimeType?.startsWith("video/"));
  $: base = resolveReelsDesign(config, undefined, $workspaceBrand);
  $: c = { ...base, ...live };
  $: kind = reelsDesignKind(base);
  $: isVideoA = isVideoAsset(asset);
  $: isVideoB = isVideoAsset(secondary);
  // `time` is the reel's own second (Bergantian runs past A). Potong video: A plays its kept part, [range.start, range.end) of the source.
  $: sourceDuration = isVideoA ? measuredA || Number(asset?.duration) || 180 : base.mediaDuration;
  let range: KeptRange;
  $: range = isVideoA ? reelKeptRange(base, sourceDuration) : { start: 0, end: sourceDuration, duration: sourceDuration, trimmed: false };
  $: infoA = { duration: range.duration, isVideo: isVideoA } as ReelsMediaInfo;
  $: infoB = kind === "compare" && secondary ? { duration: isVideoB ? measuredB || secondary?.duration || 180 : base.mediaDuration, isVideo: isVideoB } as ReelsMediaInfo : null;
  $: duration = reelsDesignDuration(base, infoA, infoB);
  $: playback = kind === "compare" ? comparePlayback(base, infoA, infoB) : null;
  $: validationIssue = validateReelsDesign(base, { duration });
  $: issue = validationIssue || layoutIssue || mediaIssue || (!asset ? "Pilih media utama sebelum render." : "") || (kind === "compare" && !secondary ? "Pilih media B sebelum render." : "");
  $: dispatch("validation", issue);
  // The overlay only changes with design and text fields: playback and drags do not reload it.
  $: assets = brandRenderAssets($workspaceBrand);
  $: docs = validationIssue ? null : {
    under: renderReelsDesignHtml(base, "under", assets),
    // The units start as at 0 s; the opacities below follow the playhead.
    over: renderReelsDesignHtml(base, "over", assets, { at: 0, duration: 180 }),
  };
  // The frames keep their documents (liveDocument); the attributes only carry the first ones.
  let srcdocs: { under: string; over: string } | null | undefined;
  $: if (srcdocs === undefined) srcdocs = docs;
  $: animations = validationIssue ? [] : reelsUnitAnimations(cutConfig(c, isVideoA ? reelKeptRange(base, sourceDuration) : null), duration);
  $: applyOpacities(animations, time, overVersion);
  $: clips = reelsClips(c);
  $: state = playback ? compareState(c, playback, time, infoB) : null;
  $: blurSigma = Math.sqrt((2 * c.blurIntensity * c.blurIntensity + 2 * c.blurIntensity) / 3);
  const mediaSrc = (item: any) => item?.type === "video" ? playableVideoSrc(item) : item ? `/api/storage/${item.storageKey}` : "";
  $: mediaKey = `${asset?.id || ""}|${secondary?.id || ""}`;
  $: if (mediaKey !== previousMedia) { previousMedia = mediaKey; time = 0; playing = false; measuredA = 0; measuredB = 0; mediaIssue = ""; }
  $: setPreviewSound(videos.a, $previewMuted, $previewGain);
  // Bersamaan: the sound is A's. Bergantian: B's sound plays in its turn.
  $: setPreviewSound(videos.b, $previewMuted || !playback?.sequence, $previewGain);

  function applyOpacities(list: ReelsUnitAnimation[], at: number, _version: number) {
    const doc = frames.over?.contentDocument;
    if (!doc) return;
    for (const animation of list) {
      const el = doc.getElementById(animation.id);
      if (el) el.style.opacity = String(unitOpacity(animation, at));
    }
  }

  // ------------------------------------------------------------------ parts and boxes
  $: parts = reelsDesignParts(kind);
  let elementBoxes: Record<string, Box> = {};
  const findElement = (id: string): HTMLElement | null => frames.over?.contentDocument?.getElementById(id) ?? null;
  function measureElements() {
    const next: Record<string, Box> = {};
    for (const part of parts) {
      if (!part.element) continue;
      const el = findElement(part.element);
      if (!el) continue;
      const box = part.children ? union(Array.from(el.children).map((child) => child.getBoundingClientRect())) : union([el.getBoundingClientRect()]);
      if (box && box.width > 0 && box.height > 0) next[part.id] = box;
    }
    elementBoxes = next;
  }
  async function loaded(layer: "under" | "over") {
    const doc = frames[layer]?.contentDocument;
    if (!doc) return;
    try {
      await doc.fonts.load("400 64px Inter");
      await doc.fonts.ready;
      await imagesReady(doc);
      if (doc !== frames[layer]?.contentDocument) return;
      if (layer === "over") {
        layoutIssue = reelsDesignOverflow(doc) || "";
        overVersion += 1;
        measureElements();
      }
    } catch { layoutIssue = "Logo, footer, atau font gagal dimuat."; }
  }
  /** A part's box in export px, following a drag in progress. */
  function partBox(part: ReelsDesignPart, current: Record<string, any>, boxes: Record<string, Box>, moving: typeof drag): Box | null {
    if (part.clip) return reelsClips(current).find((clip) => clip.id === part.clip)?.box ?? null;
    const b = boxes[part.id];
    if (!b) return null;
    return moving?.part.id === part.id ? { ...b, left: b.left + moving.shift[0], top: b.top + moving.shift[1] } : b;
  }
  $: selectedId = $reelsDesignSelection;
  $: selected = parts.find((part) => part.id === selectedId) || null;
  $: selBox = selected ? partBox(selected, c, elementBoxes, drag) : null;
  $: selSpec = selected ? reelsPartSizeSpec(selected) : null;
  $: selValue = selSpec ? Number(c[selSpec.key]) : 0;
  const select = (id: string | null, request = true) => { reelsDesignSelection.set(id); if (id && request) requestPartTask(stage, id, parts.find((part) => part.id === id)?.label); };
  /**
   * The panel for a press: a click opens what is drawn under the pointer (the quote's credit, a fact,
   * the footer…), a drag the dragged part's task. A click on no part (null) opens only what it finds.
   */
  const pressTask = (event: { clientX: number; clientY: number }, part: ReelsDesignPart | null, moved: boolean) =>
    requestTaskAt(stage, moved ? [] : [frames.over, frames.under], event, part?.id ?? "", part?.label);

  // ------------------------------------------------------------------ playback
  /** Where each clip's media is, and whether it plays, at output time `at`. */
  function mediaAt(at: number): Record<string, { time: number; active: boolean }> {
    if (playback) {
      const s = compareState(c, playback, at, infoB);
      return {
        a: { time: sourceClock(s.a, range), active: playback.sequence ? at < playback.switchAt : at < infoA.duration },
        b: { time: s.b, active: playback.sequence ? at >= playback.switchAt && s.b < (infoB?.duration ?? 0) : at < (infoB?.duration ?? 0) },
      };
    }
    return { a: { time: sourceClock(at, range), active: at < infoA.duration } };
  }
  function syncMedia(at: number, play: boolean) {
    const targets = mediaAt(at);
    for (const [id, target] of Object.entries(targets)) {
      const video = videos[id];
      if (!video || !video.duration) continue;
      const run = play && target.active;
      if (Math.abs(video.currentTime - target.time) > (run ? 0.3 : 0.01)) video.currentTime = Math.min(target.time, video.duration);
      if (run && video.paused) video.play().catch(() => (mediaIssue = "Video tidak dapat diputar. Periksa format media."));
      if (!run && !video.paused) video.pause();
    }
  }
  /** Follows media A through its pieces (Belah klip). */
  const follow = keptPlayer();
  /** The reel's second A is at; past its last piece the reel goes on (B's turn) or starts again. */
  function clockOfA(video: HTMLVideoElement): number {
    const to = follow.next(video.currentTime, range, sourceDuration);
    if (to === null) return follow.reel(video.currentTime, range);
    if (follow.wrapped || !range.pieces) return range.duration;
    video.currentTime = to;
    return follow.reel(to, range);
  }
  function seek(next: number) {
    time = Math.max(0, Math.min(next, duration));
    follow.moved(sourceClock(time, range), range);
    syncMedia(time, playing);
  }
  // A new cut: the clips move to where the reel now is.
  let cutAt = "";
  $: if (JSON.stringify(range) !== cutAt) { cutAt = JSON.stringify(range); seek(time); }
  function toggle() {
    if (!asset) return;
    playing = !playing;
    if (playing && time >= duration - 0.02) time = 0;
    syncMedia(time, playing);
  }

  // ------------------------------------------------------------------ move
  function startDrag(event: PointerEvent, part: ReelsDesignPart) {
    if (event.button !== 0 || !stage) return;
    // The panel follows on release (pressTask), so a click on the quote's credit opens Sumber.
    select(part.id, false);
    if (part.clip && event.pointerType === "touch") { pressTask(event, part, false); return; }
    const from: Record<string, number> = {};
    for (const key of [part.x, part.y]) if (key) from[key] = Number(base[key]);
    drag = pressStart(event, stage, { part, from, shift: [0, 0] as [number, number] });
  }
  function moveDrag(event: PointerEvent) {
    const travel = pressTravel(drag, event);
    if (!drag || !travel) return;
    const { dx, dy } = travel;
    drag = drag;
    sayOnce(stage, drag, axisNote(drag.part.label, { x: !!drag.part.x, y: !!drag.part.y }, dx, dy));
    live = reelsDesignDragPatch(kind, drag.part, drag.from, dx, dy);
    if (drag.part.element) {
      // Overlay parts follow in their own document; the overlay re-renders on release.
      const sx = drag.part.x ? live[drag.part.x] - drag.from[drag.part.x] : 0;
      const sy = drag.part.y ? (live[drag.part.y] - drag.from[drag.part.y]) * (drag.part.invertY ? -1 : 1) : 0;
      drag.shift = [sx, sy];
      const el = findElement(drag.part.element);
      if (el) el.style.translate = `${sx}px ${sy}px`;
      drag = drag;
    }
  }
  function endDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const moved = drag.moved && Object.keys(live).length > 0;
    const pressed = drag;
    const next = live;
    drag = null;
    live = {};
    if (moved) dispatch("change", { ...config, ...next });
    if (event.type === "pointerup") pressTask(event, pressed.part, pressed.moved);
  }
  function nudge(event: KeyboardEvent, part: ReelsDesignPart) {
    const step = nudgeStep(event);
    if (!step) return;
    event.preventDefault();
    const from: Record<string, number> = {};
    for (const key of [part.x, part.y]) if (key) from[key] = Number(base[key]);
    dispatch("change", { ...config, ...reelsDesignDragPatch(kind, part, from, step[0], step[1]) });
  }

  // ------------------------------------------------------------------ resize
  let resize: (CornerResize & { part: ReelsDesignPart; mode: "corner" | "frame"; y: number; scale: number }) | null = null;
  function startResize(event: PointerEvent, mode: "corner" | "frame") {
    if (event.button !== 0 || !stage || !selected || !selSpec || !selBox) return;
    const from = mode === "frame" && selected.edge ? Number(base[selected.edge.key]) : Number(base[selSpec.key]);
    resize = { ...cornerResizeStart(event, stage, selBox, from), part: selected, mode, y: event.clientY, scale: 1080 / stage.getBoundingClientRect().width };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  }
  function moveResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    if (resize.mode === "frame") {
      live = reelsDesignEdgePatch(kind, resize.part, resize.from, (event.clientY - resize.y) * resize.scale);
      return;
    }
    const spec = reelsPartSizeSpec(resize.part);
    live = reelsDesignSizePatch(kind, resize.part, base, cornerResizeValue(resize, event));
    if (resize.part.element) {
      const el = findElement(resize.part.element);
      if (el) { el.style.transformOrigin = "top left"; el.style.scale = String(live[spec.key] / Number(base[spec.key])); }
    }
  }
  function endResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    const next = live;
    resize = null;
    live = {};
    if (Object.keys(next).length) dispatch("change", { ...config, ...next });
  }
  function stepSize(part: ReelsDesignPart, direction: 1 | -1) {
    const spec = reelsPartSizeSpec(part);
    const next = cardReelsStepValue(spec, Number(base[spec.key]), direction);
    if (next !== null) dispatch("change", { ...config, ...reelsDesignSizePatch(kind, part, base, next) });
  }
  function keySize(event: KeyboardEvent, part: ReelsDesignPart) {
    const direction = sizeKeyDirection(event);
    if (!direction) return;
    event.preventDefault();
    select(part.id);
    stepSize(part, direction);
  }

  onMount(() => {
    for (const layer of ["under", "over"] as const) if (frames[layer]?.contentDocument?.body?.childElementCount) loaded(layer);
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      frame = 0;
      if (playing) {
        // The playing video is the clock (sound stays in step); a photo runs on the frame clock.
        const targets = mediaAt(time);
        const clock = Object.entries(targets).find(([id, target]) => target.active && videos[id] && !videos[id]!.paused);
        if (clock) {
          const [id] = clock;
          time = id === "b" && playback?.sequence ? playback.switchAt + videos.b!.currentTime : id === "a" ? clockOfA(videos.a!) : videos[id]!.currentTime;
        } else time += (now - last) / 1000;
        if (time >= duration) { time = 0; follow.moved(sourceClock(0, range), range); }
        syncMedia(time, true);
      }
      last = now;
      // The clock only runs while playing: a paused preview does no work per frame.
      if (playing) frame = requestAnimationFrame(tick);
    };
    startClock = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    startClock();
    return () => { cancelAnimationFrame(frame); Object.values(videos).forEach((video) => video?.pause()); reelsDesignSelection.set(null); };
  });
</script>

<svelte:window on:keydown={(e) => { if (e.key === "Escape" && selected && !resize) select(null); }} />

<ScaledPreview baseWidth={360} ratio="9 / 16" fitPanel={true} class="canva-preview-canvas preview-host {kind === 'facts' ? 'preview-host--light' : 'preview-host--dark'}">
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div bind:this={stage} class="rd-stage" data-design={kind} on:pointerdown={(e) => { if (!(e.target instanceof Element) || !e.target.closest(".drag-layer, .sel-handle")) select(null); }}
    on:pointerup={(e) => { if (e.target instanceof Element && !e.target.closest(".drag-layer, .sel-handle")) pressTask(e, null, false); }}>
    {#if kind === "quote" && asset && c.bgMode !== "color"}
      <!-- The clip's blurred copy, as ffmpeg's boxblur (σ of two box passes). -->
      <div class="rd-backdrop" aria-hidden="true" style="inset:{-Math.round(blurSigma * 2)}px;filter:blur({blurSigma.toFixed(1)}px)">
        {#if isVideoA}<VideoBackdrop video={videos.a} blur={blurSigma} style="display:block;width:100%;height:100%" />
        {:else}<img src={mediaSrc(asset)} alt="" style="width:100%;height:100%;object-fit:cover" />{/if}
      </div>
    {/if}
    {#if docs}<iframe bind:this={frames.under} title="Latar template reels" sandbox="allow-same-origin" srcdoc={srcdocs?.under} use:liveDocument={{ html: docs.under, onupdate: () => loaded("under") }} on:load={() => loaded("under")} class="rd-frame"></iframe>{/if}

    {#each clips as clip (clip.id)}
      {@const media = clip.id === "a" ? asset : secondary}
      {@const dim = state ? (clip.id === "a" ? state.dimA : state.dimB) : 0}
      <div class="rd-clip" data-clip={clip.id} style="left:{clip.box.left}px;top:{clip.box.top}px;width:{clip.box.width}px;height:{clip.box.height}px;border-radius:{clip.radius}px">
        {#if media}
          {#if isVideoAsset(media)}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video bind:this={videos[clip.id]} src={mediaSrc(media)} playsinline preload="auto" style={reelsClipMediaStyle(clip)}
              on:loadedmetadata={(e) => { if (clip.id === "a") measuredA = e.currentTarget.duration; else measuredB = e.currentTarget.duration; syncMedia(time, playing); }}
              on:error={() => (mediaIssue = "Media gagal dimuat.")}></video>
          {:else}<img src={mediaSrc(media)} alt={clip.id === "a" ? "Media A" : "Media B"} style={reelsClipMediaStyle(clip)} on:error={() => (mediaIssue = "Media gagal dimuat.")} />{/if}
        {:else}<div class="rd-empty">{clip.id === "b" ? "Pilih media B di Lainnya" : "Pilih media untuk Reels"}</div>{/if}
        {#if dim > 0}<div class="rd-dim" style="background:rgba(0,0,0,{dim})"></div>{/if}
      </div>
    {/each}

    {#if docs}<iframe bind:this={frames.over} title="Preview template reels" sandbox="allow-same-origin" srcdoc={srcdocs?.over} use:liveDocument={{ html: docs.over, onupdate: () => { applyOpacities(animations, time, overVersion); loaded("over"); } }} on:load={() => loaded("over")} class="rd-frame"></iframe>{/if}

    {#if !validationIssue}
      {#each parts as part (part.id)}
        {@const b = partBox(part, c, elementBoxes, drag)}
        {#if b && (!part.clip || (part.clip === "a" ? asset : secondary) || kind === "compare")}
          <button type="button" class="drag-layer" class:is-dragging={drag?.part.id === part.id} class:is-selected={selectedId === part.id}
            aria-label={`${part.label}: geser untuk memindahkan, panah untuk menggeser, + atau − untuk mengubah ukuran.`}
            style="left:{b.left}px;top:{b.top}px;width:{b.width}px;height:{b.height}px"
            on:pointerdown={(e) => startDrag(e, part)} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}
            on:keydown={(e) => { nudge(e, part); keySize(e, part); }} on:focus={() => select(part.id)}>
            <span class="drag-grip" aria-hidden="true"><Icon name="move" size={34} />{part.label}</span>
          </button>
        {/if}
      {/each}
      {#if drag?.moved && drag.part.x && onCentreLine(partBox(drag.part, c, elementBoxes, drag))}<CentreGuide />{/if}
      {#if selected && selBox && !drag?.moved}
        <SelectionFrame box={selBox} label={selected.label.toLowerCase()} active={!!resize} halo={kind !== "facts"}
          edge={selected.edge ? { left: selBox.left + selBox.width / 2, label: selected.edge.label } : null}
          onStart={startResize} onMove={moveResize} onEnd={endResize} onKey={(e) => selected && keySize(e, selected)} />
      {/if}
    {/if}
    {#if showSafeZone}<SafeZoneOverlay />{/if}
  </div>
</ScaledPreview>
<PlaybackBar {playing} {time} {duration} disabled={!asset} sound={isVideoA || isVideoB} onToggle={toggle} onSeek={seek} />
{#if isVideoA && measuredA}
  <VideoTimeline {asset} cut={config} {sourceDuration} {range} time={sourceClock(time, range)} {playing} onseek={(at) => seek(reelClock(at, range))} ontrim={(cut) => dispatch("change", { ...config, ...cut })} />
{/if}
{#if playback?.sequence}<p class="text-muted-foreground text-xs mb-0">Bergantian: media A diputar dulu (sampai {clockLabel(playback.switchAt)}), lalu media B.</p>{/if}
{#if selected && selSpec}
  <SelectionBar label={selSpec.label} value={displaySize(selSpec, selValue)} atMin={selValue <= selSpec.min} atMax={selValue >= selSpec.max}
    hint={selected.edge ? "Tarik tepi bawah untuk tinggi" : ""} onStep={(d) => selected && stepSize(selected, d)} onDone={() => select(null)} />
{/if}
{#if issue}<p role="alert" class="text-destructive text-sm mb-0">{issue}</p>{/if}

<style>
  /* Coordinates are export pixels (1080 × 1920); the stage is scaled to fit. */
  .rd-stage { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; transform: scale(0.3333333333); transform-origin: top left; overflow: hidden; background: #000; }
  .rd-backdrop { position: absolute; overflow: hidden; }
  .rd-frame { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; border: 0; pointer-events: none; background: transparent; color-scheme: normal; }
  .rd-clip { position: absolute; overflow: hidden; background: #000; }
  .rd-dim { position: absolute; inset: 0; pointer-events: none; }
  .rd-empty { position: absolute; inset: 40% 20px auto; color: #fff; font: 40px Inter, sans-serif; text-align: center; }
  .drag-layer {
    position: absolute; display: grid; place-items: center; padding: 0; border: 0; background: transparent;
    cursor: grab; touch-action: none; outline: 6px dashed transparent; outline-offset: 6px; transition: outline-color 120ms ease;
  }
  .drag-layer:hover, .drag-layer:focus-visible, .drag-layer.is-dragging { outline-color: #F1FF32; }
  .drag-layer.is-dragging { cursor: grabbing; }
  .drag-layer.is-selected { outline-color: transparent; }
  .drag-grip {
    display: inline-flex; align-items: center; gap: 12px; padding: 12px 22px; border-radius: 999px;
    background: rgba(0, 0, 0, .72); color: #fff; font: 700 28px Inter, sans-serif; opacity: 0; pointer-events: none; transition: opacity 120ms ease;
  }
  .drag-layer:hover .drag-grip, .drag-layer:focus-visible .drag-grip { opacity: 1; }
  .drag-layer.is-dragging .drag-grip { opacity: 0; }
  @media (hover: none) { .drag-grip { opacity: .85; } }
</style>
