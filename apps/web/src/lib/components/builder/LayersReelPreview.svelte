<script lang="ts">
  import PlaybackBar from "../PlaybackBar.svelte";
  import LayerCanvas from "./LayerCanvas.svelte";
  import ReelsTimeline from "../ReelsTimeline.svelte";
  import { requestPartTask } from "$lib/editor-tasks";
  import { applyLayerCardTiming, layerCardClips } from "$lib/reels-timeline";
  import { untrack } from "svelte";
  import { brandEditorialInput, isExtraBinding, layersReelCard, layersReelCardWindow, layersReelEffects, layersReelVideoBox, linkEmbeddedFonts, normalizeLayerDoc, renderLayersHtml, resolveEditorialAsset, type LayerDoc } from "@mokusocial/template-engine";
  import { liveDocument, withLiveBody } from "$lib/live-document";
  import { previewTasks, withPreviewTasks } from "$lib/preview-tasks";
  import { playableVideoSrc } from "$lib/playable-video";
  import { previewMuted } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import ScaledPreview from "../ScaledPreview.svelte";
  import SafeZoneOverlay from "../editor/SafeZoneOverlay.svelte";

  /**
   * A reel from a template builder design, as the renderer composes it: the layers below the video
   * (with the background), the video in its box, then the layers above it. The top frame takes
   * clicks: the title, badge, logo, footer, photos and video open their panels (preview-tasks; the
   * layers under the video have stand-ins there).
   */
  let { config, asset = null, assets = [], showSafeZone = false, onvalidation, onchange, ondocchange }: {
    config: Record<string, any>;
    asset?: any;
    /** The content's assets, for the photo layers (config.image / config.secondaryImage). */
    assets?: any[];
    showSafeZone?: boolean;
    onvalidation?: (issue: string) => void;
    /** Config keys the preview changes itself (the card's time, dragged on the timeline). */
    onchange?: (patch: Record<string, unknown>) => void;
    /** This content's copy of the design, changed on the canvas (an element dragged or resized). Without it the preview is not a canvas. */
    ondocchange?: (doc: LayerDoc) => void;
  } = $props();

  const workspaceBrand = useWorkspaceBrand();
  const brandInput = $derived(brandEditorialInput($workspaceBrand));
  const doc = $derived.by((): LayerDoc | null => { const parsed = normalizeLayerDoc(config.layerDoc); return "doc" in parsed ? parsed.doc : null; });
  const box = $derived(doc ? layersReelVideoBox(doc) : null);
  // Glass and the blurred wallpaper are made by ffmpeg in the render (the captures cannot see the
  // video). Here the page does the same: a second, blurred copy of the media under everything, and
  // a blurring pane behind each glass layer that sits above the video.
  const effects = $derived(doc ? layersReelEffects(doc) : { backdrop: null, glass: null });
  const panes = $derived.by(() => {
    if (!doc || !effects.glass) return [];
    const visible = doc.layers.filter((l) => !l.hidden);
    return visible.slice(visible.findIndex((l) => l.type === "video") + 1).filter((l) => l.type === "glass" && l.blur > 0);
  });
  const paneOpacity = (id: string) => (cardOut && card.includes(id) ? (cardGone ? "opacity:0;" : "opacity:.35;") : "");
  const wallStyle = $derived(effects.backdrop ? `filter:blur(${effects.backdrop.blur}px) brightness(${(1 - effects.backdrop.dim).toFixed(3)}) saturate(160%)` : "");
  let wall: HTMLVideoElement | undefined = $state();
  /** The wallpaper copy follows the video: same state, and back in step when it drifts. */
  function followWall() {
    if (!wall || !video) return;
    if (Math.abs(wall.currentTime - video.currentTime) > .25) wall.currentTime = video.currentTime;
    if (video.paused !== wall.paused) { if (video.paused) wall.pause(); else void wall.play().catch(() => undefined); }
  }
  const isVideo = $derived(asset?.type === "video" || String(asset?.mimeType || "").startsWith("video/"));
  let video: HTMLVideoElement | undefined = $state();
  let time = $state(0), playing = $state(false), measured = $state(0), mediaIssue = $state("");
  let timelineHost: HTMLDivElement | undefined = $state();
  const duration = $derived(isVideo ? Math.min(measured || asset?.duration || 180, 180) : Number(config.mediaDuration) || 10);
  // Waktu kartu: outside its time the floating card is gone while the video plays, as in the render;
  // while paused it stays, faint, so it can still be clicked and edited.
  const card = $derived(doc ? layersReelCard(doc) : []);
  const cardWindow = $derived(card.length ? layersReelCardWindow(config, duration) : null);
  const cardOut = $derived(Boolean(cardWindow && !(time >= cardWindow.start && time < cardWindow.end)));
  const cardGone = $derived(cardOut && playing);
  const imageUrl = (ref: unknown) => { const found = resolveEditorialAsset(typeof ref === "string" ? ref : undefined, assets); return found ? `/api/storage/${found.storageKey}` : undefined; };
  const htmlFor = (part: "under" | "over") => doc ? withLiveBody((part === "over" ? withPreviewTasks : (html: string) => html)(linkEmbeddedFonts(renderLayersHtml({
    doc, part, hitTargets: part === "over", ...(part === "over" && cardOut ? (cardGone ? { omit: card } : { dim: card }) : {}),
    content: { title: config.headline || "", badge: config.category || "", subtitle: config.showSubtitle === false ? "" : config.subtitle || "", source: config.source || "", cropX: config.imageCropX, cropY: config.imageCropY, secondaryCropX: config.secondaryImageCropX, secondaryCropY: config.secondaryImageCropY , tertiaryCropX: config.tertiaryImageCropX, tertiaryCropY: config.tertiaryImageCropY, ...Object.fromEntries(Object.entries(config).filter(([key]) => isExtraBinding(key))) },
    images: { primary: imageUrl(config.image), secondary: imageUrl(config.secondaryImage), tertiary: imageUrl(config.tertiaryImage) },
    brand: brandInput.brand, logoUrl: brandInput.logoUrl, logoAltUrl: brandInput.logoAltUrl, footerUrl: brandInput.footerUrl,
  })))) : "";
  const underHtml = $derived(htmlFor("under"));
  const overHtml = $derived(htmlFor("over"));
  // The attributes keep the first documents; liveDocument brings later ones into the frames.
  const underSrc = untrack(() => underHtml);
  const overSrc = untrack(() => overHtml);

  const issue = $derived(!doc ? "Template buatan untuk reels ini tidak ditemukan. Pilih template lagi." : doc.format !== "9:16" ? "Template buatan untuk reels harus berukuran 9:16." : mediaIssue || (!asset ? "Pilih media utama sebelum render." : ""));
  $effect(() => { onvalidation?.(issue); });
  $effect(() => { if (video) video.muted = $previewMuted; });
  const fx = $derived(Number(config.mediaFocusX ?? box?.fx ?? 50));
  const fy = $derived(Number(config.mediaFocusY ?? box?.fy ?? 50));
  const mediaStyle = $derived(box ? `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;border-radius:${box.radius}px` : "");
  const fitStyle = $derived(`object-fit:${box?.fit ?? "cover"};object-position:${fx}% ${fy}%`);
  function toggle() { if (!video) return; if (video.paused) void video.play(); else video.pause(); }
  function seek(value: number) { if (video) video.currentTime = value; time = value; }
