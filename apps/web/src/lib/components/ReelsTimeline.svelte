<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import { insertPartId, type ReelsCardPart } from "$lib/card-reels-edit";
  import { applyClipTiming, moveClip, reelsTimelineClips, snapCandidates, tickLabel, timelineScale, timelineTicks, trimEnd, trimStart, trimVideo, type ClipTiming, type TimelineClip } from "$lib/reels-timeline";
  import Icon from "./Icon.svelte";

  /**
   * The timeline under the Reels Card preview, as a video editor draws it: a ruler of seconds with
   * the playhead, one track for the card and one per Sisipan gambar. A clip's body drags its start,
   * its edges trim it (snapping to whole seconds, the other clips and the video's ends), a tap
   * selects it and opens its panel; the ruler scrubs. The strip fits the video when it can and
   * scrolls when the video is long. Emits `seek` (seconds), `change` (config) and `select` (part).
   */
  export let config: Record<string, any>;
  /** The source video's length (the ruler runs over all of it). */
  export let sourceDuration = 0;
  /** Potong video: the kept part of a video (null for a still): the video track and the dimmed cut parts. */
  export let range: { start: number; end: number; duration: number } | null = null;
  export let time = 0;
  export let assets: any[] = [];
  export let selected: ReelsCardPart | null = null;
  export let playing = false;
  const dispatch = createEventDispatcher<{ seek: number; change: Record<string, any>; select: ReelsCardPart }>();

  let scroller: HTMLDivElement;
  let width = 0;
  $: duration = range ? range.end : sourceDuration;
  $: keptStart = range ? range.start : 0;
  $: pxPerSec = timelineScale(Math.max(0, width - 2), sourceDuration);
  $: innerWidth = Math.max(width, Math.ceil(sourceDuration * pxPerSec));
  // Positions are computed in reactive statements (not helper closures), so a new scale redraws everything.
  $: tickMarks = timelineTicks(sourceDuration, pxPerSec).ticks.map((t) => ({ t, left: Math.round(t * pxPerSec), label: tickLabel(t) }));
  $: clips = reelsTimelineClips(config, duration, assets);
  // The video track (Potong video): the kept part as a clip, the cut parts dimmed over every track.
  $: videoClip = range ? (liveRange ?? range) : null;
  $: cut = videoClip ? { left: Math.round(videoClip.start * pxPerSec), right: Math.round(videoClip.end * pxPerSec) } : null;
  let liveRange: { start: number; end: number } | null = null;
  /** The clip under the pointer while it is dragged (drawn instead of the config's). */
  let live: { id: string; start: number; end: number } | null = null;
  const partOf = (clip: TimelineClip): ReelsCardPart => (clip.kind === "card" ? "card" : clip.kind === "logo" ? "logo" : insertPartId(clip.id));
  const rowName = (clip: TimelineClip) => (clip.kind === "card" ? "Kartu" : clip.kind === "logo" ? "Logo" : "Gambar");
  $: drawn = clips.map((clip) => {
    const c = live && live.id === clip.id ? { ...clip, start: live.start, end: live.end } : clip;
    const left = Math.round(c.start * pxPerSec);
    return { clip, c, left, width: Math.max(14, Math.round(c.end * pxPerSec) - left), part: partOf(clip) };
  });
  $: playheadLeft = Math.round(time * pxPerSec);
  const seconds = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(".0", "").replace(".", ",");

  // Scrubbing: a press on the ruler or an empty part of a track moves the playhead.
  let scrubbing = false;
  const timeAt = (clientX: number) => {
    const rect = scroller.getBoundingClientRect();
    return Math.max(0, Math.min(sourceDuration, (clientX - rect.left + scroller.scrollLeft) / pxPerSec));
  };
  function startScrub(event: PointerEvent) {
    if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest(".rc-tl__clip")) return;
    scrubbing = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dispatch("seek", timeAt(event.clientX));
    event.preventDefault();
  }
  function moveScrub(event: PointerEvent) { if (scrubbing) dispatch("seek", timeAt(event.clientX)); }
  function endScrub() { scrubbing = false; }

  // Dragging a clip: move, or trim one edge. Committed on release; a press without movement selects.
  type Mode = "move" | "start" | "end";
  let drag: { clip: TimelineClip; mode: Mode; pointerId: number; x0: number; moved: boolean; next: ClipTiming | null } | null = null;
  const tolerance = () => 6 / pxPerSec;
  function startDrag(event: PointerEvent, clip: TimelineClip, mode: Mode) {
    if (event.button !== 0) return;
    drag = { clip, mode, pointerId: event.pointerId, x0: event.clientX, moved: false, next: null };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.stopPropagation();
    event.preventDefault();
  }
  function moveDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) < 3) return;
    drag.moved = true;
    const dt = dx / pxPerSec;
    const snaps = snapCandidates(clips, drag.clip.id, duration, pxPerSec, [keptStart]);
    const next = drag.mode === "move" ? moveClip(drag.clip, dt, duration, snaps, tolerance(), keptStart)
      : drag.mode === "start" ? trimStart(drag.clip, dt, duration, snaps, tolerance(), keptStart)
      : trimEnd(drag.clip, dt, duration, snaps, tolerance());
    drag.next = next;
    live = { id: drag.clip.id, start: next.start, end: next.duration === null ? duration : Math.min(duration, next.start + next.duration) };
  }
  function endDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const { clip, moved, next } = drag;
    drag = null;
    live = null;
    if (moved && next) dispatch("change", applyClipTiming(config, clip.id, next));
    else if (event.type === "pointerup") dispatch("select", partOf(clip));
  }
  // The video track's ends: Potong video, dragged like a clip's edges (the body only selects the video).
  let videoDrag: { edge: "start" | "end"; pointerId: number; x0: number; moved: boolean; next: { mediaTrimStart: number; mediaTrimEnd: number | null } | null } | null = null;
  function startVideoDrag(event: PointerEvent, edge: "start" | "end") {
    if (event.button !== 0 || !range) return;
    videoDrag = { edge, pointerId: event.pointerId, x0: event.clientX, moved: false, next: null };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.stopPropagation();
    event.preventDefault();
  }
  function moveVideoDrag(event: PointerEvent) {
    if (!videoDrag || !range || event.pointerId !== videoDrag.pointerId) return;
    const dx = event.clientX - videoDrag.x0;
    if (!videoDrag.moved && Math.abs(dx) < 3) return;
    videoDrag.moved = true;
    const snaps = snapCandidates(clips, "", sourceDuration, pxPerSec);
    const next = trimVideo(range, videoDrag.edge, dx / pxPerSec, sourceDuration, snaps, tolerance());
    videoDrag.next = next;
    liveRange = { start: next.mediaTrimStart, end: next.mediaTrimEnd ?? sourceDuration };
  }
  function endVideoDrag(event: PointerEvent) {
    if (!videoDrag || event.pointerId !== videoDrag.pointerId) return;
    const { moved, next } = videoDrag;
    videoDrag = null;
    liveRange = null;
    if (moved && next) dispatch("change", { ...config, ...next });
  }
  /** Arrow keys move a focused clip by 0,1 s (Shift: 1 s); with Alt they trim its end instead. */
  function keyClip(event: KeyboardEvent, clip: TimelineClip) {
    const dir = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!dir) return;
    event.preventDefault();
    const dt = dir * (event.shiftKey ? 1 : 0.1);
    dispatch("change", applyClipTiming(config, clip.id, event.altKey ? trimEnd(clip, dt, duration) : moveClip(clip, dt, duration)));
  }

  // The playhead stays in view while the video plays and the strip is wider than its box.
  $: if (scroller && playing && innerWidth > width) keepPlayheadVisible(playheadLeft);
  function keepPlayheadVisible(left: number) {
    if (left < scroller.scrollLeft + 24) scroller.scrollLeft = Math.max(0, left - 24);
    else if (left > scroller.scrollLeft + width - 24) scroller.scrollLeft = left - width + 24;
  }
