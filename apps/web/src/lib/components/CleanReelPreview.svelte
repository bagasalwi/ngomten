<script lang="ts">
  import PlaybackBar from "./PlaybackBar.svelte";
  import { untrack } from "svelte";
  import { brandEditorialInput, cleanReelFrame, cleanReelVideoBox, linkEmbeddedFonts, reelKeptRange, renderCleanReelHtml, resolveCleanReel, validateCleanReel } from "@ngomten/template-engine";
  import { liveDocument, withLiveBody } from "$lib/live-document";
  import { previewTasks, withPreviewTasks } from "$lib/preview-tasks";
  import { playableVideoSrc } from "$lib/playable-video";
  import { previewGain, previewMuted, setPreviewSound } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { axisNote, sayOnce } from "$lib/canvas-note";
  import { cleanReelMovePatch, cleanReelTop } from "$lib/clean-reel-edit";
  import { nudgeStep } from "$lib/element-edit";
  import { pressStart, pressTravel, type Pressed } from "$lib/press-drag";
  import { frameClock, inKept, intoKept, keptPlayer, reelClock, sourceClock } from "$lib/kept-playback";
  import VideoTimeline from "./VideoTimeline.svelte";
  import ScaledPreview from "./ScaledPreview.svelte";
  import SafeZoneOverlay from "./editor/SafeZoneOverlay.svelte";

  /**
   * Kutipan + Gambar as a reel (clean-reels.ts), as the renderer composes it: the page colour, the
   * video in its box, then the logo, quote, frame, caption and credit (the same HTML the render captures).
   * 9:16 or 4:5 (cleanReelFrame). Clicking the quote, badge, logo, caption, credit, video or page
   * opens its panel (preview-tasks; the render HTML has no click targets).
   * With `onchange`, the video box is dragged up and down (the one position this design has; the
   * template places the rest). The patch is saved on release.
   */
  let { config: saved, asset = null, showSafeZone = false, onvalidation, onchange }: {
    config: Record<string, any>;
    asset?: any;
    showSafeZone?: boolean;
    onvalidation?: (issue: string) => void;
    onchange?: (patch: Record<string, unknown>) => void;
  } = $props();

  // The box's position while it is dragged; the design is drawn with it, the editor gets it on release.
  let live: Record<string, number> = $state({});
  const config = $derived({ ...saved, ...live });
  let stage: HTMLDivElement | undefined = $state();
  let drag: Pressed<{ from: number; noted?: boolean }> | null = $state(null);
  let dragged = false, raf = 0, next: Record<string, number> | null = null;
  function startDrag(event: PointerEvent) {
    dragged = false;
    // A finger on the video scrolls the page (and a tap opens Media), as in the other reels.
    if (event.button !== 0 || !stage || event.pointerType === "touch") return;
    drag = pressStart(event, stage, { from: cleanReelTop(saved) });
  }
  function moveDrag(event: PointerEvent) {
    const travel = pressTravel(drag, event);
    if (!drag || !travel) return;
    sayOnce(stage, drag, axisNote("Video", { y: true }, travel.dx, travel.dy));
    next = cleanReelMovePatch(saved, drag.from, travel.dy);
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (next && drag) live = next; });
  }
  function endDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const moved = drag.moved, patch = next;
    dragged = moved;
    drag = null;
    next = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (moved && patch && event.type === "pointerup") onchange?.(patch);
    live = {};
  }
  /** A press that did not drag opens Media, as a click on the video always did. */
  function openMedia(event: MouseEvent) {
    if (!dragged) event.currentTarget?.dispatchEvent(new CustomEvent("studio-task", { bubbles: true, detail: "media" }));
    dragged = false;
  }
  function nudge(event: KeyboardEvent) {
    const step = nudgeStep(event);
    if (!step || !step[1]) return;
    event.preventDefault();
    onchange?.(cleanReelMovePatch(saved, cleanReelTop(saved), step[1]));
  }

  const workspaceBrand = useWorkspaceBrand();
  const brandInput = $derived(brandEditorialInput($workspaceBrand));
  const resolved = $derived(resolveCleanReel(config));
  const frame = $derived(cleanReelFrame(config));
  // The media asset's stored size, as the renderer reads it (Bentuk video "Asli").
  const media = $derived(asset ? { width: asset.width, height: asset.height } : null);
  const box = $derived(cleanReelVideoBox(config, media));
  const overHtml = $derived(withLiveBody(withPreviewTasks(linkEmbeddedFonts(renderCleanReelHtml({ config, part: "over", media, hitTargets: true, brand: brandInput.brand, logoUrl: brandInput.logoUrl, logoAltUrl: brandInput.logoAltUrl })))));
  // The attribute keeps the first document; liveDocument brings later ones into the frame.
  const overSrc = untrack(() => overHtml);

  const isVideo = $derived(asset?.type === "video" || String(asset?.mimeType || "").startsWith("video/"));
  let video: HTMLVideoElement | undefined = $state();
  let time = $state(0), playing = $state(false), measured = $state(0), mediaIssue = $state("");
  // Seconds are the video's own; Potong video keeps [range.start, range.end) and playback loops there.
  const sourceDuration = $derived(measured || Number(asset?.duration) || 180);
  const range = $derived(reelKeptRange(saved, sourceDuration));
  const issue = $derived(validateCleanReel(config) || mediaIssue || (!asset ? "Pilih media utama sebelum render." : ""));
  $effect(() => { onvalidation?.(issue); });
  $effect(() => setPreviewSound(video, $previewMuted, $previewGain));
  const mediaStyle = $derived(`left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;border-radius:${box.radius}px`);
  const fitStyle = $derived(`object-fit:${box.fit};object-position:${box.fx}% ${box.fy}%`);
  function toggle() { if (!video) return; if (video.paused) void video.play(); else video.pause(); }
  const follow = keptPlayer();
  function seek(value: number) { time = intoKept(value, range); follow.moved(time, range); if (video) video.currentTime = time; }
  function onTime() {
    if (!video) return;
    const to = playing ? follow.next(video.currentTime, range, sourceDuration) : null;
    if (to !== null) seek(to);
    else time = video.currentTime;
  }
  // A new cut while paused: the playhead moves into it.
  $effect(() => { if (video && !playing && !inKept(time, range)) seek(time); });
