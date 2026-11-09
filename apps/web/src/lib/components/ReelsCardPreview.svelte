<script lang="ts">
  import { requestPartTask } from "$lib/editor-tasks";
  import { requestTaskAt } from "$lib/preview-tasks";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { playableVideoSrc } from "$lib/playable-video";
  import { onMount, createEventDispatcher } from "svelte";
  import { brandRenderAssets, renderReelsCardHtml, resolveReelsCard, reelsCardRange, reelsCardShown, reelsCardOverflow, reelsInserts, reelsInsertShown, reelsLogoShown, validateReelsCard, cardLeft, REELS_INSERT_FADE, REELS_INSERT_SLIDE, type ReelsInsert } from "@mokusocial/template-engine";
  import { previewMuted } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { imagesReady, liveDocument } from "$lib/live-document";
  import { cornerResizeStart, cornerResizeValue, displaySize, sizeKeyDirection, type CornerResize, type SizeSpec } from "$lib/element-edit";
  import { REELS_CARD_SIZES, cardReelsDragValue, cardReelsLogoLeft, cardReelsMediaBox, cardReelsSizeSpec, cardReelsStepValue, insertIdOf, insertPartId, insertSizeSpec, mediaAspectOf, onCanvas, reelsCardSelection, reelsPreviewSeek, reelsPreviewTime, type ReelsCardPart } from "$lib/card-reels-edit";
  import ScaledPreview from "./ScaledPreview.svelte";
  import SafeZoneOverlay from "./editor/SafeZoneOverlay.svelte";
  import SelectionFrame from "./SelectionFrame.svelte";
  import SelectionBar from "./SelectionBar.svelte";
  import ReelsTimeline from "./ReelsTimeline.svelte";
  import { applyClipTiming, applyTimedLineTiming, reelsTimelineClips, timedLineClips, timedLineIndex, type ClipTiming } from "$lib/reels-timeline";
  import type { TimedLine } from "@mokusocial/shared";
  import type { SubtitleBlock } from "$lib/subtitles";
  import Icon from "./Icon.svelte";
  import VideoBackdrop from "./VideoBackdrop.svelte";
  export let config: Record<string, any>;
  export let asset: any = null;
  /** The content's media: the inserts' images are looked up here. */
  export let assets: any[] = [];
  /** The content (for the video's audio wave). */
  export let contentId = "";
  /** Auto subtitles: the resolved lines (edited copy or transcript) and the output's block; a Subtitle row on the timeline. */
  export let subtitles: TimedLine[] = [];
  export let subtitleBlock: SubtitleBlock | null = null;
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
  // The workspace brand gives the logos, the social footer and the default category.
  const workspaceBrand = useWorkspaceBrand();
  $: c = resolveReelsCard(config, $workspaceBrand);
  $: isVideo = asset?.type === 'video' || asset?.mimeType?.startsWith('video/');
  // Times are the video's own seconds. Potong video keeps [range.start, range.end): playback loops
  // inside it and the card and inserts end with it; `duration` is that end (what "sampai akhir" means).
  $: sourceDuration = isVideo ? Math.min(measuredDuration || asset?.duration || 180, 180) : c.mediaDuration;
  $: range = isVideo ? reelsCardRange(c, sourceDuration) : { start: 0, end: sourceDuration, duration: sourceDuration };
  $: duration = range.end;
  $: validationIssue = validateReelsCard(c, sourceDuration);
  $: if (isVideo && time < range.start - 0.05 && !playing) seek(range.start);
  // Sisipan gambar: the content's images by asset id, drawn by the same HTML the render captures.
  $: inserts = reelsInserts(c) as ReelsInsert[];
  $: insertImages = Object.fromEntries((assets || []).filter((item) => item?.type === "image" && item.storageKey).map((item) => [item.id, `/api/storage/${item.storageKey}`]));
  $: html = validationIssue ? "" : renderReelsCardHtml(c, "all", { ...brandRenderAssets($workspaceBrand), insertImages }, { hitTargets: true });
  // The frame keeps its document (liveDocument); the attribute only carries the first one.
  let srcdoc: string | undefined;
  $: if (srcdoc === undefined) srcdoc = html;
  $: issue = validationIssue || layoutIssue || mediaIssue || (!asset ? 'Pilih media utama sebelum render.' : '');
  $: dispatch('validation', issue);
  $: visible = reelsCardShown(c, time, duration);
  $: if (iframe && visible !== undefined) setCardVisibility(visible);
  // Waktu logo: the logo row shows in its window (fading when asked, as the render does).
  $: logoVisible = reelsLogoShown(c, time, duration);
  $: if (iframe && logoVisible !== undefined) setLogoVisibility(logoVisible);
  $: insertShown = Object.fromEntries(inserts.map((insert) => [insert.id, reelsInsertShown(insert, time, duration)]));
  $: if (iframe && insertShown) setInsertVisibility();
  $: if ((asset?.id || '') !== previousAsset) { previousAsset = asset?.id || ''; time = 0; playing = false; measuredDuration = 0; mediaIssue = ''; }
  // Preview sound follows this device; the rendered file always keeps its audio.
  $: if (video) video.muted = $previewMuted;
  // The Sisipan gambar panel: "Lihat" shows an insert's first second; a new insert starts at the playhead.
  $: if ($reelsPreviewSeek !== null) { seek($reelsPreviewSeek); reelsPreviewSeek.set(null); }
  $: reelsPreviewTime.set(time);

  // The timeline's clips: the card, the logo, the inserts, and the subtitle lines when subtitles are on.
  $: subtitleOffset = subtitleBlock?.offsetSeconds ?? 0;
  $: timelineClips = [
    ...reelsTimelineClips(config, duration, assets),
    ...(subtitleBlock?.enabled && subtitles.length ? timedLineClips(subtitles, "subtitle", duration, subtitleOffset) : []),
  ];
  function onTiming(event: CustomEvent<{ id: string; timing: ClipTiming }>) {
    const { id, timing } = event.detail;
    const line = timedLineIndex(id);
    if (line !== null && subtitleBlock) {
      // A dragged subtitle line: the edited copy of the lines (the transcript stays as it is).
      dispatch("subtitles", { ...subtitleBlock, lines: applyTimedLineTiming(subtitles, line, timing, subtitleOffset) });
      return;
    }
    dispatch("change", applyClipTiming(config, id, timing));
  }
  function onTimelineSelect(event: CustomEvent<string>) {
    const part = event.detail;
    const line = timedLineIndex(part.replace(/^subtitle:/, "sub:"));
    if (part.startsWith("subtitle:") && line !== null) {
      // A subtitle line: pinned in the preview (while paused) and its task opened.
      dispatch("subtitlefocus", subtitles[line] ?? null);
      seek(Math.max(range.start, (subtitles[line]?.start ?? 0) + subtitleOffset));
      requestPartTask(stage, part);
      return;
    }
    select(part as ReelsCardPart);
  }
  // The video's audio wave for the Video row, fetched once per video and kept while the asset stays.
  let peaks: number[] | null = null, peaksStep = 0.05, peaksFor = "";
  $: if (isVideo && asset?.id && contentId && peaksFor !== asset.id) loadPeaks(asset.id);
  $: if (!isVideo) { peaks = null; peaksFor = ""; }
  async function loadPeaks(assetId: string) {
    peaksFor = assetId;
    peaks = null;
    try {
      const res = await fetch(`/api/content/${encodeURIComponent(contentId)}/assets/${encodeURIComponent(assetId)}/waveform`);
      if (!res.ok) return;
      const body = await res.json();
      if (peaksFor !== assetId) return;
      peaks = Array.isArray(body?.peaks) ? body.peaks : null;
      peaksStep = Number(body?.step) > 0 ? Number(body.step) : 0.05;
    } catch { /* no wave: the row is drawn plain */ }
  }

  // Dragging: live values while a pointer is down, committed to config on release.
  type DragKind = "card" | "logo" | "media" | "insert";
  let drag: { kind: DragKind; id?: string; pointerId: number; x: number; y: number; scale: number; from: Record<string, number>; moved: boolean } | null = null;
  let live: Record<string, number> = {};
  type Box = { left: number; top: number; width: number; height: number };
  let cardBox: Box | null = null;
  let logoBox: Box | null = null;
  let insertBoxes: Record<string, Box> = {};
  // The video box as ffmpeg draws it (fit or fill a canvas box times the scale, centred, offset; not
  // cropped to that box). Media width / height comes from the file once it loads.
  let mediaAspect = 0;
  $: aspect = mediaAspect || (asset?.width && asset?.height ? asset.width / asset.height : 1080 / 1920);
  $: mediaBox = cardReelsMediaBox({ ...c, ...live }, aspect);
  $: mediaStyle = `position:absolute;left:${mediaBox.left}px;top:${mediaBox.top}px;width:${mediaBox.width}px;height:${mediaBox.height}px;max-width:none;max-height:none;object-fit:${c.mediaFit === 'cover' ? 'cover' : 'contain'};`;

  function setCardVisibility(show: boolean) {
    const card = iframe?.contentDocument?.getElementById('reels-card');
    if (card) card.style.visibility = show ? 'visible' : 'hidden';
  }
  function setLogoVisibility(show: boolean) {
    const logo = iframe?.contentDocument?.getElementById('reels-logo');
    if (!logo) return;
    if (c.logoFade) {
      logo.style.transition = playing ? `opacity ${REELS_INSERT_FADE}s linear` : "none";
      logo.style.visibility = "visible";
      logo.style.opacity = show ? "1" : "0";
    } else {
      logo.style.transition = "none";
      logo.style.opacity = "1";
      logo.style.visibility = show ? "visible" : "hidden";
    }
  }
  /** Each insert at this second: fading ones change opacity (as the render does), the others switch. */
  function setInsertVisibility() {
    const doc = iframe?.contentDocument;
    if (!doc) return;
    for (const insert of inserts) {
      const el = doc.getElementById(`reels-insert-${insert.id}`);
      if (!el) continue;
      const shown = insertShown[insert.id];
      // Masuk dari bawah: the box rides up as it appears (the render moves the whole frame the same way).
      el.style.transform = insert.slide && !shown ? `translateY(${REELS_INSERT_SLIDE}px)` : "";
      if (insert.fade || insert.slide) {
        el.style.transition = playing ? `opacity ${REELS_INSERT_FADE}s linear, transform ${REELS_INSERT_FADE}s ease-out` : "none";
        el.style.visibility = "visible";
        el.style.opacity = shown ? "1" : insert.fade ? "0" : "0";
      } else {
        el.style.transition = "none";
        el.style.opacity = "1";
        el.style.visibility = shown ? "visible" : "hidden";
      }
    }
  }
  function box(el: Element | null | undefined, requireChildren = true) {
    if (!el || (requireChildren && !el.children.length)) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  function measure() {
    const doc = iframe?.contentDocument;
    cardBox = box(doc?.getElementById('reels-card'));
    logoBox = box(doc?.getElementById('reels-logo'));
    const boxes: Record<string, Box> = {};
    for (const insert of inserts) {
      const b = box(doc?.getElementById(`reels-insert-${insert.id}`), false);
      if (b) boxes[insert.id] = b;
    }
    insertBoxes = boxes;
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
      layoutIssue = reelsCardOverflow(doc) || '';
      setCardVisibility(reelsCardShown(c, time, duration));
      setLogoVisibility(reelsLogoShown(c, time, duration));
      setInsertVisibility();
      measure();
    } catch { layoutIssue = 'Logo, footer, atau font gagal dimuat. Periksa gambar branding.'; }
  }
  function seek(next: number) {
    time = Math.max(range.start, Math.min(next, duration));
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
  /** Snap to the canvas centre line when within a few export pixels. */
  const SNAP = 14;
  const insertOf = (id: string | undefined) => inserts.find((insert) => insert.id === id);
  /** Writes one insert's fields into the config (the inserts list stays in order). */
  function commitInsert(id: string, patch: Partial<ReelsInsert>) {
    dispatch('change', { ...config, inserts: inserts.map((insert) => (insert.id === id ? { ...insert, ...patch } : insert)) });
  }
  /** An insert stays at least 80 px on the canvas (validateReelsInsert). */
  const insertRange = (insert: ReelsInsert) => ({ minX: 80 - insert.width, maxX: 1000, minY: 80 - (insert.height ?? insertBoxes[insert.id]?.height ?? 80), maxY: 1840 });

  function startDrag(event: PointerEvent, kind: DragKind, id?: string) {
    if (event.button !== 0 || !stage) return;
    // A press on the video selects it; outside the drawn video (the backdrop) it clears the selection.
    // The panel follows on release (pressTask), so a click on the card's title opens Judul.
    if (kind === "media") select(inside(event, mediaVisible) ? "media" : null, false);
    else if (kind === "insert" && id) select(insertPartId(id), false);
    else select(kind as ReelsCardPart, false);
    // Touch on the video area scrolls the page; only the card, logo and inserts grab touch.
    if (kind === "media" && event.pointerType === "touch") { pressTask(event, kind, false); return; }
    const rect = stage.getBoundingClientRect();
    const insert = kind === "insert" ? insertOf(id) : undefined;
    const from: Record<string, number> = kind === "card" ? { cardX: c.cardX, cardBottom: c.cardBottom }
      : kind === "logo" ? { logoX: c.logoX, logoTop: c.logoTop }
      : kind === "insert" ? { x: insert?.x ?? 0, y: insert?.y ?? 0 }
      : { mediaOffsetX: c.mediaOffsetX, mediaOffsetY: c.mediaOffsetY };
    drag = { kind, id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, scale: 1080 / rect.width, from, moved: false };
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
      const base = cardLeft({ ...c, cardX: 0 });
      let cardX = clamp(drag.from.cardX + dx, Math.max(-540, -base), Math.min(540, 1080 - c.cardWidth - base));
      if (Math.abs(base + cardX + c.cardWidth / 2 - 540) < SNAP) cardX = Math.round(540 - c.cardWidth / 2 - base);
      // Keep the card's top below the logo zone the overflow check enforces.
      const cardBottom = clamp(drag.from.cardBottom - dy, 0, Math.min(1500, 1640 - cardBox.height));
      live = { cardX, cardBottom };
      const card = doc?.getElementById('reels-card');
      if (card) { card.style.left = `${base + cardX}px`; card.style.bottom = `${cardBottom}px`; }
      cardBox = { ...cardBox, left: base + cardX, top: 1920 - cardBottom - cardBox.height };
    } else if (drag.kind === "logo" && logoBox) {
      const width = c.logoWidth * c.logoScale;
      const base = c.logoPosition === "left" ? 28 : c.logoPosition === "right" ? 1052 - width : (1080 - width) / 2;
      let logoX = clamp(drag.from.logoX + dx, Math.max(-500, -base), Math.min(500, 1080 - width - base));
      if (Math.abs(base + logoX + width / 2 - 540) < SNAP) logoX = Math.round(540 - width / 2 - base);
      const logoTop = clamp(drag.from.logoTop + dy, 0, Math.min(1700, 1920 - logoBox.height));
      live = { logoX, logoTop };
      const logo = doc?.getElementById('reels-logo');
      if (logo) { logo.style.left = `${base + logoX}px`; logo.style.top = `${logoTop}px`; }
      logoBox = { ...logoBox, left: base + logoX, top: logoTop };
    } else if (drag.kind === "insert" && drag.id) {
      const insert = insertOf(drag.id);
      const b = insertBoxes[drag.id];
      if (!insert || !b) return;
      const range = insertRange(insert);
      let x = clamp(drag.from.x + dx, range.minX, range.maxX);
      let y = clamp(drag.from.y + dy, range.minY, range.maxY);
      if (Math.abs(x + insert.width / 2 - 540) < SNAP) x = Math.round(540 - insert.width / 2);
      live = { x, y };
      const el = doc?.getElementById(`reels-insert-${drag.id}`);
      if (el) { el.style.left = `${x}px`; el.style.top = `${y}px`; }
      insertBoxes = { ...insertBoxes, [drag.id]: { ...b, left: x, top: y } };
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
    if (moved) {
      if (pressed.kind === "insert" && pressed.id) commitInsert(pressed.id, { x: next.x, y: next.y });
      else dispatch('change', { ...config, ...next });
    }
    if (event.type === "pointerup") pressTask(event, pressed.kind, pressed.moved);
  }
  /** Arrow keys nudge the focused layer: 10 px, or 1 px with Alt. */
  function nudge(event: KeyboardEvent, kind: DragKind, id?: string) {
    const step = event.altKey ? 1 : 10;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!dir) return;
    event.preventDefault();
    const [dx, dy] = [dir[0] * step, dir[1] * step];
    if (kind === "card") {
      const base = cardLeft({ ...c, cardX: 0 });
      dispatch('change', { ...config,
        cardX: clamp(c.cardX + dx, Math.max(-540, -base), Math.min(540, 1080 - c.cardWidth - base)),
        cardBottom: clamp(c.cardBottom - dy, 0, Math.min(1500, 1640 - (cardBox?.height || 0))) });
    } else if (kind === "logo") {
      const width = c.logoWidth * c.logoScale;
      const base = c.logoPosition === "left" ? 28 : c.logoPosition === "right" ? 1052 - width : (1080 - width) / 2;
      dispatch('change', { ...config,
        logoX: clamp(c.logoX + dx, Math.max(-500, -base), Math.min(500, 1080 - width - base)),
        logoTop: clamp(c.logoTop + dy, 0, Math.min(1700, 1920 - (logoBox?.height || 0))) });
    } else if (kind === "insert" && id) {
      const insert = insertOf(id);
      if (!insert) return;
      const range = insertRange(insert);
      commitInsert(id, { x: clamp(insert.x + dx, range.minX, range.maxX), y: clamp(insert.y + dy, range.minY, range.maxY) });
    }
  }

  // Selection + resize: click an element (or focus its inspector field) to select it, then drag a
  // corner handle, use −/+ in the bar under the preview, or press + / − on the focused element.
  // Sizes are the config keys the inspector edits (card width, logo width, video scale, an insert's width).
  $: selected = $reelsCardSelection;
  $: selectedInsert = insertOf(insertIdOf(selected) ?? undefined);
  $: logoAspect = logoBox && logoBox.width > 0 ? logoBox.height / logoBox.width : 0;
  $: specFor = (part: ReelsCardPart): SizeSpec => {
    const insert = insertOf(insertIdOf(part) ?? undefined);
    return insert ? insertSizeSpec(insert) : cardReelsSizeSpec(REELS_CARD_SIZES, c, part as "card" | "logo" | "media", logoAspect);
  };
  /** The current size of a part: the insert's width, else the config key. */
  const sizeOf = (part: ReelsCardPart, spec: SizeSpec) => { const insert = insertOf(insertIdOf(part) ?? undefined); return insert ? insert.width : Number(c[spec.key]); };
  $: selSpec = selected ? specFor(selected) : null;
  $: selValue = selSpec && selected ? Number(live[selSpec.key] ?? sizeOf(selected, selSpec)) : 0;
  $: mediaVisible = asset ? onCanvas(mediaBox) : null;
  $: selBox = selected === "card" ? (visible ? cardBox : null) : selected === "logo" ? (logoVisible ? logoBox : null) : selected === "media" ? mediaVisible
    : selectedInsert ? (insertShown[selectedInsert.id] ? insertBoxes[selectedInsert.id] ?? null : null) : null;
  const select = (part: ReelsCardPart | null, request = true) => { reelsCardSelection.set(part); if (part && request) requestPartTask(stage, part); };
  /**
   * The panel for a press: a click opens what is drawn under the pointer (the card's title, badge,
   * credit…), a drag the dragged layer's task; the backdrop outside the video opens nothing.
   */
  const pressTask = (event: PointerEvent, kind: DragKind, moved: boolean) =>
    requestTaskAt(stage, moved ? [] : [iframe], event, kind === "insert" ? "insert" : kind !== "media" || $reelsCardSelection === "media" ? kind : "");
  const inside = (event: PointerEvent, b: Box | null) => {
    if (!b || !stage) return false;
    const rect = stage.getBoundingClientRect(), k = 1080 / rect.width;
    const x = (event.clientX - rect.left) * k, y = (event.clientY - rect.top) * k;
    return x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height;
  };

  /** Write a size straight into the overlay document so the preview follows the pointer, then re-measure. */
  function applyLiveSize(part: ReelsCardPart, value: number) {
    const doc = iframe?.contentDocument;
    const insertId = insertIdOf(part);
    if (insertId) {
      const el = doc?.getElementById(`reels-insert-${insertId}`);
      if (el) el.style.width = `${value}px`;
    } else if (part === "card") {
      const el = doc?.getElementById('reels-card');
      if (el) { el.style.width = `${value}px`; el.style.left = `${cardLeft({ ...c, cardWidth: value })}px`; }
    } else if (part === "logo") {
      const el = doc?.getElementById('reels-logo');
      const width = value * c.logoScale;
      if (el) { el.style.width = `${width}px`; el.style.left = `${cardReelsLogoLeft(c, width)}px`; }
    }
    if (part !== "media") measure();
  }
  let resize: (CornerResize & { part: ReelsCardPart; spec: SizeSpec }) | null = null;
  function startResize(event: PointerEvent) {
    if (event.button !== 0 || !stage || !selected || !selSpec || !selBox) return;
    resize = { ...cornerResizeStart(event, stage, selBox, sizeOf(selected, selSpec)), part: selected, spec: selSpec };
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
    const part = resize.part;
    resize = null;
    live = {};
    if (!Object.keys(next).length) return;
    const insertId = insertIdOf(part);
    if (insertId) commitInsert(insertId, { width: next.width });
    else dispatch("change", { ...config, ...next });
  }
  /** −/+ in the selection bar and the + / − keys on a focused element. */
  function stepSize(part: ReelsCardPart, direction: 1 | -1) {
    const spec = specFor(part);
    const next = cardReelsStepValue(spec, sizeOf(part, spec), direction);
    if (next === null) return;
    const insertId = insertIdOf(part);
    if (insertId) commitInsert(insertId, { width: next });
    else dispatch("change", { ...config, [spec.key]: next });
  }
  function keySize(event: KeyboardEvent, part: ReelsCardPart) {
    const direction = sizeKeyDirection(event);
    if (!direction) return;
    event.preventDefault();
    select(part);
    stepSize(part, direction);
  }

  onMount(() => {
    // The server-rendered iframe can finish loading before hydration attaches on:load; measure now then.
    if (iframe?.contentDocument?.body?.childElementCount) loaded();
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      frame = 0;
      if (playing) {
        if (isVideo && video) {
          time = video.currentTime;
          if (time >= duration) seek(range.start);
        } else time = (time + (now - last) / 1000) % duration;
      }
      last = now;
      // The clock only runs while playing: a paused preview does no work per frame.
      if (playing) frame = requestAnimationFrame(tick);
    };
    startClock = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    startClock();
    return () => { cancelAnimationFrame(frame); video?.pause(); reelsCardSelection.set(null); };
  });
