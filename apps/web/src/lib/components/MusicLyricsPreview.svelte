<script lang="ts">
  import PlaybackBar from "./PlaybackBar.svelte";
  import { requestPartTask } from "$lib/editor-tasks";
  import { requestTaskAt } from "$lib/preview-tasks";
  import { playableVideoSrc } from "$lib/playable-video";
  import { onMount, createEventDispatcher } from "svelte";
  import { brandRenderAssets, reelKeptRange, renderMusicLyricsHtml, resolveMusicLyrics, musicLyricsOverflow, validateMusicLyrics, musicCardLeft, effectiveLyricLines, musicLyricsBlockHtml } from "@ngomten/template-engine";
  import { previewGain, previewMuted, setPreviewSound } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { musicPlayhead, musicSeek } from "$lib/music-playhead";
  import ReelsTimeline from "./ReelsTimeline.svelte";
  import VideoTimeline from "./VideoTimeline.svelte";
  import { inKept, intoKept, keptPlayer, reelClock, sourceClock } from "$lib/kept-playback";
  import { applyTimedLineTiming, timedLineClips, timedLineIndex, type ClipTiming } from "$lib/reels-timeline";
  import { loadLyricsFonts } from "$lib/lyrics-fonts";
  import { imagesReady, liveDocument } from "$lib/live-document";
  import { cornerResizeStart, cornerResizeValue, displaySize, sizeKeyDirection, type CornerResize, type SizeSpec } from "$lib/element-edit";
  import { MUSIC_SIZES, cardReelsDragValue, cardReelsLogoLeft, cardReelsMediaBox, cardReelsSizeSpec, cardReelsStepValue, mediaAspectOf, musicSelection, onCanvas, type MusicPart } from "$lib/card-reels-edit";
  import { onCentreLine, pressStart, pressTravel, type Pressed } from "$lib/press-drag";
  import CentreGuide from "./CentreGuide.svelte";
  import { axisNote, refusalNote, sayOnce } from "$lib/canvas-note";
  import { SNAP } from "$lib/element-edit";
  import ScaledPreview from "./ScaledPreview.svelte";
  import SafeZoneOverlay from "./editor/SafeZoneOverlay.svelte";
  import SelectionFrame from "./SelectionFrame.svelte";
  import SelectionBar from "./SelectionBar.svelte";
  import Icon from "./Icon.svelte";
  import VideoBackdrop from "./VideoBackdrop.svelte";
  export let config: Record<string, any>;
  export let asset: any = null;
  export let showSafeZone = false;
  const dispatch = createEventDispatcher();
  let iframe: HTMLIFrameElement;
  let video: HTMLVideoElement;
  let stage: HTMLDivElement;
  let time = 0, playing = false, measuredDuration = 0;
  /** Restarts the playback clock (set on mount); it stops by itself when playback pauses. */
  let startClock = () => {};
  $: if (playing) startClock();
  let layoutIssue = "", mediaIssue = "";
  let previousAsset = "";
  // The workspace brand gives the logos, the social footer and the default badge.
  const workspaceBrand = useWorkspaceBrand();
  $: c = resolveMusicLyrics(config, $workspaceBrand);
  $: isVideo = asset?.type === 'video' || asset?.mimeType?.startsWith('video/');
  // Seconds are the video's own (lyric lines too); Potong video keeps [range.start, range.end) and playback loops there.
  $: sourceDuration = isVideo ? measuredDuration || Number(asset?.duration) || 180 : c.mediaDuration;
  $: range = isVideo ? reelKeptRange(c, sourceDuration) : { start: 0, end: sourceDuration, duration: sourceDuration, trimmed: false };
  $: duration = range.end;
  $: if (isVideo && video && !playing && !inKept(time, range)) seek(time);
  $: validationIssue = validateMusicLyrics(c, { duration: range.duration });
  // The static layer only changes with design/song fields, not with every lyric edit.
  $: html = validationIssue ? "" : renderMusicLyricsHtml({ ...c, lyrics: { status: "ready", lines: [] } }, brandRenderAssets($workspaceBrand), { hitTargets: true });
  // The frame keeps its document (liveDocument); the attribute only carries the first one.
  let srcdoc: string | undefined;
  $: if (srcdoc === undefined) srcdoc = html;
  $: issue = validationIssue || layoutIssue || mediaIssue || (!asset ? 'Pilih media utama sebelum render.' : '');
  $: dispatch('validation', issue);
  $: lines = effectiveLyricLines(c, duration);
  /**
   * The lyric block is rebuilt from markup, so it follows the clock in 1/10 s steps instead of
   * every frame: the karaoke fill still moves smoothly enough to judge timing, and the browser
   * (Firefox above all, with its background-clip text) is not re-laying out text 60 times a second.
   */
  $: lyricTime = Math.floor(time * 10) / 10;
  $: lyricsHtml = musicLyricsBlockHtml({ ...c, ...live }, lines, lyricTime);
  // The chosen lyric font is fetched only when this output uses it (after mount: browser only).
  let mounted = false;
  $: if (mounted) loadLyricsFonts(c.lyricsFontFamily, lines.flatMap(line => [line.text, line.romanized || "", line.translation || ""]));
  $: musicPlayhead.set(time);
  $: if ($musicSeek !== null) { seek($musicSeek); musicSeek.set(null); }
  $: if ((asset?.id || '') !== previousAsset) { previousAsset = asset?.id || ''; time = 0; playing = false; measuredDuration = 0; mediaIssue = ''; }
  // The timeline: every lyric line as a clip on one Lirik row (shown at line time + offset; edits write the lines).
  $: rawLines = (Array.isArray(config.lyrics?.lines) ? config.lyrics.lines : []) as Array<{ start: number; end: number; text: string }>;
  $: lyricClips = timedLineClips(rawLines, "lyric", sourceDuration, Number(c.lyricsOffsetSeconds) || 0);
  function onLyricTiming(change: { id: string; timing: ClipTiming }) {
    const index = timedLineIndex(change.id);
    if (index === null) return;
    dispatch('change', { ...config, lyrics: { ...(config.lyrics || { status: "ready" }), lines: applyTimedLineTiming(rawLines, index, change.timing, Number(c.lyricsOffsetSeconds) || 0), edited: true } });
  }
  function onLyricSelect(part: string) {
    const index = timedLineIndex(part);
    if (index === null) return;
    // The line's first second (the panel highlights the line at the playhead) and the Lirik task.
    seek(Math.max(0, (rawLines[index]?.start ?? 0) + (Number(c.lyricsOffsetSeconds) || 0)));
    requestPartTask(stage, part);
  }
  // Preview sound follows this device; the rendered file always keeps its audio.
  $: setPreviewSound(video, $previewMuted, $previewGain);

  // Dragging: live values while a pointer is down, committed to config on release.
  type DragKind = "card" | "logo" | "media" | "lyrics";
  let drag: Pressed<{ kind: DragKind; from: Record<string, number>; refuse?: string; noted?: boolean }> | null = null;
  let live: Record<string, number> = {};
  let cardBox: { left: number; top: number; width: number; height: number } | null = null;
  let logoBox: { left: number; top: number; width: number; height: number } | null = null;
  // The video box as ffmpeg draws it (fit or fill a canvas box times the scale, centred, offset; not
  // cropped to that box). Media width / height comes from the file once it loads.
  let mediaAspect = 0;
  $: aspect = mediaAspect || (asset?.width && asset?.height ? asset.width / asset.height : 1080 / 1920);
  $: mediaBox = cardReelsMediaBox({ ...c, ...live }, aspect);
  $: mediaStyle = `position:absolute;left:${mediaBox.left}px;top:${mediaBox.top}px;width:${mediaBox.width}px;height:${mediaBox.height}px;max-width:none;max-height:none;object-fit:${c.mediaFit === 'cover' ? 'cover' : 'contain'};`;
  /** Handle for the lyrics area: a band where the lyric block sits (dragged up or down unless centred). */
  $: lyricsBand = (() => {
    const margin = live.lyricsMarginV ?? c.lyricsMarginV;
    const size = live.lyricsFontSize ?? c.lyricsFontSize;
    // A lyric line is the ASS font size tall (libass), secondary lines that times their scale.
    const height = Math.round(size * (1 + (c.lyricsShowRomanized || c.lyricsShowTranslation ? c.lyricsSecondaryScale * 2 : 0)));
    return c.lyricsPosition === 'top' ? { top: margin, height } : c.lyricsPosition === 'middle' ? { top: Math.round(960 - height / 2), height } : { top: 1920 - margin - height, height };
  })();
  $: lyricsBox = { left: c.lyricsMarginH, top: lyricsBand.top, width: 1080 - c.lyricsMarginH * 2, height: lyricsBand.height };

  function box(el: HTMLElement | null | undefined) {
    if (!el || !el.children.length) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  function measure() {
    const doc = iframe?.contentDocument;
    cardBox = box(doc?.getElementById('music-card'));
    logoBox = box(doc?.getElementById('music-logo'));
  }
  async function loaded() {
    const doc = iframe.contentDocument;
    if (!doc) return;
    try {
      await doc.fonts.load('400 64px Inter');
      await doc.fonts.load('700 64px Inter');
      await doc.fonts.ready;
      await imagesReady(doc);
      if (doc !== iframe.contentDocument) return;
      layoutIssue = musicLyricsOverflow(doc) || '';
      measure();
    } catch { layoutIssue = 'Logo, footer, atau font gagal dimuat.'; }
  }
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
    } catch { mediaIssue = 'Video tidak dapat diputar. Periksa format media.'; }
  }

  const clamp = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)));

  const LYRICS_CENTRED = "Lirik di posisi Tengah tidak bisa digeser. Ganti Posisi ke Atas atau Bawah di panel Lirik.";
  function startDrag(event: PointerEvent, kind: DragKind) {
    if (event.button !== 0 || !stage) return;
    // A press on the video selects it; outside the drawn video (the backdrop) it clears the selection.
    // The panel follows on release (pressTask), so a click on the card's title opens Judul.
    if (kind === "media") select(inside(event, mediaVisible) ? "media" : null, false);
    else select(kind, false);
    if (kind === "media" && event.pointerType === "touch") { pressTask(event, kind, false); return; }
    // Centred lyrics have no margin to drag; the band only selects them, and says why when it is pulled.
    if (kind === "lyrics" && c.lyricsPosition === "middle") { drag = pressStart(event, stage, { kind, from: {}, refuse: LYRICS_CENTRED }); return; }
    const from: Record<string, number> = kind === "card" ? { cardX: c.cardX, cardBottom: c.cardBottom }
      : kind === "logo" ? { logoX: c.logoX, logoTop: c.logoTop }
      : kind === "lyrics" ? { lyricsMarginV: c.lyricsMarginV }
      : { mediaOffsetX: c.mediaOffsetX, mediaOffsetY: c.mediaOffsetY };
    drag = pressStart(event, stage, { kind, from });
  }
  function moveDrag(event: PointerEvent) {
    const travel = pressTravel(drag, event);
    if (!drag || !travel) return;
    const { dx, dy } = travel;
    drag = drag;
    if (drag.refuse) { sayOnce(stage, drag, refusalNote(drag.refuse, dx, dy)); return; }
    if (drag.kind === "lyrics") sayOnce(stage, drag, axisNote("Lirik", { y: true }, dx, dy));
    const doc = iframe?.contentDocument;
    if (drag.kind === "card" && cardBox) {
      const base = musicCardLeft({ ...c, cardX: 0 });
      let cardX = clamp(drag.from.cardX + dx, Math.max(-540, -base), Math.min(540, 1080 - c.cardWidth - base));
      if (Math.abs(base + cardX + c.cardWidth / 2 - 540) < SNAP) cardX = Math.round(540 - c.cardWidth / 2 - base);
      const cardBottom = clamp(drag.from.cardBottom - dy, 0, Math.min(1500, 1640 - cardBox.height));
      live = { cardX, cardBottom };
      const card = doc?.getElementById('music-card');
      if (card) { card.style.left = `${base + cardX}px`; card.style.bottom = `${cardBottom}px`; }
      cardBox = { ...cardBox, left: base + cardX, top: 1920 - cardBottom - cardBox.height };
    } else if (drag.kind === "logo" && logoBox) {
      const width = c.logoWidth * c.logoScale;
      const base = c.logoPosition === "left" ? 28 : c.logoPosition === "right" ? 1052 - width : (1080 - width) / 2;
      let logoX = clamp(drag.from.logoX + dx, Math.max(-500, -base), Math.min(500, 1080 - width - base));
      if (Math.abs(base + logoX + width / 2 - 540) < SNAP) logoX = Math.round(540 - width / 2 - base);
      const logoTop = clamp(drag.from.logoTop + dy, 0, Math.min(1700, 1920 - logoBox.height));
      live = { logoX, logoTop };
      const logo = doc?.getElementById('music-logo');
      if (logo) { logo.style.left = `${base + logoX}px`; logo.style.top = `${logoTop}px`; }
      logoBox = { ...logoBox, left: base + logoX, top: logoTop };
    } else if (drag.kind === "lyrics") {
      live = { lyricsMarginV: clamp(drag.from.lyricsMarginV + (c.lyricsPosition === 'top' ? dy : -dy), 0, 1700) };
    } else if (drag.kind === "media") {
      let mediaOffsetX = clamp(drag.from.mediaOffsetX + dx, -1080, 1080);
      let mediaOffsetY = clamp(drag.from.mediaOffsetY + dy, -1920, 1920);
      if (Math.abs(mediaOffsetX) < SNAP) mediaOffsetX = 0;
      if (Math.abs(mediaOffsetY) < SNAP) mediaOffsetY = 0;
      live = { mediaOffsetX, mediaOffsetY };
    }
  }
  function endDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const moved = drag.moved && Object.keys(live).length > 0;
    const pressed = drag;
    const next = live;
    drag = null;
    live = {};
    if (moved) dispatch('change', { ...config, ...next });
    if (event.type === "pointerup") pressTask(event, pressed.kind, pressed.moved);
  }
  /** Arrow keys nudge the focused layer: 10 px, or 1 px with Alt. */
  function nudge(event: KeyboardEvent, kind: DragKind) {
    const step = event.altKey ? 1 : 10;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!dir) return;
    event.preventDefault();
    const [dx, dy] = [dir[0] * step, dir[1] * step];
    if (kind === "card") {
      const base = musicCardLeft({ ...c, cardX: 0 });
      dispatch('change', { ...config,
        cardX: clamp(c.cardX + dx, Math.max(-540, -base), Math.min(540, 1080 - c.cardWidth - base)),
        cardBottom: clamp(c.cardBottom - dy, 0, Math.min(1500, 1640 - (cardBox?.height || 0))) });
    } else if (kind === "logo") {
      const width = c.logoWidth * c.logoScale;
      const base = c.logoPosition === "left" ? 28 : c.logoPosition === "right" ? 1052 - width : (1080 - width) / 2;
      dispatch('change', { ...config,
        logoX: clamp(c.logoX + dx, Math.max(-500, -base), Math.min(500, 1080 - width - base)),
        logoTop: clamp(c.logoTop + dy, 0, Math.min(1700, 1920 - (logoBox?.height || 0))) });
    } else if (kind === "lyrics" && dy && c.lyricsPosition !== "middle") {
      dispatch('change', { ...config, lyricsMarginV: clamp(c.lyricsMarginV + (c.lyricsPosition === 'top' ? dy : -dy), 0, 1700) });
    }
  }

  // Selection + resize: click an element (or focus its inspector field) to select it, then drag a
  // corner handle, use −/+ in the bar under the preview, or press + / − on the focused element.
  // Sizes are the config keys the inspector edits (card width, logo width, video scale, lyric size).
  $: selected = $musicSelection;
  $: logoAspect = logoBox && logoBox.width > 0 ? logoBox.height / logoBox.width : 0;
  $: specFor = (part: MusicPart): SizeSpec => cardReelsSizeSpec(MUSIC_SIZES, c, part, logoAspect);
  $: selSpec = selected ? specFor(selected) : null;
  $: selValue = selSpec ? Number(live[selSpec.key] ?? c[selSpec.key]) : 0;
  $: mediaVisible = asset ? onCanvas(mediaBox) : null;
  $: selBox = selected === "card" ? cardBox : selected === "logo" ? logoBox : selected === "media" ? mediaVisible : selected === "lyrics" && c.lyricsVisible ? lyricsBox : null;
  const select = (part: MusicPart | null, request = true) => { musicSelection.set(part); if (part && request) requestPartTask(stage, part); };
  /**
   * The panel for a press: a click opens what is drawn under the pointer (the card's title, artist,
   * credit…), a drag the dragged layer's task; the lyrics band (drawn here, not in the frame) Lirik.
   */
  const pressTask = (event: PointerEvent, kind: DragKind, moved: boolean) =>
    requestTaskAt(stage, moved || kind === "lyrics" ? [] : [iframe], event, kind !== "media" || $musicSelection === "media" ? kind : "");
  const inside = (event: PointerEvent, b: { left: number; top: number; width: number; height: number } | null) => {
    if (!b || !stage) return false;
    const rect = stage.getBoundingClientRect(), k = 1080 / rect.width;
    const x = (event.clientX - rect.left) * k, y = (event.clientY - rect.top) * k;
    return x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height;
  };

  /** Write a size straight into the overlay document so the preview follows the pointer, then re-measure. */
  function applyLiveSize(part: MusicPart, value: number) {
    const doc = iframe?.contentDocument;
    if (part === "card") {
      const el = doc?.getElementById('music-card');
      if (el) { el.style.width = `${value}px`; el.style.left = `${musicCardLeft({ ...c, cardWidth: value })}px`; }
    } else if (part === "logo") {
      const el = doc?.getElementById('music-logo');
      const width = value * c.logoScale;
      if (el) { el.style.width = `${width}px`; el.style.left = `${cardReelsLogoLeft(c, width)}px`; }
    }
    if (part === "card" || part === "logo") measure();
  }
  let resize: (CornerResize & { part: MusicPart; spec: SizeSpec }) | null = null;
  function startResize(event: PointerEvent) {
    if (event.button !== 0 || !stage || !selected || !selSpec || !selBox) return;
    resize = { ...cornerResizeStart(event, stage, selBox, Number(c[selSpec.key])), part: selected, spec: selSpec };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  }
  function moveResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    const next = cardReelsDragValue(resize.spec, cornerResizeValue(resize, event));
    live = { [resize.spec.key]: next };
    applyLiveSize(resize.part, next);
  }
  function endResize(event: PointerEvent) {
    if (!resize || event.pointerId !== resize.pointerId) return;
    const next = live;
    resize = null;
    live = {};
    if (Object.keys(next).length) dispatch("change", { ...config, ...next });
  }
  /** −/+ in the selection bar and the + / − keys on a focused element. */
  function stepSize(part: MusicPart, direction: 1 | -1) {
    const spec = specFor(part);
    const next = cardReelsStepValue(spec, Number(c[spec.key]), direction);
    if (next !== null) dispatch("change", { ...config, [spec.key]: next });
  }
  function keySize(event: KeyboardEvent, part: MusicPart) {
    const direction = sizeKeyDirection(event);
    if (!direction) return;
    event.preventDefault();
    select(part);
    stepSize(part, direction);
  }

  onMount(() => {
    mounted = true;
    // The server-rendered iframe can finish loading before hydration attaches on:load; measure now then.
    if (iframe?.contentDocument?.body?.childElementCount) loaded();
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
    return () => { cancelAnimationFrame(frame); video?.pause(); musicSelection.set(null); };
  });