</script>

<div class="rc-tl" data-testid="reels-timeline" role="group" aria-label="Timeline">
  <div class="rc-tl__names" aria-hidden="true">
    <span class="rc-tl__name rc-tl__name--ruler">{seconds(time)} dtk</span>
    {#each clips as clip (clip.id)}<span class="rc-tl__name" title={clip.label}>{rowName(clip)}</span>{/each}
    {#if !clips.length && !range}<span class="rc-tl__name">—</span>{/if}
    {#if range}<span class="rc-tl__name">Video</span>{/if}
  </div>
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div class="rc-tl__scroll" bind:this={scroller} bind:clientWidth={width} on:pointerdown={startScrub} on:pointermove={moveScrub} on:pointerup={endScrub} on:pointercancel={endScrub}>
    <div class="rc-tl__inner" style="width:{innerWidth}px">
      <div class="rc-tl__ruler" aria-hidden="true">
        {#each tickMarks as mark (mark.t)}<span class="rc-tl__tick" style="left:{mark.left}px"><i></i>{mark.label}</span>{/each}
      </div>
      {#each drawn as { clip, c, left, width: clipWidth, part } (clip.id)}
        <div class="rc-tl__track" data-kind={clip.kind}>
          <button type="button" class="rc-tl__clip" class:is-card={clip.kind === "card"} class:is-logo={clip.kind === "logo"} class:is-selected={selected === part} class:is-live={live?.id === clip.id} class:is-open={c.openEnd}
            data-testid="timeline-clip" data-clip={clip.id} style="left:{left}px;width:{clipWidth}px"
            aria-label="{clip.kind === 'card' ? 'Kartu' : clip.kind === 'logo' ? 'Logo' : `Sisipan ${clip.label}`}, detik {seconds(c.start)} sampai {c.openEnd ? 'akhir video' : seconds(c.end)}. Panah menggeser, Alt + panah mengubah durasi."
            title="{clip.label}: {seconds(c.start)} – {c.openEnd ? 'akhir' : seconds(c.end)} dtk"
            on:pointerdown={(e) => startDrag(e, clip, "move")} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={(e) => keyClip(e, clip)}>
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <span class="rc-tl__handle rc-tl__handle--l" on:pointerdown={(e) => startDrag(e, clip, "start")} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}></span>
            {#if clip.thumb}<img class="rc-tl__thumb" src={clip.thumb} alt="" loading="lazy" />{:else if clip.kind === "card"}<Icon name="rectangle-horizontal" size={12} />{:else if clip.kind === "logo"}<Icon name="stamp" size={12} />{/if}
            <span class="rc-tl__label">{clip.label}</span>
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <span class="rc-tl__handle rc-tl__handle--r" class:has-icon={c.openEnd} on:pointerdown={(e) => startDrag(e, clip, "end")} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}>{#if c.openEnd}<Icon name="chevron-right" size={10} />{/if}</span>
          </button>
        </div>
      {/each}
      {#if !clips.length && !range}<div class="rc-tl__track rc-tl__track--empty">Kartu disembunyikan dan belum ada sisipan gambar.</div>{/if}
      {#if range && videoClip && cut}
        <div class="rc-tl__track rc-tl__track--video" data-kind="video">
          <!-- svelte-ignore a11y-no-static-element-interactions -->
          <div class="rc-tl__clip rc-tl__clip--video" class:is-selected={selected === "media"} class:is-live={!!liveRange} data-testid="timeline-video" style="left:{cut.left}px;width:{Math.max(14, cut.right - cut.left)}px"
            title="Video yang dipakai: {seconds(videoClip.start)} – {seconds(videoClip.end)} dtk" on:pointerdown={(e) => { e.stopPropagation(); if (e.button === 0) dispatch("select", "media"); }}>
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <span class="rc-tl__handle rc-tl__handle--l rc-tl__handle--video" data-testid="timeline-video-start" title="Potong dari sini" on:pointerdown={(e) => startVideoDrag(e, "start")} on:pointermove={moveVideoDrag} on:pointerup={endVideoDrag} on:pointercancel={endVideoDrag}></span>
            <Icon name="film" size={12} /><span class="rc-tl__label">Video · {seconds(videoClip.end - videoClip.start)} dtk</span>
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <span class="rc-tl__handle rc-tl__handle--r rc-tl__handle--video" data-testid="timeline-video-end" title="Potong sampai sini" on:pointerdown={(e) => startVideoDrag(e, "end")} on:pointermove={moveVideoDrag} on:pointerup={endVideoDrag} on:pointercancel={endVideoDrag}></span>
          </div>
        </div>
        {#if cut.left > 0}<div class="rc-tl__cut" style="left:0;width:{cut.left}px" aria-hidden="true"></div>{/if}
        {#if cut.right < innerWidth}<div class="rc-tl__cut" style="left:{cut.right}px;right:0" aria-hidden="true"></div>{/if}
      {/if}
      <div class="rc-tl__playhead" style="left:{playheadLeft}px" aria-hidden="true"></div>
    </div>
  </div>
</div>

<style>
  /* A sibling of the scaled preview in the preview panel: it keeps its height (the preview shrinks), and
     with many tracks it scrolls vertically as a whole (names and clips together). */
  .rc-tl { display: grid; flex-shrink: 0; grid-template-columns: 3.4rem minmax(0, 1fr); width: 100%; max-height: 11.5rem; overflow-x: hidden; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius); background: var(--card); font-size: .6875rem; user-select: none; }
  .rc-tl__names { display: grid; grid-auto-rows: 1.75rem; border-right: 1px solid var(--border); }
  .rc-tl__name { display: flex; align-items: center; padding-inline: .45rem; overflow: hidden; color: var(--muted-foreground); font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
  .rc-tl__name--ruler { color: var(--foreground); font-variant-numeric: tabular-nums; }
  .rc-tl__scroll { position: relative; overflow-x: auto; overflow-y: hidden; touch-action: pan-x; scrollbar-width: thin; cursor: text; }
  .rc-tl__inner { position: relative; display: grid; grid-auto-rows: 1.75rem; min-height: 100%; }
  .rc-tl__ruler { position: relative; border-bottom: 1px solid var(--border); background: color-mix(in oklab, var(--muted) 55%, transparent); }
  .rc-tl__tick { position: absolute; top: 0; bottom: 0; display: flex; align-items: flex-end; gap: .2rem; padding-bottom: .15rem; color: var(--muted-foreground); font-variant-numeric: tabular-nums; transform: translateX(-1px); white-space: nowrap; }
  .rc-tl__tick i { display: block; width: 1px; height: .5rem; background: var(--border); }
  .rc-tl__track { position: relative; border-bottom: 1px solid color-mix(in oklab, var(--border) 60%, transparent); }
  .rc-tl__track:last-of-type { border-bottom: 0; }
  .rc-tl__track--empty { display: flex; align-items: center; padding-inline: .5rem; color: var(--muted-foreground); white-space: nowrap; }
  .rc-tl__clip {
    position: absolute; top: .2rem; bottom: .2rem; display: flex; align-items: center; gap: .3rem; padding: 0 .55rem; overflow: hidden;
    border: 1px solid color-mix(in oklab, var(--foreground) 25%, var(--border)); border-radius: .35rem; background: var(--muted); color: var(--foreground);
    font: inherit; font-weight: 600; text-align: left; white-space: nowrap; cursor: grab; touch-action: none;
  }
  .rc-tl__clip.is-card { background: var(--foreground); color: var(--background); border-color: var(--foreground); }
  .rc-tl__clip.is-logo { background: color-mix(in oklab, var(--foreground) 10%, var(--card)); }
  .rc-tl__clip--video { cursor: default; background: color-mix(in oklab, var(--primary) 18%, var(--card)); border-color: color-mix(in oklab, var(--primary) 45%, var(--border)); }
  .rc-tl__handle--video { width: .7rem; cursor: ew-resize; }
  .rc-tl__handle--video::before { height: 70%; opacity: .8; }
  /* The cut parts of the video (Potong video) over every track; the ruler stays readable. */
  .rc-tl__cut { position: absolute; top: 1.75rem; bottom: 0; background: color-mix(in oklab, var(--muted-foreground) 22%, transparent); pointer-events: none; }
  .rc-tl__clip.is-live { cursor: grabbing; }
  .rc-tl__clip.is-selected { outline: 2px solid var(--foreground); outline-offset: 1px; }
  .rc-tl__clip:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
  .rc-tl__clip.is-open { border-right-style: dashed; }
  .rc-tl__label { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; }
  .rc-tl__thumb { width: 1rem; height: 1rem; flex: none; border-radius: .2rem; object-fit: cover; }
  .rc-tl__handle { position: absolute; top: 0; bottom: 0; width: .55rem; cursor: ew-resize; touch-action: none; display: flex; align-items: center; justify-content: center; }
  .rc-tl__handle--l { left: 0; }
  .rc-tl__handle--r { right: 0; }
  .rc-tl__handle::before { content: ""; width: 2px; height: 55%; border-radius: 1px; background: currentColor; opacity: .35; }
  .rc-tl__handle--r.has-icon::before { display: none; }
  .rc-tl__clip:hover .rc-tl__handle::before, .rc-tl__clip.is-selected .rc-tl__handle::before { opacity: .8; }
  .rc-tl__playhead { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--primary); pointer-events: none; }
  .rc-tl__playhead::before { content: ""; position: absolute; top: 0; left: -4px; border: 5px solid transparent; border-top: 6px solid var(--primary); }
  /* Touch: taller rows and wider edges to grab. */
  @media (hover: none) {
    .rc-tl__names, .rc-tl__inner { grid-auto-rows: 2.1rem; }
    .rc-tl__cut { top: 2.1rem; }
    .rc-tl__handle { width: .9rem; }
    .rc-tl__handle--video { width: 1.1rem; }
  }
</style>