</script>

<ScaledPreview baseWidth={360} ratio={`${frame.width} / ${frame.height}`} fitPanel={true} class="canva-preview-canvas preview-host preview-host--light">
  <div bind:this={stage} class="cr-stage" style:height="{frame.height}px" style:background={resolved.backgroundColor}>
    <div class="cr-media" style={mediaStyle}>
      {#if asset}
        {#if isVideo}
          <!-- svelte-ignore a11y_media_has_caption -->
          <video bind:this={video} src={playableVideoSrc(asset)} playsinline loop style={fitStyle} use:frameClock={onTime}
            onloadedmetadata={() => { measured = video?.duration || 0; seek(sourceClock(0, range)); }} ontimeupdate={onTime}
            onplay={() => (playing = true)} onpause={() => (playing = false)} onerror={() => (mediaIssue = "Media gagal dimuat.")}></video>
        {:else}
          <img src={`/api/storage/${asset.storageKey}`} alt="Media reels" style={fitStyle} onerror={() => (mediaIssue = "Media gagal dimuat.")} />
        {/if}
      {:else}
        <div class="cr-empty">Pilih video</div>
      {/if}
    </div>
    <iframe title="Teks dan logo" class="cr-layer" style:height="{frame.height}px" sandbox="allow-scripts" srcdoc={overSrc} use:liveDocument={{ html: overHtml }} use:previewTasks={true} tabindex="-1"></iframe>
    {#if onchange && asset}
      <button type="button" class="cr-drag" class:is-dragging={drag?.moved} data-testid="clean-reel-video" aria-label="Video: geser naik atau turun, atau tekan panah atas dan bawah"
        style="left:{box.x}px;top:{box.y}px;width:{box.w}px;height:{box.h}px;border-radius:{box.radius}px"
        onpointerdown={startDrag} onpointermove={moveDrag} onpointerup={endDrag} onpointercancel={endDrag} onclick={openMedia} onkeydown={nudge}></button>
    {/if}
    {#if showSafeZone && frame.height === 1920}<SafeZoneOverlay />{/if}
  </div>
</ScaledPreview>
{#if isVideo}
  <PlaybackBar {playing} time={reelClock(time, range)} duration={range.duration} onToggle={toggle} onSeek={(at) => seek(sourceClock(at, range))} />
  {#if onchange && measured}
    <VideoTimeline {asset} cut={saved} {sourceDuration} {range} {time} {playing} onseek={seek} ontrim={(cut) => onchange?.({ ...cut })} />
  {/if}
{/if}
{#if issue}<p role="alert" class="text-destructive mb-0 text-sm">{issue}</p>{/if}

<style>
  /* Export pixels (1080 × 1920 or 1080 × 1350; the height is set inline), scaled to the 360 px preview shell. */
  .cr-stage { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; overflow: hidden; transform: scale(.3333333333); transform-origin: top left; }
  /* The frame takes clicks: each part opens its panel (preview-tasks). */
  .cr-layer { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; border: 0; color-scheme: normal; background: transparent; }
  .cr-media { position: absolute; overflow: hidden; background: #E9E7E1; }
  .cr-media video, .cr-media img { display: block; width: 100%; height: 100%; }
  /* The video box takes the press: drag it up or down; a click opens Media. A finger scrolls the page. */
  .cr-drag { position: absolute; padding: 0; border: 0; background: transparent; cursor: grab; outline: 6px dashed transparent; outline-offset: 6px; transition: outline-color 120ms ease; }
  .cr-drag:hover, .cr-drag:focus-visible, .cr-drag.is-dragging { outline-color: rgba(17, 17, 15, .75); }
  .cr-drag.is-dragging { cursor: grabbing; }
  .cr-empty { display: grid; place-items: center; width: 100%; height: 100%; color: #8A887F; font: 700 48px "Plus Jakarta Sans", Inter, sans-serif; }
</style>
