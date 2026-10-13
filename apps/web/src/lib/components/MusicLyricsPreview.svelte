<script lang="ts">
  import { onMount, createEventDispatcher } from "svelte";
  import { brandRenderAssets, renderMusicLyricsHtml, resolveMusicLyrics, musicLyricsOverflow, validateMusicLyrics, musicCardLeft, effectiveLyricLines, musicLyricsBlockHtml } from "@mokusocial/template-engine";
  import { previewMuted } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { musicPlayhead, musicSeek } from "$lib/music-playhead";
  import ScaledPreview from "./ScaledPreview.svelte";
  import Icon from "./Icon.svelte";
  export let config: Record<string, any>;
  export let asset: any = null;
  export let showSafeZone = false;
  const dispatch = createEventDispatcher();
  let iframe: HTMLIFrameElement;
  let video: HTMLVideoElement;
  let mirror: HTMLVideoElement;
  let stage: HTMLDivElement;
  let time = 0, playing = false, measuredDuration = 0;
  let layoutIssue = "", mediaIssue = "";
  let previousAsset = "";
  // The workspace brand gives the logos, the social footer and the default badge.
  const workspaceBrand = useWorkspaceBrand();
  $: c = resolveMusicLyrics(config, $workspaceBrand);
  $: isVideo = asset?.type === 'video' || asset?.mimeType?.startsWith('video/');
  $: duration = isVideo ? Math.min(measuredDuration || asset?.duration || 180, 180) : c.mediaDuration;
  $: validationIssue = validateMusicLyrics(c, { duration });
  // The static layer only changes with design/song fields, not with every lyric edit.
  $: html = validationIssue ? "" : renderMusicLyricsHtml({ ...c, lyrics: { status: "ready", lines: [] } }, brandRenderAssets($workspaceBrand));
  $: issue = validationIssue || layoutIssue || mediaIssue || (!asset ? 'Pilih media utama sebelum render.' : '');
  $: dispatch('validation', issue);
  $: lines = effectiveLyricLines(c, duration);
  $: lyricsHtml = musicLyricsBlockHtml({ ...c, lyricsMarginV: live.lyricsMarginV ?? c.lyricsMarginV }, lines, time);
  $: musicPlayhead.set(time);
  $: if ($musicSeek !== null) { seek($musicSeek); musicSeek.set(null); }
  $: if ((asset?.id || '') !== previousAsset) { previousAsset = asset?.id || ''; time = 0; playing = false; measuredDuration = 0; mediaIssue = ''; }
  // Preview sound follows this device; the rendered file always keeps its audio.
  $: if (video) video.muted = $previewMuted;

  // Dragging: live values while a pointer is down, committed to config on release.
  type DragKind = "card" | "logo" | "media" | "lyrics";
  let drag: { kind: DragKind; pointerId: number; x: number; y: number; scale: number; from: Record<string, number>; moved: boolean } | null = null;
  let live: Record<string, number> = {};
  let cardBox: { left: number; top: number; width: number; height: number } | null = null;
  let logoBox: { left: number; top: number; width: number; height: number } | null = null;
  $: mediaX = live.mediaOffsetX ?? c.mediaOffsetX;
  $: mediaY = live.mediaOffsetY ?? c.mediaOffsetY;
  $: mediaStyle = `position:absolute;inset:0;width:100%;height:100%;object-fit:${c.mediaFit === 'cover' ? 'cover' : 'contain'};transform:translate(${mediaX}px,${mediaY}px) scale(${c.mediaScale});`;
  /** Drag handle for the lyrics area: a band where the lyric block sits. */
  $: lyricsBand = c.lyricsPosition === 'middle' ? null : (() => {
    const margin = live.lyricsMarginV ?? c.lyricsMarginV;
    const height = Math.round(c.lyricsFontSize * 1.2 * (1 + (c.lyricsShowRomanized || c.lyricsShowTranslation ? c.lyricsSecondaryScale * 2 : 0)));
    return c.lyricsPosition === 'top' ? { top: margin, height } : { top: 1920 - margin - height, height };
  })();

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
      await Promise.all(Array.from(doc.images).map(img => img.decode()));
      if (doc !== iframe.contentDocument) return;
      layoutIssue = musicLyricsOverflow(doc) || '';
      measure();
    } catch { layoutIssue = 'Logo, footer, atau font gagal dimuat.'; }
  }
  function seek(next: number) {
    time = Math.max(0, Math.min(next, duration));
    if (video) video.currentTime = time;
    if (mirror) mirror.currentTime = time;
  }
  async function toggle() {
    if (!asset) return;
    try {
      if (isVideo && video) {
        if (playing) { video.pause(); mirror?.pause(); playing = false; }
        else { await video.play(); await mirror?.play(); playing = true; }
      } else playing = !playing;
    } catch { mediaIssue = 'Video tidak dapat diputar. Periksa format media.'; }
  }

  const clamp = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)));
  const SNAP = 14;

  function startDrag(event: PointerEvent, kind: DragKind) {
    if (event.button !== 0 || !stage) return;
    if (kind === "media" && event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    const from: Record<string, number> = kind === "card" ? { cardX: c.cardX, cardBottom: c.cardBottom }
      : kind === "logo" ? { logoX: c.logoX, logoTop: c.logoTop }
      : kind === "lyrics" ? { lyricsMarginV: c.lyricsMarginV }
      : { mediaOffsetX: c.mediaOffsetX, mediaOffsetY: c.mediaOffsetY };
    drag = { kind, pointerId: event.pointerId, x: event.clientX, y: event.clientY, scale: 1080 / rect.width, from, moved: false };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function moveDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = (event.clientX - drag.x) * drag.scale;
    const dy = (event.clientY - drag.y) * drag.scale;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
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
    const next = live;
    drag = null;
    live = {};
    if (moved) dispatch('change', { ...config, ...next });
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
    } else if (kind === "lyrics" && dy) {
      dispatch('change', { ...config, lyricsMarginV: clamp(c.lyricsMarginV + (c.lyricsPosition === 'top' ? dy : -dy), 0, 1700) });
    }
  }

  onMount(() => {
    // The server-rendered iframe can finish loading before hydration attaches on:load; measure now then.
    if (iframe?.contentDocument?.body?.childElementCount) loaded();
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      if (playing) {
        if (isVideo && video) {
          time = video.currentTime;
          if (time >= duration) seek(0);
          if (mirror && Math.abs(mirror.currentTime - time) > .1) mirror.currentTime = time;
        } else time = (time + (now - last) / 1000) % duration;
      }
      last = now; frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); video?.pause(); mirror?.pause(); };
  });
