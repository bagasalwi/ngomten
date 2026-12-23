<script lang="ts">
  import { createEventDispatcher, onMount, tick } from "svelte";
  import { clockLabel } from "$lib/playback-time";
  import { TIMELINE_ZOOM_STEPS, clipRow, moveClip, snapCandidates, snapTime, stepTimelineZoom, tickLabel, timelineRows, timelineScale, timelineStartsFolded, timelineTicks, trimEnd, trimStart, type ClipTiming, type TimelineClip } from "$lib/reels-timeline";
  import { dropPiece, mediaPieces, splitPiece, trimPieceEdge, type MediaPiece, type PiecesConfig, type PiecesPatch } from "@ngomten/template-engine/src/media-pieces";
  import { requestPartTask } from "$lib/editor-tasks";
  import { previewSound } from "$lib/preview-sound";
  import Icon from "./Icon.svelte";

  /**
   * The timeline under a reel's preview, as a video editor draws it: a ruler of seconds with the
   * playhead, then one row per layer (the card, the logo, each Sisipan gambar, every subtitle line
   * on one row, every lyric line on one row) and, for a video, the Video row with the kept part
   * (Potong video), or its pieces numbered in play order (Belah klip), and the audio wave;
   * last, the reel's music (Audio), which runs under all of it. A clip's body drags its start, its edges trim it (snapping to
   * whole seconds, the other clips and the video's ends), a tap selects it; the ruler scrubs. The
   * strip fits the video when it can and scrolls when the video is long; − and + (or Ctrl + scroll)
   * zoom it, keeping the playhead in place. Edges and clips also snap to the playhead. Delete on a
   * focused clip asks the parent to remove it. On a phone a timeline with many rows starts folded
   * to one summary row. The parent builds the clips (reels-timeline.ts) and writes the timings back.
   * Emits `seek` (seconds), `timing` ({ id, timing }), `trim` (the config keys of the new cut),
   * `select` (the clip's part, or "media") and `remove` (the clip's id).
   */
  export let clips: TimelineClip[] = [];
  /** The source video's length (the ruler runs over all of it). */
  export let sourceDuration = 0;
  /** Potong video: the kept part of a video (null for a still): the Video row and the dimmed cut parts. */
  export let range: { start: number; end: number; duration: number } | null = null;
  /** The config's cut (mediaTrimStart / mediaTrimEnd / mediaPieces): what the Video row draws and edits. */
  export let cut: PiecesConfig | null = null;
  /** The audio peaks of the video (0–1 per `peaksStep` seconds), drawn on the Video row; null = none. */
  export let peaks: number[] | null = null;
  export let peaksStep = 0.05;
  export let time = 0;
  export let selected: string | null = null;
  export let playing = false;
  const dispatch = createEventDispatcher<{ seek: number; timing: { id: string; timing: ClipTiming }; trim: PiecesPatch; select: string; remove: string }>();

  const ROW_NAMES: Record<TimelineClip["kind"], string> = { card: "Kartu", logo: "Logo", insert: "Gambar", subtitle: "Subtitle", lyric: "Lirik" };
  let scroller: HTMLDivElement;
  let width = 0;
  $: duration = range ? range.end : sourceDuration;
  $: keptStart = range ? range.start : 0;
  let zoom = 1;
  $: pxPerSec = timelineScale(Math.max(0, width - 2), sourceDuration, zoom);
  const zoomFirst = TIMELINE_ZOOM_STEPS[0], zoomLast = TIMELINE_ZOOM_STEPS[TIMELINE_ZOOM_STEPS.length - 1];
  /** Zoom one step; the playhead keeps its place on screen. */
  async function zoomBy(direction: 1 | -1) {
    const next = stepTimelineZoom(zoom, direction);
    if (next === zoom) return;
    const offset = scroller ? playheadLeft - scroller.scrollLeft : 0;
    zoom = next;
    await tick();
    if (scroller) scroller.scrollLeft = Math.max(0, Math.round(time * pxPerSec) - offset);
  }
  // Phones and short screens: many rows would push the preview away, so the strip starts as one summary row.
  let folded = false;
  $: song = range ? $previewSound?.music ?? null : null;
  $: rowCount = timelineRows(clips).length + (range ? 1 : 0) + (song ? 1 : 0);
  onMount(() => {
    folded = timelineStartsFolded(rowCount, { width: window.innerWidth, height: window.innerHeight });
    // Ctrl (⌘) + scroll zooms; a pinch sends many events, so steps are spaced.
    let last = 0;
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      if (event.timeStamp - last < 220) return;
      last = event.timeStamp;
      void zoomBy(event.deltaY < 0 ? 1 : -1);
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller?.removeEventListener("wheel", onWheel);
  });
  $: innerWidth = Math.max(width, Math.ceil(sourceDuration * pxPerSec));
  // Positions are computed in reactive statements (not helper closures), so a new scale redraws everything.
  $: tickMarks = timelineTicks(sourceDuration, pxPerSec).ticks.map((t) => ({ t, left: Math.round(t * pxPerSec), label: tickLabel(t) }));
  /** The clip under the pointer while it is dragged (drawn instead of the parent's). */
  let live: { id: string; start: number; end: number } | null = null;
  $: rows = timelineRows(clips).map((row) => ({
    ...row,
    drawn: row.clips.map((clip) => {
      const c = live && live.id === clip.id ? { ...clip, start: live.start, end: live.end } : clip;
      const left = Math.round(c.start * pxPerSec);
      return { clip, c, left, width: Math.max(14, Math.round(c.end * pxPerSec) - left), part: clip.part ?? clip.id };
    }),
  }));
  $: playheadLeft = Math.round(time * pxPerSec);
  // The Video row: every kept piece as a clip, the parts left out dimmed over every row, the wave behind.
  let livePieces: MediaPiece[] | null = null;
  $: pieces = range ? (livePieces ?? (cut ? mediaPieces(cut, sourceDuration) : [{ start: range.start, end: range.end }])) : [];
  $: drawnPieces = pieces.map((piece) => ({ piece, left: Math.round(piece.start * pxPerSec), right: Math.round(piece.end * pxPerSec) }));
  $: gaps = gapsBetween(drawnPieces, innerWidth);
  function gapsBetween(drawn: Array<{ left: number; right: number }>, width: number) {
    const out: Array<{ left: number; right: number }> = [];
    let from = 0;
    for (const { left, right } of [...drawn].sort((a, b) => a.left - b.left)) { if (left > from) out.push({ left: from, right: left }); from = Math.max(from, right); }
    if (drawn.length && from < width) out.push({ left: from, right: width });
    return out;
  }
  /** The piece last tapped: what "Buang bagian" and Delete act on. */
  let picked: number | null = null;
  $: if (picked !== null && (pieces.length < 2 || picked >= pieces.length)) picked = null;
  $: splitHere = cut && range ? splitPiece(cut, time, sourceDuration) : null;
  function split() { if (splitHere) dispatch("trim", splitHere); }
  function drop(index: number | null) {
    const next = cut && index !== null ? dropPiece(cut, index, sourceDuration) : null;
    if (next) { picked = null; dispatch("trim", next); }
  }
  function keyPiece(event: KeyboardEvent, index: number) {
    if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); drop(index); return; }
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); picked = index; dispatch("select", "media"); return; }
    const dir = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!dir || !cut) return;
    // As for clips: Alt + arrows trim the end; plain arrows the start.
    event.preventDefault();
    const edge = event.altKey ? "end" : "start", next = trimPieceEdge(cut, index, edge, pieces[index][edge] + dir * (event.shiftKey ? 1 : 0.1), sourceDuration);
    if (next) dispatch("trim", next);
  }
  /** The wave as one SVG path: a bar per pixel column (the loudest peak in that column), mirrored around the middle. */
  $: wavePath = wavePathFor(peaks, peaksStep, pxPerSec, sourceDuration);
  function wavePathFor(values: number[] | null, step: number, scale: number, length: number): string {
    if (!values?.length || !(scale > 0) || !(step > 0)) return "";
    const columns = Math.max(1, Math.round(length * scale));
    const perColumn = 1 / scale / step;
    let d = "";
    for (let x = 0; x < columns; x++) {
      const from = Math.floor(x * perColumn), to = Math.max(from + 1, Math.floor((x + 1) * perColumn));
      let loudest = 0;
      for (let i = from; i < to && i < values.length; i++) if (values[i] > loudest) loudest = values[i];
      const h = Math.max(0.5, loudest * 12);
      d += `M${x + 0.5} ${14 - h}V${14 + h}`;
    }
    return d;
  }

  // Scrubbing: a press on the ruler or an empty part of a row moves the playhead.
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
    // Timed text (subtitles, lyrics) snaps only to its own neighbours and the seconds, not to every layer.
    const dragged = drag.clip;
    const others = dragged.kind === "subtitle" || dragged.kind === "lyric" ? clips.filter((clip) => clipRow(clip) === clipRow(dragged)) : clips;
    const snaps = snapCandidates(others, dragged.id, duration, pxPerSec, [keptStart, time]);
    const next = drag.mode === "move" ? moveClip(dragged, dt, duration, snaps, tolerance(), keptStart)
      : drag.mode === "start" ? trimStart(dragged, dt, duration, snaps, tolerance(), keptStart)
      : trimEnd(dragged, dt, duration, snaps, tolerance());
    drag.next = next;
    live = { id: dragged.id, start: next.start, end: next.duration === null ? duration : Math.min(duration, next.start + next.duration) };
  }
  function endDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const { clip, moved, next } = drag;
    drag = null;
    live = null;
    if (moved && next) dispatch("timing", { id: clip.id, timing: next });
    else if (event.type === "pointerup") dispatch("select", clip.part ?? clip.id);
  }
  // A piece's ends, dragged like a clip's edges (its body only selects it).
  let videoDrag: { index: number; edge: "start" | "end"; from: number; pointerId: number; x0: number; moved: boolean; next: PiecesPatch | null } | null = null;
  function startVideoDrag(event: PointerEvent, index: number, edge: "start" | "end") {
    if (event.button !== 0 || !cut) return;
    videoDrag = { index, edge, from: pieces[index][edge], pointerId: event.pointerId, x0: event.clientX, moved: false, next: null };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.stopPropagation();
    event.preventDefault();
  }
  function moveVideoDrag(event: PointerEvent) {
    if (!videoDrag || !cut || event.pointerId !== videoDrag.pointerId) return;
    const dx = event.clientX - videoDrag.x0;
    if (!videoDrag.moved && Math.abs(dx) < 3) return;
    videoDrag.moved = true;
    const snaps = snapCandidates(clips, "", sourceDuration, pxPerSec, [time]);
    const next = trimPieceEdge(cut, videoDrag.index, videoDrag.edge, snapTime(videoDrag.from + dx / pxPerSec, snaps, tolerance()), sourceDuration);
    videoDrag.next = next;
    if (next) livePieces = next.mediaPieces ?? [{ start: next.mediaTrimStart, end: next.mediaTrimEnd ?? sourceDuration }];
  }
  function endVideoDrag(event: PointerEvent) {
    if (!videoDrag || event.pointerId !== videoDrag.pointerId) return;
    const { moved, next } = videoDrag;
    videoDrag = null;
    livePieces = null;
    if (moved && next) dispatch("trim", next);
  }
  /** Arrow keys move a focused clip by 0,1 s (Shift: 1 s); with Alt they trim its end instead. */
  function keyClip(event: KeyboardEvent, clip: TimelineClip) {
    if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); dispatch("remove", clip.id); return; }
    const dir = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!dir) return;
    event.preventDefault();
    const dt = dir * (event.shiftKey ? 1 : 0.1);
    dispatch("timing", { id: clip.id, timing: event.altKey ? trimEnd(clip, dt, duration) : moveClip(clip, dt, duration, [], 0, keptStart) });
  }

  // The playhead stays in view while the video plays and the strip is wider than its box.
  $: if (scroller && playing && innerWidth > width) keepPlayheadVisible(playheadLeft);
  function keepPlayheadVisible(left: number) {
    if (left < scroller.scrollLeft + 24) scroller.scrollLeft = Math.max(0, left - 24);
    else if (left > scroller.scrollLeft + width - 24) scroller.scrollLeft = left - width + 24;
  }
  const kindLabel = (clip: TimelineClip) => (clip.kind === "card" ? "Kartu" : clip.kind === "logo" ? "Logo" : clip.kind === "subtitle" ? `Subtitle "${clip.label}"` : clip.kind === "lyric" ? `Lirik "${clip.label}"` : `Sisipan ${clip.label}`);
