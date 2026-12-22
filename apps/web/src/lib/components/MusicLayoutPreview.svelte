<script lang="ts">
  import PlaybackBar from "./PlaybackBar.svelte";
  import { requestPartTask } from "$lib/editor-tasks";
  import { requestTaskAt } from "$lib/preview-tasks";
  import { playableVideoSrc } from "$lib/playable-video";
  import { onMount, createEventDispatcher } from "svelte";
  import {
    brandRenderAssets, creditsOpacity, effectiveLyricLines, musicLayoutKind, musicLayoutLayers, musicLayoutLyricsHtml, musicLayoutOverflow, nowPlayingElapsedHtml,
    nowPlayingPlayer, nowPlayingProgress, reelKeptRange, renderMusicLayoutHtml, resolveMusicLayout, validateMusicLayout, vinylAngle, vinylLabelBox, type MusicLayoutPart, type MusicTextMeasure,
  } from "@ngomten/template-engine";
  import { previewGain, previewMuted, setPreviewSound } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { musicPlayhead, musicSeek } from "$lib/music-playhead";
  import ReelsTimeline from "./ReelsTimeline.svelte";
  import VideoTimeline from "./VideoTimeline.svelte";
  import { inKept, intoKept, keptPlayer, reelClock, sourceClock } from "$lib/kept-playback";
  import { applyTimedLineTiming, timedLineClips, timedLineIndex, type ClipTiming } from "$lib/reels-timeline";
  import { loadLyricsFonts } from "$lib/lyrics-fonts";
  import { imagesReady, liveDocument } from "$lib/live-document";
  import { cornerResizeStart, cornerResizeValue, displaySize, nudgeStep, sizeKeyDirection, type Box, type CornerResize } from "$lib/element-edit";
  import { cardReelsStepValue } from "$lib/card-reels-edit";
  import { canvasMeasure, musicLayoutDragPatch, musicLayoutLyricsBox, musicLayoutMediaBox, musicLayoutParts, musicLayoutResizeValue, musicLayoutSelection, partSizeSpec } from "$lib/music-layout-edit";
  import { onCentreLine, pressStart, pressTravel, type Pressed } from "$lib/press-drag";
  import CentreGuide from "./CentreGuide.svelte";
  import { axisNote, refusalNote, sayOnce } from "$lib/canvas-note";
  import ScaledPreview from "./ScaledPreview.svelte";
  import SafeZoneOverlay from "./editor/SafeZoneOverlay.svelte";
  import SelectionFrame from "./SelectionFrame.svelte";
  import SelectionBar from "./SelectionBar.svelte";
  import Icon from "./Icon.svelte";
  import VideoBackdrop from "./VideoBackdrop.svelte";

  /**
   * Preview of a music layout (music-layouts.ts): the overlay layers in iframes (the documents the
   * renderer captures), the clip placed and animated like the ffmpeg graph, and the lyric layer as
   * libass draws it. Parts (clip, logo, texts, lyrics) are selected, moved and resized in place.
   */
  export let config: Record<string, any>;
  export let asset: any = null;
  export let showSafeZone = false;
  const dispatch = createEventDispatcher();
  const workspaceBrand = useWorkspaceBrand();

  let stage: HTMLDivElement;
  let video: HTMLVideoElement;
  const frames: Record<string, HTMLIFrameElement> = {};
  let time = 0, playing = false, measuredDuration = 0;
  /** Restarts the playback clock (set on mount); it stops by itself when playback pauses. */
  let startClock = () => {};
  $: if (playing) startClock();
  let layoutIssue = "", mediaIssue = "";
  let previousAsset = "";
  /** Values of a drag or resize in progress (committed on release). */
  let live: Record<string, number> = {};
  let drag: Pressed<{ part: MusicLayoutPart; from: Record<string, number>; shift: [number, number]; refuse?: string; noted?: boolean }> | null = null;

  let measure: MusicTextMeasure | undefined;

  $: base = resolveMusicLayout(config, undefined, $workspaceBrand);
  $: c = { ...base, ...live };
  $: kind = musicLayoutKind(base);
  $: isVideo = asset?.type === "video" || asset?.mimeType?.startsWith("video/");
  // Seconds are the video's own (lyric lines too); Potong video keeps [range.start, range.end) and playback loops there.
  $: sourceDuration = isVideo ? measuredDuration || Number(asset?.duration) || 180 : base.mediaDuration;
  $: range = isVideo ? reelKeptRange(base, sourceDuration) : { start: 0, end: sourceDuration, duration: sourceDuration, trimmed: false };
  $: duration = range.end;
  /** The reel's own second: the record's turn, the progress bar and the credits start at the cut. */
  $: reelTime = reelClock(time, range);
  $: if (isVideo && video && !playing && !inKept(time, range)) seek(time);
  $: validationIssue = validateMusicLayout(base, { duration: range.duration });
  $: issue = validationIssue || layoutIssue || mediaIssue || (!asset ? "Pilih media utama sebelum render." : "");
  $: dispatch("validation", issue);
  // The overlay only changes with design and song fields: lyric edits and drags do not reload it.
  $: assets = brandRenderAssets($workspaceBrand);
  $: layers = validationIssue ? [] : musicLayoutLayers(base).filter((layer) => layer !== "knob");
  $: docs = Object.fromEntries(layers.map((layer) => [layer, renderMusicLayoutHtml({ ...base, lyrics: { status: "ready", lines: [] } }, layer, assets, { duration: range.duration })])) as Record<string, string>;
  // The frames keep their documents (liveDocument); the attributes only carry the first ones.
  let srcdocs: Record<string, string> | undefined;
  $: if (srcdocs === undefined) srcdocs = docs;
  $: lines = effectiveLyricLines(c, duration);
  /**
   * The lyric block is rebuilt from markup, so it follows the clock in 1/10 s steps instead of
   * every frame: the karaoke fill still moves smoothly enough to judge timing, and the browser
   * (Firefox above all, with its background-clip text) is not re-laying out text 60 times a second.
   */
  $: lyricTime = Math.floor(time * 10) / 10;
  $: lyricsHtml = validationIssue ? "" : musicLayoutLyricsHtml(c, lines, lyricTime, measure);
  $: media = musicLayoutMediaBox(c);
  $: label = kind === "vinyl" ? vinylLabelBox(c) : null;
  $: angle = kind === "vinyl" ? vinylAngle(c, reelTime) : 0;
  $: player = kind === "now-playing" && c.showProgress ? nowPlayingPlayer(c) : null;
  $: progress = player ? nowPlayingProgress(c, reelTime, range.duration) : null;
  $: elapsedHtml = player ? nowPlayingElapsedHtml(c, reelTime) : "";
  $: fade = kind === "anime-credit" ? creditsOpacity(c, reelTime) : 1;
  $: mediaSrc = asset?.type === "video" ? playableVideoSrc(asset) : asset ? `/api/storage/${asset.storageKey}` : "";
  $: fit = `width:100%;height:100%;object-fit:cover;object-position:${c.mediaFocusX}% ${c.mediaFocusY}%;display:block`;
  $: blurred = kind === "now-playing" || kind === "big-lyrics";

  // Fonts: the chosen lyric font (and Noto Sans JP for Japanese in a Latin font), then a fresh measure.
  let mounted = false, fontKey = "";
  $: wantFonts = `${c.lyricsFontFamily}|${lines.some((line) => /[぀-ヿ㐀-鿿]/.test(line.text + (line.translation || "")))}`;
  $: if (mounted && wantFonts !== fontKey) {
    fontKey = wantFonts;
    loadLyricsFonts(c.lyricsFontFamily, lines.flatMap((line) => [line.text, line.romanized || "", line.translation || ""])).then(() => { measure = canvasMeasure(); });
  }
  $: musicPlayhead.set(time);
  $: if ($musicSeek !== null) { seek($musicSeek); musicSeek.set(null); }
  $: if ((asset?.id || "") !== previousAsset) { previousAsset = asset?.id || ""; time = 0; playing = false; measuredDuration = 0; mediaIssue = ""; }
  // The timeline: every lyric line as a clip on one Lirik row (shown at line time + offset; edits write the lines).
  $: rawLines = (Array.isArray(config.lyrics?.lines) ? config.lyrics.lines : []) as Array<{ start: number; end: number; text: string }>;
  $: lyricClips = timedLineClips(rawLines, "lyric", sourceDuration, Number(base.lyricsOffsetSeconds) || 0);
  function onLyricTiming(change: { id: string; timing: ClipTiming }) {
    const index = timedLineIndex(change.id);
    if (index === null) return;
    dispatch("change", { ...config, lyrics: { ...(config.lyrics || { status: "ready" }), lines: applyTimedLineTiming(rawLines, index, change.timing, Number(base.lyricsOffsetSeconds) || 0), edited: true } });
  }
  function onLyricSelect(part: string) {
    const index = timedLineIndex(part);
    if (index === null) return;
    seek(Math.max(0, (rawLines[index]?.start ?? 0) + (Number(base.lyricsOffsetSeconds) || 0)));
    requestPartTask(stage, part);
  }
  $: setPreviewSound(video, $previewMuted, $previewGain);

  // ------------------------------------------------------------------ parts and boxes
  $: parts = musicLayoutParts(kind);
  let elementBoxes: Record<string, Box> = {};
  const findElement = (id: string): HTMLElement | null => {
    for (const layer of ["over", "credits"]) {
      const el = frames[layer]?.contentDocument?.getElementById(id);
      if (el) return el;
    }
    return null;
  };
  function measureElements() {
    const next: Record<string, Box> = {};
    for (const part of parts) {
      if (!part.element) continue;
      const el = findElement(part.element);
      const r = el?.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0 && (part.id !== "logo" || el!.children.length)) next[part.id] = { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    elementBoxes = next;
  }
  async function loaded(layer: string) {
    const doc = frames[layer]?.contentDocument;
    if (!doc) return;
    try {
      await doc.fonts.load("400 64px Inter");
      await doc.fonts.ready;
      await imagesReady(doc);
      if (doc !== frames[layer]?.contentDocument) return;
      if (layer === "over" || layer === "credits") {
        const problems = ["over", "credits"].map((name) => frames[name]?.contentDocument).filter(Boolean).map((d) => musicLayoutOverflow(d!)).filter(Boolean);
        layoutIssue = problems[0] || "";
      }
      measureElements();
    } catch { layoutIssue = "Logo, footer, atau font gagal dimuat."; }
  }
  /** A part's box in export px, following a drag in progress. */
  function partBox(part: MusicLayoutPart, current: Record<string, any>, boxes: Record<string, Box>, moving: typeof drag): Box | null {
    if (part.id === "media") return musicLayoutMediaBox(current);
    if (part.id === "lyrics") return current.lyricsVisible ? musicLayoutLyricsBox(kind, current) : null;
    const b = boxes[part.id];
    if (!b) return null;
    return moving?.part.id === part.id ? { ...b, left: b.left + moving.shift[0], top: b.top + moving.shift[1] } : b;
  }
  $: selectedId = $musicLayoutSelection;
  $: selected = parts.find((part) => part.id === selectedId) || null;
  $: selBox = selected ? partBox(selected, c, elementBoxes, drag) : null;
  $: selSpec = selected ? partSizeSpec(selected) : null;
  $: selValue = selSpec ? Number(c[selSpec.key]) : 0;
  const select = (id: string | null, request = true) => { musicLayoutSelection.set(id); if (id && request) requestPartTask(stage, id, parts.find((part) => part.id === id)?.label); };
  /**
   * The panel for a press: a click opens what is drawn under the pointer (the player's title, the
   * footer…; top frame first; the credits only while shown), a drag the dragged part's task; the
   * lyrics (drawn here) open Lirik.
   * A click on no part (null) opens only what it finds.
   */
  const pressTask = (event: { clientX: number; clientY: number }, part: MusicLayoutPart | null, moved: boolean) =>
    requestTaskAt(stage, moved || part?.id === "lyrics" ? [] : [fade > 0.05 ? frames.credits : undefined, frames.over, frames.record, frames.under], event, part?.id ?? "", part?.label);

  // ------------------------------------------------------------------ playback
  const follow = keptPlayer();
  function seek(next: number) {
    time = isVideo ? intoKept(next, range) : Math.max(0, Math.min(next, duration));
    follow.moved(time, range);
    if (video) video.currentTime = time;
  }
  async function toggle() {
    if (!asset) return;
    try {
      if (isVideo && video) {
        if (playing) { video.pause(); playing = false; }
        else { await video.play(); playing = true; }
      } else playing = !playing;
    } catch { mediaIssue = "Video tidak dapat diputar. Periksa format media."; }
  }

  // ------------------------------------------------------------------ move
  function startDrag(event: PointerEvent, part: MusicLayoutPart) {
    if (event.button !== 0 || !stage) return;
    // The panel follows on release (pressTask), so a click on the player's title opens Judul.
    select(part.id, false);
    if (part.id === "media" && event.pointerType === "touch") { pressTask(event, part, false); return; }
    // Centred lyrics have no margin to drag: the band only selects them, and says why when it is pulled.
    if (part.id === "lyrics" && part.y === "lyricsMarginV" && c.lyricsPosition === "middle") {
      drag = pressStart(event, stage, { part, from: {}, shift: [0, 0] as [number, number], refuse: "Lirik di posisi Tengah tidak bisa digeser. Ganti Posisi ke Atas atau Bawah di panel Lirik." });
      return;
    }
    const from: Record<string, number> = {};
    for (const key of [part.x, part.y]) if (key) from[key] = Number(base[key]);
    drag = pressStart(event, stage, { part, from, shift: [0, 0] as [number, number] });
  }
  function moveDrag(event: PointerEvent) {
    const travel = pressTravel(drag, event);
    if (!drag || !travel) return;
    const { dx, dy } = travel;
    drag = drag;
    if (drag.refuse) { sayOnce(stage, drag, refusalNote(drag.refuse, dx, dy)); return; }
    sayOnce(stage, drag, axisNote(drag.part.label, { x: !!drag.part.x, y: !!drag.part.y }, dx, dy));
    live = musicLayoutDragPatch(kind, base, drag.part, drag.from, dx, dy);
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
  function nudge(event: KeyboardEvent, part: MusicLayoutPart) {
    const step = nudgeStep(event);
    if (!step) return;
    event.preventDefault();
    const from: Record<string, number> = {};
    for (const key of [part.x, part.y]) if (key) from[key] = Number(base[key]);
    dispatch("change", { ...config, ...musicLayoutDragPatch(kind, base, part, from, step[0], step[1]) });
  }

  // ------------------------------------------------------------------ resize
  let resize: (CornerResize & { part: MusicLayoutPart }) | null = null;
  function startResize(event: PointerEvent) {
    if (event.button !== 0 || !stage || !selected || !selSpec || !selBox) return;
    resize = { ...cornerResizeStart(event, stage, selBox, Number(base[selSpec.key])), part: selected };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  }
  function moveResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    const spec = partSizeSpec(resize.part);
    const value = musicLayoutResizeValue(spec, cornerResizeValue(resize, event));
    live = { [spec.key]: value };
    if (resize.part.element) {
      const el = findElement(resize.part.element);
      if (el) { el.style.transformOrigin = "top center"; el.style.scale = String(value / Number(base[spec.key])); }
    }
  }
  function endResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    const next = live;
    resize = null;
    live = {};
    if (Object.keys(next).length) dispatch("change", { ...config, ...next });
  }
  function stepSize(part: MusicLayoutPart, direction: 1 | -1) {
    const spec = partSizeSpec(part);
    const next = cardReelsStepValue(spec, Number(base[spec.key]), direction);
    if (next !== null) dispatch("change", { ...config, [spec.key]: next });
  }
  function keySize(event: KeyboardEvent, part: MusicLayoutPart) {
    const direction = sizeKeyDirection(event);
    if (!direction) return;
    event.preventDefault();
    select(part.id);
    stepSize(part, direction);
  }

  onMount(() => {
    mounted = true;
    measure = canvasMeasure();
    for (const layer of Object.keys(frames)) if (frames[layer]?.contentDocument?.body?.childElementCount) loaded(layer);
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      frame = 0;
      if (playing) {
        if (isVideo && video) {
          time = video.currentTime;
          const to = follow.next(time, range, sourceDuration);
          if (to !== null) seek(to);
        } else time = (time + (now - last) / 1000) % duration;
      }
      last = now;
      // The clock only runs while playing: a paused preview does no work per frame.
      if (playing) frame = requestAnimationFrame(tick);
    };
    startClock = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    startClock();
    return () => { cancelAnimationFrame(frame); video?.pause(); musicLayoutSelection.set(null); };
  });