</script>

  <ScaledPreview baseWidth={360} ratio="9 / 16" fitPanel={true} class="canva-preview-canvas preview-host preview-host--dark">
    <div bind:this={stage} style="position:absolute;left:0;top:0;width:1080px;height:1920px;transform:scale(0.3333333333);transform-origin:top left">
    <div style="position:absolute;inset:0;background:{c.mediaBg};overflow:hidden">
      {#if asset}
        {#if c.mediaFit === 'blur-backdrop'}
          {#if isVideo}
            <video bind:this={mirror} src="/api/storage/{asset.storageKey}" muted playsinline loop aria-hidden="true" style="position:absolute;width:100%;height:100%;object-fit:cover;filter:blur({c.blurIntensity}px);transform:scale(1.06)"></video>
          {:else}<img src="/api/storage/{asset.storageKey}" alt="" style="position:absolute;width:100%;height:100%;object-fit:cover;filter:blur({c.blurIntensity}px);transform:scale(1.06)" />{/if}
        {/if}
        {#if isVideo}
          <!-- svelte-ignore a11y_media_has_caption -->
          <video bind:this={video} src="/api/storage/{asset.storageKey}" playsinline loop style={mediaStyle}
            on:loadedmetadata={() => { measuredDuration = video.duration; seek(0); }} on:timeupdate={() => time = video.currentTime} on:seeked={() => time = video.currentTime}
            on:play={() => playing = true} on:pause={() => playing = false} on:error={() => mediaIssue = 'Media gagal dimuat.'}></video>
        {:else}<img src="/api/storage/{asset.storageKey}" alt="Media musik" style={mediaStyle} on:error={() => mediaIssue = 'Media gagal dimuat.'} />{/if}
      {:else}<div style="position:absolute;inset:400px 50px auto;color:white;font:40px Inter;text-align:center">Pilih video musik untuk Reels</div>{/if}
    </div>
    <iframe bind:this={iframe} title="Preview Music" sandbox="allow-same-origin" srcdoc={html} on:load={loaded} style="position:absolute;inset:0;width:1080px;height:1920px;border:0;pointer-events:none"></iframe>
    <!-- Lyrics overlay mirrors the ASS burn-in (position, outline, karaoke fill, romaji/terjemahan). -->
    <div class="music-lyrics-layer" aria-live="off">{@html lyricsHtml}</div>
    {#if asset}
      <!-- svelte-ignore a11y-no-static-element-interactions -->
      <div class="drag-media" class:is-dragging={drag?.kind === 'media'} title="Geser untuk memindahkan video"
        on:pointerdown={e => startDrag(e, 'media')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}></div>
    {/if}
    {#if lyricsBand && c.lyricsVisible && !validationIssue}
      <button type="button" class="drag-layer drag-layer--band" class:is-dragging={drag?.kind === 'lyrics'} aria-label="Geser area lirik ke atas atau bawah. Gunakan tombol panah."
        style="left:{c.lyricsMarginH}px;top:{lyricsBand.top}px;width:{1080 - c.lyricsMarginH * 2}px;height:{lyricsBand.height}px"
        on:pointerdown={e => startDrag(e, 'lyrics')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => nudge(e, 'lyrics')}>
        <span class="drag-grip" aria-hidden="true"><Icon name="move" size={34} />Geser lirik</span>
      </button>
    {/if}
    {#if logoBox && !validationIssue}
      <button type="button" class="drag-layer" class:is-dragging={drag?.kind === 'logo'} aria-label="Geser logo. Gunakan tombol panah untuk memindahkan."
        style="left:{logoBox.left}px;top:{logoBox.top}px;width:{logoBox.width}px;height:{logoBox.height}px"
        on:pointerdown={e => startDrag(e, 'logo')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => nudge(e, 'logo')}></button>
    {/if}
    {#if cardBox && !validationIssue}
      <button type="button" class="drag-layer" class:is-dragging={drag?.kind === 'card'} aria-label="Geser kartu lagu. Gunakan tombol panah untuk memindahkan."
        style="left:{cardBox.left}px;top:{cardBox.top}px;width:{cardBox.width}px;height:{cardBox.height}px;border-radius:{c.cardRadius}px"
        on:pointerdown={e => startDrag(e, 'card')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => nudge(e, 'card')}>
        <span class="drag-grip" aria-hidden="true"><Icon name="move" size={34} />Geser kartu</span>
      </button>
    {/if}
    {#if drag?.moved && (drag.kind === 'card' || drag.kind === 'logo')}<div class="center-guide" aria-hidden="true"></div>{/if}
    {#if showSafeZone}<div aria-hidden="true" style="position:absolute;inset:100px 90px 240px 28px;border:3px dashed #F1FF32;pointer-events:none"></div>{/if}
    </div>
  </ScaledPreview>
  <div class="playback-bar">
    <button type="button" aria-label={playing ? "Pause" : "Putar Video"} title={playing ? "Pause" : "Putar video"} class="btn btn-sm btn-outline-secondary reels-play-toggle" on:click={toggle} disabled={!asset}>
      <Icon name={playing ? 'pause' : 'play'} size={14} />
    </button>
    {#if isVideo}
      <button type="button" class="btn btn-sm btn-outline-secondary" aria-label={$previewMuted ? "Nyalakan suara preview" : "Matikan suara preview"} aria-pressed={$previewMuted} title={$previewMuted ? "Suara mati · klik untuk menyalakan" : "Suara nyala · klik untuk mematikan"} on:click={() => previewMuted.update(m => !m)}>
        <Icon name={$previewMuted ? 'volume-off' : 'volume'} size={14} />
      </button>
    {/if}
    <label class="playback-bar__range"><span class="visually-hidden">Posisi playback</span><input aria-label="Posisi playback" type="range" min="0" max={duration} step={1 / 30} value={time} on:input={e => seek(e.currentTarget.valueAsNumber)} /></label>
    <output class="playback-bar__time">{time.toFixed(1)} / {Number(duration).toFixed(1)} dtk</output>
  </div>
  {#if issue}<p role="alert" class="text-danger small mb-0">{issue}</p>{/if}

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
  .drag-grip {
    display: inline-flex; align-items: center; gap: 12px; padding: 12px 22px; border-radius: 999px;
    background: rgba(0, 0, 0, .72); color: #fff; font: 700 28px Inter, sans-serif; opacity: 0; pointer-events: none;
    transition: opacity 120ms ease;
  }
  .drag-layer:hover .drag-grip, .drag-layer:focus-visible .drag-grip { opacity: 1; }
  .drag-layer.is-dragging .drag-grip { opacity: 0; }
  .center-guide { position: absolute; top: 0; bottom: 0; left: 539px; width: 2px; background: #F1FF32; opacity: .7; pointer-events: none; }
  @media (hover: none) { .drag-grip { opacity: .85; } }
</style>