</script>

<div class="rc-tl" data-testid="reels-timeline" role="group" aria-label="Timeline">
  <div class="rc-tl__names" aria-hidden="true">
    <span class="rc-tl__name rc-tl__name--ruler">{clockLabel(time)}</span>
    {#if folded}<span class="rc-tl__name">{rowCount} baris</span>{/if}
    {#each folded ? [] : rows as row (row.row)}<span class="rc-tl__name" title={row.clips.length === 1 ? row.clips[0].label : `${row.clips.length} baris`}>{ROW_NAMES[row.kind]}{row.clips.length > 1 && row.kind !== "insert" ? ` ${row.clips.length}` : ""}</span>{/each}
    {#if !rows.length && !range}<span class="rc-tl__name">—</span>{/if}
    {#if range && !folded}<span class="rc-tl__name">Video</span>{/if}
    {#if song && !folded}<span class="rc-tl__name">Musik</span>{/if}
  </div>
  <div class="rc-tl__tools" role="group" aria-label="Alat timeline">
    {#if cut && range}
      {#if picked !== null}<button type="button" class="rc-tl__tool" data-testid="timeline-drop" aria-label="Buang bagian {picked + 1}" title="Buang bagian {picked + 1} (Delete)" on:click={() => drop(picked)}><Icon name="trash" size={12} /></button>{/if}
      <button type="button" class="rc-tl__tool" data-split data-testid="timeline-split" aria-label="Belah video di posisi putar" title={splitHere ? "Belah di posisi putar (S)" : "Belah: geser posisi putar ke tengah bagian video"} disabled={!splitHere} on:click={split}><Icon name="scissors" size={12} /></button>
    {/if}
    {#if rowCount > 1}
      <button type="button" class="rc-tl__tool" aria-expanded={!folded} aria-label={folded ? "Buka semua baris timeline" : "Lipat timeline jadi satu baris"} title={folded ? "Buka semua baris" : "Lipat jadi satu baris"} on:click={() => (folded = !folded)}><Icon name={folded ? "chevron-down" : "chevron-up"} size={12} /></button>
    {/if}
    <button type="button" class="rc-tl__tool" aria-label="Perkecil timeline" title="Perkecil timeline" disabled={zoom <= zoomFirst} on:click={() => zoomBy(-1)}><Icon name="minus" size={12} /></button>
    <button type="button" class="rc-tl__tool" aria-label="Perbesar timeline" title="Perbesar timeline (Ctrl + scroll)" disabled={zoom >= zoomLast} on:click={() => zoomBy(1)}><Icon name="plus" size={12} /></button>
  </div>
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div class="rc-tl__scroll" bind:this={scroller} bind:clientWidth={width} on:pointerdown={startScrub} on:pointermove={moveScrub} on:pointerup={endScrub} on:pointercancel={endScrub}>
    <div class="rc-tl__inner" style="width:{innerWidth}px">
      <div class="rc-tl__ruler" aria-hidden="true">
        {#each tickMarks as mark (mark.t)}<span class="rc-tl__tick" style="left:{mark.left}px"><i></i>{mark.label}</span>{/each}
      </div>
      {#if folded}
        <!-- One summary row: every clip as a thin bar (the kept part of the video too); open the timeline to change them. -->
        <div class="rc-tl__track rc-tl__track--summary" data-testid="timeline-summary">
          {#each drawnPieces as { left, right }, index (index)}<span class="rc-tl__mini rc-tl__mini--video" style="left:{left}px;width:{Math.max(2, right - left)}px"></span>{/each}
          {#each rows as row, index (row.row)}{#each row.drawn as { clip, left, width: clipWidth } (clip.id)}<span class="rc-tl__mini" data-kind={clip.kind} style="left:{left}px;width:{clipWidth}px;top:{20 + (index % 3) * 22}%"></span>{/each}{/each}
        </div>
      {/if}
      {#each folded ? [] : rows as row (row.row)}
        <div class="rc-tl__track" data-kind={row.kind} data-row={row.row}>
          {#each row.drawn as { clip, c, left, width: clipWidth, part } (clip.id)}
            <button type="button" class="rc-tl__clip" class:is-card={clip.kind === "card"} class:is-logo={clip.kind === "logo"} class:is-text={clip.kind === "subtitle" || clip.kind === "lyric"} class:is-selected={selected === part} class:is-live={live?.id === clip.id} class:is-open={c.openEnd}
              data-testid="timeline-clip" data-clip={clip.id} style="left:{left}px;width:{clipWidth}px"
              aria-label="{kindLabel(clip)}, dari {clockLabel(c.start)} sampai {c.openEnd ? 'akhir video' : clockLabel(c.end)}. Panah menggeser, Alt + panah mengubah durasi{clip.kind === 'insert' ? ', Delete menghapus' : ''}."
              title="{clip.label}: {clockLabel(c.start)} – {c.openEnd ? 'akhir' : clockLabel(c.end)}"
              on:pointerdown={(e) => startDrag(e, clip, "move")} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={(e) => keyClip(e, clip)}>
              <!-- svelte-ignore a11y-no-static-element-interactions -->
              <span class="rc-tl__handle rc-tl__handle--l" on:pointerdown={(e) => startDrag(e, clip, "start")} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}></span>
              {#if clip.thumb}<img class="rc-tl__thumb" src={clip.thumb} alt="" loading="lazy" />{:else if clip.kind === "card"}<Icon name="rectangle-horizontal" size={12} />{:else if clip.kind === "logo"}<Icon name="stamp" size={12} />{/if}
              <span class="rc-tl__label">{clip.label}</span>
              <!-- svelte-ignore a11y-no-static-element-interactions -->
              <span class="rc-tl__handle rc-tl__handle--r" class:has-icon={c.openEnd} on:pointerdown={(e) => startDrag(e, clip, "end")} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}>{#if c.openEnd}<Icon name="chevron-right" size={10} />{/if}</span>
            </button>
          {/each}
        </div>
      {/each}
      {#if !rows.length && !range}<div class="rc-tl__track rc-tl__track--empty">Belum ada lapisan berwaktu di reel ini.</div>{/if}
      {#if range && !folded}
        <div class="rc-tl__track rc-tl__track--video" data-kind="video">
          {#if wavePath}<svg class="rc-tl__wave" viewBox="0 0 {innerWidth} 28" preserveAspectRatio="none" aria-hidden="true" data-testid="timeline-wave"><path d={wavePath} /></svg>{/if}
          {#each drawnPieces as { piece, left, right }, index (index)}
            <button type="button" class="rc-tl__clip rc-tl__clip--video" class:is-selected={pieces.length > 1 ? picked === index : selected === "media"} class:is-live={videoDrag?.moved && videoDrag.index === index} data-testid="timeline-video" style="left:{left}px;width:{Math.max(14, right - left)}px"
              aria-label="{pieces.length > 1 ? `Bagian ${index + 1} dari ${pieces.length}` : 'Video yang dipakai'}, dari {clockLabel(piece.start)} sampai {clockLabel(piece.end)}. Panah mengubah awal, Alt + panah mengubah akhir{pieces.length > 1 ? ', Delete membuang bagian ini' : ''}."
              title="{pieces.length > 1 ? `Bagian ${index + 1}` : 'Video yang dipakai'}: {clockLabel(piece.start)} – {clockLabel(piece.end)}" on:keydown={(e) => keyPiece(e, index)}
              on:pointerdown={(e) => { e.stopPropagation(); if (e.button === 0) { picked = pieces.length > 1 ? index : null; dispatch("select", "media"); } }}>
              <!-- svelte-ignore a11y-no-static-element-interactions -->
              <span class="rc-tl__handle rc-tl__handle--l rc-tl__handle--video" data-testid="timeline-video-start" title="Potong dari sini" on:pointerdown={(e) => startVideoDrag(e, index, "start")} on:pointermove={moveVideoDrag} on:pointerup={endVideoDrag} on:pointercancel={endVideoDrag}></span>
              {#if pieces.length > 1}<b>{index + 1}</b>{:else}<Icon name="film" size={12} />{/if}<span class="rc-tl__label">{pieces.length > 1 ? clockLabel(piece.end - piece.start) : `Video · ${clockLabel(piece.end - piece.start)}`}</span>
              <!-- svelte-ignore a11y-no-static-element-interactions -->
              <span class="rc-tl__handle rc-tl__handle--r rc-tl__handle--video" data-testid="timeline-video-end" title="Potong sampai sini" on:pointerdown={(e) => startVideoDrag(e, index, "end")} on:pointermove={moveVideoDrag} on:pointerup={endVideoDrag} on:pointercancel={endVideoDrag}></span>
            </button>
          {/each}
        </div>
        {#if song && range}
          {@const left = Math.round(range.start * pxPerSec)}
          <div class="rc-tl__track" data-kind="music">
            <button type="button" class="rc-tl__clip rc-tl__clip--music" data-testid="timeline-music" style="left:{left}px;width:{Math.max(14, Math.round(range.end * pxPerSec) - left)}px" aria-label="Musik {song.name}. Buka Audio." title="{song.name}: diputar sepanjang reels"
              on:click={(e) => requestPartTask(e.currentTarget, "music")}><Icon name="music" size={12} /><span class="rc-tl__label">{song.name}</span></button>
          </div>
        {/if}
        {#each gaps as gap (gap.left)}<div class="rc-tl__cut" style="left:{gap.left}px;width:{gap.right - gap.left}px" aria-hidden="true"></div>{/each}
      {/if}
      <div class="rc-tl__playhead" style="left:{playheadLeft}px" aria-hidden="true"></div>
    </div>
  </div>
</div>

<style>
  /* A sibling of the scaled preview in the preview panel: it keeps its height (the preview shrinks), and
     with many rows it scrolls vertically as a whole (names and clips together). */
  .rc-tl { position: relative; display: grid; flex-shrink: 0; grid-template-columns: 3.4rem minmax(0, 1fr); width: 100%; max-height: 11.5rem; overflow-x: hidden; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius); background: var(--card); font-size: .6875rem; user-select: none; }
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
  /* The card is the clip that matters most: the darkest grey, not ink (ink is the main button's). */
  .rc-tl__clip.is-card { background: color-mix(in oklab, var(--foreground) 32%, var(--card)); border-color: color-mix(in oklab, var(--foreground) 55%, var(--border)); }
  .rc-tl__clip.is-logo { background: color-mix(in oklab, var(--foreground) 10%, var(--card)); }
  .rc-tl__clip.is-text { padding-inline: .4rem; font-weight: 500; background: color-mix(in oklab, var(--primary) 10%, var(--card)); }
  /* Translucent, so the wave behind shows through the kept part too. */
  .rc-tl__clip--video { cursor: default; background: color-mix(in oklab, var(--primary) 22%, transparent); border-color: color-mix(in oklab, var(--primary) 45%, var(--border)); }
  .rc-tl__clip--video .rc-tl__label { text-shadow: 0 0 3px var(--card), 0 0 3px var(--card); }
  .rc-tl__clip--music { cursor: pointer; font-weight: 500; background: color-mix(in oklab, var(--foreground) 7%, var(--card)); }
  .rc-tl__handle--video { width: .7rem; cursor: ew-resize; }
  .rc-tl__handle--video::before { height: 70%; opacity: .8; }
  /* The audio wave behind the Video row's clip, over the whole video. */
  .rc-tl__wave { position: absolute; inset: 0; width: 100%; height: 100%; color: color-mix(in oklab, var(--foreground) 55%, transparent); pointer-events: none; }
  .rc-tl__wave path { stroke: currentColor; stroke-width: 1; fill: none; }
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
  /* The cut parts of the video (Potong video) over every row; the ruler stays readable. */
  .rc-tl__cut { position: absolute; top: 1.75rem; bottom: 0; background: color-mix(in oklab, var(--muted-foreground) 22%, transparent); pointer-events: none; }
  /* Fold and zoom, over the ruler's right end (the ruler scrolls under them). */
  .rc-tl__tools { position: absolute; top: 0; right: 0; z-index: 3; display: flex; height: 1.75rem; align-items: center; gap: 1px; padding-inline: .15rem; border-left: 1px solid var(--border); border-bottom: 1px solid var(--border); border-bottom-left-radius: .35rem; background: var(--card); }
  .rc-tl__tool { display: grid; width: 1.5rem; height: 1.5rem; place-items: center; padding: 0; border: 0; border-radius: .3rem; background: transparent; color: var(--foreground); cursor: pointer; }
  .rc-tl__tool:hover:not(:disabled) { background: var(--muted); }
  .rc-tl__tool:disabled { color: var(--muted-foreground); opacity: .5; cursor: default; }
  .rc-tl__tool:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .rc-tl__track--summary { cursor: text; }
  .rc-tl__mini { position: absolute; height: 16%; min-width: 2px; border-radius: 2px; background: color-mix(in oklab, var(--foreground) 55%, transparent); pointer-events: none; }
  .rc-tl__mini[data-kind="card"] { background: var(--foreground); }
  .rc-tl__mini--video { top: 12%; height: 76%; background: color-mix(in oklab, var(--primary) 18%, transparent); }
  .rc-tl__playhead { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--primary); pointer-events: none; }
  .rc-tl__playhead::before { content: ""; position: absolute; top: 0; left: -4px; border: 5px solid transparent; border-top: 6px solid var(--primary); }
  /* Touch: taller rows and wider edges to grab; the tools are 36px, the size of a small button. */
  @media (hover: none) {
    .rc-tl__names, .rc-tl__inner { grid-auto-rows: 2.25rem; }
    .rc-tl__cut { top: 2.25rem; }
    .rc-tl__handle { width: .9rem; }
    .rc-tl__handle--video { width: 1.1rem; }
    .rc-tl__tools { height: 2.25rem; }
    .rc-tl__tool { width: 2.25rem; height: 2.25rem; }
  }
</style>