</script>

<svelte:window on:keydown={(e) => { if (e.key === "Escape" && selected && !resize) select(null); }} />

<ScaledPreview baseWidth={360} ratio="9 / 16" fitPanel={true} class="canva-preview-canvas preview-host {kind === 'lyric-meaning' ? 'preview-host--light' : 'preview-host--dark'}">
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div bind:this={stage} class="ml-stage" data-layout={kind} on:pointerdown={(e) => { if (!(e.target instanceof Element) || !e.target.closest(".drag-layer, .sel-handle")) select(null); }}
    on:pointerup={(e) => { if (e.target instanceof Element && !e.target.closest(".drag-layer, .sel-handle")) pressTask(e, null, false); }}>
    <div class="ml-backdrop">
      {#if asset && blurred}
        {#if isVideo}
          <VideoBackdrop {video} blur={c.blurIntensity} style="position:absolute;width:100%;height:100%;filter:blur({c.blurIntensity}px);transform:scale(1.06)" />
        {:else}<img src={mediaSrc} alt="" style="position:absolute;width:100%;height:100%;object-fit:cover;filter:blur({c.blurIntensity}px);transform:scale(1.06)" />{/if}
      {/if}
    </div>
    {#if docs.under}<iframe bind:this={frames.under} title="Latar layout musik" sandbox="allow-same-origin" srcdoc={srcdocs?.under} use:liveDocument={{ html: docs.under, onupdate: () => loaded("under") }} on:load={() => loaded("under")} class="ml-frame"></iframe>{/if}

    {#if kind === "vinyl" && label}
      <!-- The record and its label turn together, as ffmpeg rotates them. -->
      <div class="ml-disc" style="left:{media.left}px;top:{media.top}px;width:{media.width}px;height:{media.height}px;transform:rotate({angle}deg)">
        {#if docs.record}<iframe bind:this={frames.record} title="Piringan" sandbox="allow-same-origin" srcdoc={srcdocs?.record} use:liveDocument={{ html: docs.record, onupdate: () => loaded("record") }} on:load={() => loaded("record")} class="ml-frame" style="left:{-media.left}px;top:{-media.top}px"></iframe>{/if}
        <div class="ml-clip" style="left:{label.left - media.left}px;top:{label.top - media.top}px;width:{label.width}px;height:{label.height}px;border-radius:50%">
          {#if asset}
            {#if isVideo}
              <!-- svelte-ignore a11y_media_has_caption -->
              <video bind:this={video} src={mediaSrc} playsinline loop style={fit}
                on:loadedmetadata={() => { measuredDuration = video.duration; seek(sourceClock(0, range)); }} on:timeupdate={() => (time = video.currentTime)} on:seeked={() => (time = video.currentTime)}
                on:play={() => (playing = true)} on:pause={() => (playing = false)} on:error={() => (mediaIssue = "Media gagal dimuat.")}></video>
            {:else}<img src={mediaSrc} alt="Media musik" style={fit} on:error={() => (mediaIssue = "Media gagal dimuat.")} />{/if}
          {/if}
        </div>
      </div>
    {:else}
      <div class="ml-clip" style="left:{media.left}px;top:{media.top}px;width:{media.width}px;height:{media.height}px;border-radius:{c.boxRadius || 0}px">
        {#if asset}
          {#if isVideo}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video bind:this={video} src={mediaSrc} playsinline loop style={fit}
              on:loadedmetadata={() => { measuredDuration = video.duration; seek(sourceClock(0, range)); }} on:timeupdate={() => (time = video.currentTime)} on:seeked={() => (time = video.currentTime)}
              on:play={() => (playing = true)} on:pause={() => (playing = false)} on:error={() => (mediaIssue = "Media gagal dimuat.")}></video>
          {:else}<img src={mediaSrc} alt="Media musik" style={fit} on:error={() => (mediaIssue = "Media gagal dimuat.")} />{/if}
        {:else}<div class="ml-empty">Pilih video musik untuk Reels</div>{/if}
      </div>
    {/if}

    {#if player && progress}
      <!-- Progress as the ffmpeg graph draws it: a fill sliding in its canvas, the knob on even pixels. -->
      <div class="ml-progress" style="left:{player.fill.left}px;top:{player.fill.top}px;width:{progress.fillWidth}px;height:{player.fill.height}px;background:{c.textColor}"></div>
      <div class="ml-progress" style="left:{progress.knobLeft}px;top:{player.knobTop}px;width:{player.knobSize}px;height:{player.knobSize}px;border-radius:50%;background:{c.textColor}"></div>
    {/if}
    {#if docs.over}<iframe bind:this={frames.over} title="Preview layout musik" sandbox="allow-same-origin" srcdoc={srcdocs?.over} use:liveDocument={{ html: docs.over, onupdate: () => loaded("over") }} on:load={() => loaded("over")} class="ml-frame"></iframe>{/if}
    {#if docs.credits}<iframe bind:this={frames.credits} title="Kredit layout musik" sandbox="allow-same-origin" srcdoc={srcdocs?.credits} use:liveDocument={{ html: docs.credits, onupdate: () => loaded("credits") }} on:load={() => loaded("credits")} class="ml-frame" style="opacity:{fade}"></iframe>{/if}
    <div class="ml-lyrics-layer" aria-live="off">{@html elapsedHtml}{@html lyricsHtml}</div>

    {#if !validationIssue}
      {#each parts as part (part.id)}
        {@const b = partBox(part, c, elementBoxes, drag)}
        {#if b && (part.id !== "media" || asset)}
          <button type="button" class="drag-layer" class:drag-layer--band={part.id === "lyrics"} class:is-dragging={drag?.part.id === part.id} class:is-selected={selectedId === part.id}
            aria-label={`${part.label}: geser untuk memindahkan, panah untuk menggeser, + atau − untuk mengubah ukuran.`}
            style="left:{b.left}px;top:{b.top}px;width:{b.width}px;height:{b.height}px;{part.id === 'media' && kind === 'vinyl' ? 'border-radius:50%;' : ''}"
            on:pointerdown={(e) => startDrag(e, part)} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}
            on:keydown={(e) => { nudge(e, part); keySize(e, part); }} on:focus={() => select(part.id)}>
            <span class="drag-grip" aria-hidden="true"><Icon name="move" size={34} />{part.label}</span>
          </button>
        {/if}
      {/each}
      {#if drag?.moved && drag.part.x && drag.part.id !== "media" && onCentreLine(partBox(drag.part, c, elementBoxes, drag))}<CentreGuide />{/if}
      {#if selected && selBox && !drag?.moved}
        <SelectionFrame box={selBox} label={selected.label.toLowerCase()} active={!!resize} halo={kind !== "lyric-meaning"}
          onStart={startResize} onMove={moveResize} onEnd={endResize} onKey={(e) => selected && keySize(e, selected)} />
      {/if}
    {/if}
    {#if showSafeZone}<SafeZoneOverlay />{/if}
  </div>
</ScaledPreview>
<PlaybackBar {playing} time={reelTime} duration={range.duration} disabled={!asset} sound={isVideo} onToggle={toggle} onSeek={(at) => seek(sourceClock(at, range))} />
{#if isVideo && measuredDuration && !validationIssue}
  <VideoTimeline {asset} clips={lyricClips} cut={config} {sourceDuration} {range} {time} {playing} onseek={seek} ontrim={(cut) => dispatch("change", { ...config, ...cut })} ontiming={onLyricTiming} onselect={onLyricSelect} />
{:else if asset && !isVideo && !validationIssue && rawLines.length}
  <ReelsTimeline clips={lyricClips} sourceDuration={duration} range={null} {time} selected={null} {playing} on:seek={(e) => seek(e.detail)} on:timing={(e) => onLyricTiming(e.detail)} on:select={(e) => onLyricSelect(e.detail)} />
{/if}
{#if selected && selSpec}
  <SelectionBar label={selSpec.label} value={displaySize(selSpec, selValue)} atMin={selValue <= selSpec.min} atMax={selValue >= selSpec.max}
    onStep={(d) => selected && stepSize(selected, d)} onDone={() => select(null)} />
{/if}
{#if issue}<p role="alert" class="text-destructive text-sm mb-0">{issue}</p>{/if}

<style>
  /* Coordinates are export pixels (1080 × 1920); the stage is scaled to fit. */
  .ml-stage { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; transform: scale(0.3333333333); transform-origin: top left; overflow: hidden; background: #000; }
  .ml-backdrop { position: absolute; inset: 0; overflow: hidden; }
  .ml-frame { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; border: 0; pointer-events: none; background: transparent; color-scheme: normal; }
  .ml-clip { position: absolute; overflow: hidden; background: #000; }
  .ml-disc { position: absolute; transform-origin: center; }
  .ml-empty { position: absolute; inset: 40% 20px auto; color: #fff; font: 40px Inter, sans-serif; text-align: center; }
  .ml-progress { position: absolute; pointer-events: none; }
  .ml-lyrics-layer { position: absolute; inset: 0; pointer-events: none; }
  .drag-layer {
    position: absolute; display: grid; place-items: center; padding: 0; border: 0; background: transparent;
    cursor: grab; touch-action: none; outline: 6px dashed transparent; outline-offset: 6px; transition: outline-color 120ms ease;
  }
  .drag-layer--band { cursor: ns-resize; }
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