</script>

<svelte:window on:keydown={e => { if (e.key === "Escape" && selected && !resize) select(null); }} />

  <ScaledPreview baseWidth={360} ratio="9 / 16" fitPanel={true} class="canva-preview-canvas preview-host preview-host--dark">
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div bind:this={stage} style="position:absolute;left:0;top:0;width:1080px;height:1920px;transform:scale(0.3333333333);transform-origin:top left"
      on:pointerdown={e => { if (!(e.target instanceof Element) || !e.target.closest('.drag-layer, .drag-media, .sel-handle')) select(null); }}>
    <div style="position:absolute;inset:0;background:{c.mediaBg};overflow:hidden">
      {#if asset}
        {#if c.mediaFit === 'blur-backdrop'}
          {#if isVideo}
            <VideoBackdrop {video} blur={c.blurIntensity} style="position:absolute;width:100%;height:100%;filter:blur({c.blurIntensity}px);transform:scale(1.06)" />
          {:else}<img src="/api/storage/{asset.storageKey}" alt="" style="position:absolute;width:100%;height:100%;object-fit:cover;filter:blur({c.blurIntensity}px);transform:scale(1.06)" />{/if}
        {/if}
        {#if isVideo}
          <!-- svelte-ignore a11y_media_has_caption -->
          <video bind:this={video} src={playableVideoSrc(asset)} playsinline loop style={mediaStyle}
            on:loadedmetadata={() => { measuredDuration = video.duration; mediaAspect = mediaAspectOf(video) || mediaAspect; seek(sourceClock(0, range)); }} on:timeupdate={() => time = video.currentTime} on:seeked={() => time = video.currentTime}
            on:play={() => playing = true} on:pause={() => playing = false} on:error={() => mediaIssue = 'Media gagal dimuat.'}></video>
        {:else}<img src="/api/storage/{asset.storageKey}" alt="Media musik" style={mediaStyle} on:load={e => mediaAspect = mediaAspectOf(e.currentTarget) || mediaAspect} on:error={() => mediaIssue = 'Media gagal dimuat.'} />{/if}
      {:else}<div style="position:absolute;inset:400px 50px auto;color:white;font:40px Inter;text-align:center">Pilih video musik untuk Reels</div>{/if}
    </div>
    <iframe bind:this={iframe} title="Preview Music" sandbox="allow-same-origin" {srcdoc} use:liveDocument={{ html, onupdate: loaded }} on:load={loaded} style="position:absolute;inset:0;width:1080px;height:1920px;border:0;pointer-events:none"></iframe>
    <!-- Lyrics overlay mirrors the ASS burn-in (position, outline, karaoke fill, romaji/terjemahan). -->
    <div class="music-lyrics-layer" aria-live="off">{@html lyricsHtml}</div>
    {#if asset}
      <!-- svelte-ignore a11y-no-static-element-interactions -->
      <div class="drag-media" class:is-dragging={drag?.kind === 'media'} title="Geser untuk memindahkan video"
        on:pointerdown={e => startDrag(e, 'media')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}></div>
    {/if}
    {#if c.lyricsVisible && !validationIssue}
      <button type="button" class="drag-layer drag-layer--band" class:drag-layer--fixed={c.lyricsPosition === 'middle'} class:is-dragging={drag?.kind === 'lyrics'} class:is-selected={selected === 'lyrics'}
        aria-label={c.lyricsPosition === 'middle' ? "Area lirik. + atau − untuk mengubah ukuran teks." : "Geser area lirik ke atas atau bawah. Panah untuk memindahkan, + atau − untuk mengubah ukuran teks."}
        style="left:{lyricsBox.left}px;top:{lyricsBox.top}px;width:{lyricsBox.width}px;height:{lyricsBox.height}px"
        on:pointerdown={e => startDrag(e, 'lyrics')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => { nudge(e, 'lyrics'); keySize(e, 'lyrics'); }} on:focus={() => select('lyrics')}>
        {#if c.lyricsPosition !== 'middle'}<span class="drag-grip" aria-hidden="true"><Icon name="move" size={34} />Geser lirik</span>{/if}
      </button>
    {/if}
    {#if logoBox && !validationIssue}
      <button type="button" class="drag-layer" class:is-dragging={drag?.kind === 'logo'} class:is-selected={selected === 'logo'} aria-label="Geser logo. Panah untuk memindahkan, + atau − untuk mengubah ukuran."
        style="left:{logoBox.left}px;top:{logoBox.top}px;width:{logoBox.width}px;height:{logoBox.height}px"
        on:pointerdown={e => startDrag(e, 'logo')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => { nudge(e, 'logo'); keySize(e, 'logo'); }} on:focus={() => select('logo')}></button>
    {/if}
    {#if cardBox && !validationIssue}
      <button type="button" class="drag-layer" class:is-dragging={drag?.kind === 'card'} class:is-selected={selected === 'card'} aria-label="Geser kartu lagu. Panah untuk memindahkan, + atau − untuk mengubah lebar."
        style="left:{cardBox.left}px;top:{cardBox.top}px;width:{cardBox.width}px;height:{cardBox.height}px;border-radius:{c.cardRadius}px"
        on:pointerdown={e => startDrag(e, 'card')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => { nudge(e, 'card'); keySize(e, 'card'); }} on:focus={() => select('card')}>
        <span class="drag-grip" aria-hidden="true"><Icon name="move" size={34} />Geser kartu</span>
      </button>
    {/if}
    {#if drag?.moved && onCentreLine(drag.kind === 'card' ? cardBox : drag.kind === 'logo' ? logoBox : null)}<CentreGuide />{/if}
    {#if selected && selBox && !validationIssue && !drag?.moved}
      <SelectionFrame box={selBox} label={selSpec?.label.toLowerCase() || ""} active={!!resize} halo
        onStart={startResize} onMove={moveResize} onEnd={endResize} onKey={e => selected && keySize(e, selected)} />
    {/if}
    {#if showSafeZone}<SafeZoneOverlay />{/if}
    </div>
  </ScaledPreview>
  <PlaybackBar {playing} time={reelClock(time, range)} duration={range.duration} disabled={!asset} sound={isVideo} onToggle={toggle} onSeek={(at) => seek(sourceClock(at, range))} />
  {#if isVideo && measuredDuration && !validationIssue}
    <VideoTimeline {asset} clips={lyricClips} cut={config} {sourceDuration} {range} {time} {playing} onseek={seek} ontrim={(cut) => dispatch('change', { ...config, ...cut })} ontiming={onLyricTiming} onselect={onLyricSelect} />
  {:else if asset && !isVideo && !validationIssue && rawLines.length}
    <ReelsTimeline clips={lyricClips} sourceDuration={duration} range={null} {time} selected={null} {playing} on:seek={e => seek(e.detail)} on:timing={e => onLyricTiming(e.detail)} on:select={e => onLyricSelect(e.detail)} />
  {/if}
  {#if selected && selSpec}
    <SelectionBar label={selSpec.label} value={displaySize(selSpec, selValue)} atMin={selValue <= selSpec.min} atMax={selValue >= selSpec.max}
      onStep={d => selected && stepSize(selected, d)} onDone={() => select(null)} />
  {/if}
  {#if issue}<p role="alert" class="text-destructive text-sm mb-0">{issue}</p>{/if}

<style>
  /* Coordinates are export pixels (1080 × 1920); the stage is scaled to fit. */
  .music-lyrics-layer { position: absolute; inset: 0; pointer-events: none; }
  .drag-media { position: absolute; inset: 0; cursor: grab; touch-action: auto; }
  .drag-media.is-dragging { cursor: grabbing; }
  .drag-layer {
    position: absolute; display: grid; place-items: center; padding: 0; border: 0; background: transparent;
    cursor: grab; touch-action: none; outline: 6px dashed transparent; outline-offset: 6px;
    transition: outline-color 120ms ease;
  }
  .drag-layer--band { cursor: ns-resize; }
  .drag-layer:hover, .drag-layer:focus-visible, .drag-layer.is-dragging { outline-color: #F1FF32; }
  .drag-layer.is-dragging { cursor: grabbing; }
  .drag-layer--fixed { cursor: pointer; }
  .drag-layer.is-selected { outline-color: transparent; }
  .drag-grip {
    display: inline-flex; align-items: center; gap: 12px; padding: 12px 22px; border-radius: 999px;
    background: rgba(0, 0, 0, .72); color: #fff; font: 700 28px Inter, sans-serif; opacity: 0; pointer-events: none;
    transition: opacity 120ms ease;
  }
  .drag-layer:hover .drag-grip, .drag-layer:focus-visible .drag-grip { opacity: 1; }
  .drag-layer.is-dragging .drag-grip { opacity: 0; }
  /* Touch: a small hint in the card's top-right corner, clear of the headline. */
  @media (hover: none) {
    .drag-layer { place-items: start end; }
    .drag-grip { margin: 14px; padding: 6px 14px; gap: 6px; font-size: 20px; opacity: .85; }
    .drag-grip :global(svg) { width: 22px; height: 22px; }
  }
</style>