</script>

<svelte:window on:keydown={e => { if (e.key === "Escape" && selected && !resize) select(null); }} />

  <ScaledPreview baseWidth={360} ratio="9 / 16" fitPanel={true} class="canva-preview-canvas preview-host preview-host--dark">
    <!-- Keep export coordinates intact inside Classic White's 360px preview shell. -->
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
            on:loadedmetadata={() => { measuredDuration = video.duration; mediaAspect = mediaAspectOf(video) || mediaAspect; seek(range.start); }} on:timeupdate={() => time = video.currentTime} on:seeked={() => time = video.currentTime}
            on:play={() => playing = true} on:pause={() => playing = false} on:error={() => mediaIssue = 'Media gagal dimuat.'}></video>
        {:else}<img src="/api/storage/{asset.storageKey}" alt="Media Reels" style={mediaStyle} on:load={e => mediaAspect = mediaAspectOf(e.currentTarget) || mediaAspect} on:error={() => mediaIssue = 'Media gagal dimuat.'} />{/if}
      {:else}<div style="position:absolute;inset:400px 50px auto;color:white;font:40px Inter;text-align:center">Pilih video atau foto untuk Reels</div>{/if}
    </div>
    <iframe bind:this={iframe} title="Preview Reels Card" sandbox="allow-same-origin" {srcdoc} use:liveDocument={{ html, onupdate: () => { setCardVisibility(visible); setLogoVisibility(logoVisible); setInsertVisibility(); loaded(); } }} on:load={loaded} style="position:absolute;inset:0;width:1080px;height:1920px;border:0;pointer-events:none"></iframe>
    {#if asset}
      <!-- svelte-ignore a11y-no-static-element-interactions -->
      <div class="drag-media" class:is-dragging={drag?.kind === 'media'} title="Geser untuk memindahkan video"
        on:pointerdown={e => startDrag(e, 'media')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag}></div>
    {/if}
    {#if logoBox && logoVisible && !validationIssue}
      <button type="button" class="drag-layer" class:is-dragging={drag?.kind === 'logo'} class:is-selected={selected === 'logo'} aria-label="Geser logo. Panah untuk memindahkan, + atau − untuk mengubah ukuran."
        style="left:{logoBox.left}px;top:{logoBox.top}px;width:{logoBox.width}px;height:{logoBox.height}px"
        on:pointerdown={e => startDrag(e, 'logo')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => { nudge(e, 'logo'); keySize(e, 'logo'); }} on:focus={() => select('logo')}></button>
    {/if}
    {#each inserts as insert (insert.id)}
      {#if insertBoxes[insert.id] && insertShown[insert.id] && !validationIssue}
        <button type="button" class="drag-layer drag-layer--insert" data-testid="insert-layer" class:is-dragging={drag?.kind === 'insert' && drag?.id === insert.id} class:is-selected={selected === insertPartId(insert.id)} aria-label="Geser sisipan gambar. Panah untuk memindahkan, + atau − untuk mengubah lebar."
          style="left:{insertBoxes[insert.id].left}px;top:{insertBoxes[insert.id].top}px;width:{insertBoxes[insert.id].width}px;height:{insertBoxes[insert.id].height}px;border-radius:{insert.radius}px"
          on:pointerdown={e => startDrag(e, 'insert', insert.id)} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => { nudge(e, 'insert', insert.id); keySize(e, insertPartId(insert.id)); }} on:focus={() => select(insertPartId(insert.id))}>
          <span class="drag-grip" aria-hidden="true"><Icon name="move" size={34} />Geser gambar</span>
        </button>
      {/if}
    {/each}
    {#if cardBox && visible && !validationIssue}
      <button type="button" class="drag-layer" class:is-dragging={drag?.kind === 'card'} class:is-selected={selected === 'card'} aria-label="Geser kartu. Panah untuk memindahkan, + atau − untuk mengubah lebar."
        style="left:{cardBox.left}px;top:{cardBox.top}px;width:{cardBox.width}px;height:{cardBox.height}px;border-radius:{c.cardRadius}px"
        on:pointerdown={e => startDrag(e, 'card')} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:keydown={e => { nudge(e, 'card'); keySize(e, 'card'); }} on:focus={() => select('card')}>
        <span class="drag-grip" aria-hidden="true"><Icon name="move" size={34} />Geser kartu</span>
      </button>
    {/if}
    {#if drag?.moved && (drag.kind === 'card' || drag.kind === 'logo' || drag.kind === 'insert')}<div class="center-guide" aria-hidden="true"></div>{/if}
    {#if selected && selBox && !validationIssue && !drag?.moved}
      <SelectionFrame box={selBox} label={selSpec?.label.toLowerCase() || ""} active={!!resize} halo
        onStart={startResize} onMove={moveResize} onEnd={endResize} onKey={e => selected && keySize(e, selected)} />
    {/if}
    {#if showSafeZone}<SafeZoneOverlay />{/if}
    </div>
  </ScaledPreview>
  <div class="playback-bar">
    <button type="button" aria-label={playing ? "Pause" : "Putar Video"} title={playing ? "Pause" : "Putar video"} class={buttonVariants({ variant: "outline", size: "sm", class: "reels-play-toggle" })} on:click={toggle} disabled={!asset}>
      <Icon name={playing ? 'pause' : 'play'} size={14} />
    </button>
    {#if isVideo}
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" aria-label={$previewMuted ? "Nyalakan suara preview" : "Matikan suara preview"} aria-pressed={$previewMuted} title={$previewMuted ? "Suara mati · klik untuk menyalakan" : "Suara nyala · klik untuk mematikan"} on:click={() => previewMuted.update(m => !m)}>
        <Icon name={$previewMuted ? 'volume-off' : 'volume'} size={14} />
      </button>
    {/if}
    <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => seek(c.cardStartSeconds)} disabled={!c.cardVisible || !!validationIssue}>Lihat kartu</button>
    <label class="playback-bar__range"><span class="sr-only">Posisi playback</span><input aria-label="Posisi playback" type="range" min={range.start} max={duration} step={1 / 30} value={time} on:input={e => seek(e.currentTarget.valueAsNumber)} /></label>
    <output class="playback-bar__time" title={visible ? 'Kartu terlihat' : 'Kartu tersembunyi'}>{time.toFixed(1)} / {Number(duration).toFixed(1)} dtk{#if isVideo && range.duration < sourceDuration - 0.05}{" · hasil "}{range.duration.toFixed(1)}{/if}<span class="sr-only"> · {visible ? 'Kartu terlihat' : 'Kartu tersembunyi'}</span></output>
  </div>
  {#if asset && !validationIssue}
    <!-- The timeline: the card and the inserts as clips; scrubbing, moving and trimming write the same seconds the panels edit. -->
    <ReelsTimeline clips={timelineClips} {sourceDuration} range={isVideo ? range : null} {peaks} {peaksStep} {time} {selected} {playing}
      on:seek={e => seek(e.detail)} on:timing={onTiming} on:trim={e => dispatch('change', { ...config, ...e.detail })} on:select={onTimelineSelect} />
  {/if}
  {#if selected && selSpec}
    <SelectionBar label={selSpec.label} value={displaySize(selSpec, selValue)} atMin={selValue <= selSpec.min} atMax={selValue >= selSpec.max}
      hint={selected === 'card' && !visible ? "Kartu tersembunyi di waktu ini" : selected === 'logo' && !logoVisible ? `Logo muncul di detik ${c.logoStartSeconds}` : selectedInsert && !insertShown[selectedInsert.id] ? `Sisipan muncul di detik ${selectedInsert.start}` : ""} onStep={d => selected && stepSize(selected, d)} onDone={() => select(null)} />
  {/if}
  {#if issue}<p role="alert" class="text-destructive text-sm mb-0">{issue}</p>{/if}

<style>
  /* Coordinates are export pixels (1080 × 1920); the stage is scaled to fit. */
  .drag-media { position: absolute; inset: 0; cursor: grab; touch-action: auto; }
  .drag-media.is-dragging { cursor: grabbing; }
  .drag-layer {
    position: absolute; display: grid; place-items: center; padding: 0; border: 0; background: transparent;
    cursor: grab; touch-action: none; outline: 6px dashed transparent; outline-offset: 6px;
    transition: outline-color 120ms ease;
  }
  .drag-layer:hover, .drag-layer:focus-visible, .drag-layer.is-dragging { outline-color: #F1FF32; }
  .drag-layer.is-dragging { cursor: grabbing; }
  .drag-layer.is-selected { outline-color: transparent; }
  .drag-grip {
    display: inline-flex; align-items: center; gap: 12px; padding: 12px 22px; border-radius: 999px;
    background: rgba(0, 0, 0, .72); color: #fff; font: 700 28px Inter, sans-serif; opacity: 0; pointer-events: none;
    transition: opacity 120ms ease;
  }
  .drag-layer:hover .drag-grip, .drag-layer:focus-visible .drag-grip { opacity: 1; }
  .drag-layer.is-dragging .drag-grip { opacity: 0; }
  .center-guide { position: absolute; top: 0; bottom: 0; left: 539px; width: 2px; background: #F1FF32; opacity: .7; pointer-events: none; }
  /* Touch: a small hint in the card's top-right corner, clear of the headline. */
  @media (hover: none) {
    .drag-layer { place-items: start end; }
    .drag-grip { margin: 14px; padding: 6px 14px; gap: 6px; font-size: 20px; opacity: .85; }
    .drag-grip :global(svg) { width: 22px; height: 22px; }
  }
</style>