</script>

<ScaledPreview baseWidth={360} ratio="9 / 16" fitPanel={true} class="canva-preview-canvas preview-host preview-host--light">
  <div class="lr-stage">
    {#if doc}
      {#if effects.backdrop && asset}
        {#if isVideo}
          <video bind:this={wall} class="lr-wall" src={playableVideoSrc(asset)} muted playsinline loop style={wallStyle} aria-hidden="true" tabindex="-1"></video>
        {:else}
          <img class="lr-wall" src={`/api/storage/${asset.storageKey}`} alt="" style={wallStyle} />
        {/if}
      {/if}
      <iframe title="Lapisan bawah" class="lr-layer" sandbox="allow-scripts" srcdoc={underSrc} use:liveDocument={{ html: underHtml }} tabindex="-1"></iframe>
      <div class="lr-media" style={mediaStyle}>
        {#if asset}
          {#if isVideo}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video bind:this={video} src={playableVideoSrc(asset)} playsinline loop style={fitStyle}
              onloadedmetadata={() => { measured = video?.duration || 0; }} ontimeupdate={() => { time = video?.currentTime || 0; followWall(); }} onseeked={followWall}
              onplay={() => { playing = true; followWall(); }} onpause={() => { playing = false; followWall(); }} onerror={() => (mediaIssue = "Media gagal dimuat.")}></video>
          {:else}
            <img src={`/api/storage/${asset.storageKey}`} alt="Media reels" style={fitStyle} onerror={() => (mediaIssue = "Media gagal dimuat.")} />
          {/if}
        {:else}
          <div class="lr-empty">Pilih video</div>
        {/if}
      </div>
      {#each panes as pane (pane.id)}
        <div class="lr-pane" style="left:{pane.x}px;top:{pane.y}px;width:{pane.w}px;height:{pane.h}px;border-radius:{pane.radius}px;{paneOpacity(pane.id)}{pane.rot ? `transform:rotate(${pane.rot}deg);` : ""}backdrop-filter:blur({pane.blur}px) saturate(190%);-webkit-backdrop-filter:blur({pane.blur}px) saturate(190%)"></div>
      {/each}
      <iframe title="Lapisan atas" class="lr-layer lr-layer--top" sandbox="allow-scripts" srcdoc={overSrc} use:liveDocument={{ html: overHtml }} use:previewTasks={true} tabindex="-1"></iframe>
    {/if}
    {#if doc && ondocchange}<LayerCanvas {doc} {config} onchange={ondocchange} />{/if}
    {#if showSafeZone}<SafeZoneOverlay />{/if}
  </div>
</ScaledPreview>
{#if isVideo && doc}
  <PlaybackBar {playing} {time} {duration} onToggle={toggle} onSeek={seek} />
  {#if card.length && duration > 0}
    <!-- The timeline: the floating card as a clip (Waktu kartu); moving or trimming it writes the same two seconds the panel edits. -->
    <div bind:this={timelineHost} class="contents">
      <ReelsTimeline clips={layerCardClips(config, duration, true)} sourceDuration={duration} range={null} {time} selected={null} {playing}
        on:seek={(e) => seek(e.detail)} on:timing={(e) => onchange?.(applyLayerCardTiming({}, e.detail.timing))} on:select={() => requestPartTask(timelineHost, "card")} />
    </div>
  {/if}
{/if}
{#if issue}<p role="alert" class="text-destructive mb-0 text-sm">{issue}</p>{/if}

<style>
  /* Export pixels (1080 × 1920), scaled to the 360 px preview shell. */
  .lr-stage { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; overflow: hidden; background: #000; transform: scale(.3333333333); transform-origin: top left; }
  .lr-layer { position: absolute; inset: 0; width: 1080px; height: 1920px; border: 0; pointer-events: none; color-scheme: normal; }
  /* The top frame takes clicks: each part opens its panel (preview-tasks). */
  .lr-layer--top { pointer-events: auto; }
  .lr-media { position: absolute; overflow: hidden; background: #111; }
  .lr-media video, .lr-media img { display: block; width: 100%; height: 100%; }
  /* The blurred wallpaper: drawn larger than the stage so the blur has no soft edge. */
  .lr-wall { position: absolute; left: -12%; top: -12%; width: 124%; height: 124%; object-fit: cover; pointer-events: none; }
  /* Behind a glass layer: blurs the video and the layers under it, as ffmpeg does in the render. */
  .lr-pane { position: absolute; pointer-events: none; }
  .lr-empty { display: grid; place-items: center; width: 100%; height: 100%; color: rgb(255 255 255 / .6); font: 700 48px Inter, sans-serif; }
</style>
