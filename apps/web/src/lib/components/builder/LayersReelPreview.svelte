<script lang="ts">
  import { untrack } from "svelte";
  import { brandEditorialInput, layersReelVideoBox, linkEmbeddedFonts, normalizeLayerDoc, renderLayersHtml, resolveEditorialAsset, type LayerDoc } from "@mokusocial/template-engine";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { liveDocument, withLiveBody } from "$lib/live-document";
  import { previewTasks, withPreviewTasks } from "$lib/preview-tasks";
  import { playableVideoSrc } from "$lib/playable-video";
  import { previewMuted } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import ScaledPreview from "../ScaledPreview.svelte";
  import SafeZoneOverlay from "../editor/SafeZoneOverlay.svelte";
  import Icon from "../Icon.svelte";

  /**
   * A reel from a template builder design, as the renderer composes it: the layers below the video
   * (with the background), the video in its box, then the layers above it. The top frame takes
   * clicks: the title, badge, logo, footer, photos and video open their panels (preview-tasks; the
   * layers under the video have stand-ins there).
   */
  let { config, asset = null, assets = [], showSafeZone = false, onvalidation }: {
    config: Record<string, any>;
    asset?: any;
    /** The content's assets, for the photo layers (config.image / config.secondaryImage). */
    assets?: any[];
    showSafeZone?: boolean;
    onvalidation?: (issue: string) => void;
  } = $props();

  const workspaceBrand = useWorkspaceBrand();
  const brandInput = $derived(brandEditorialInput($workspaceBrand));
  const doc = $derived.by((): LayerDoc | null => { const parsed = normalizeLayerDoc(config.layerDoc); return "doc" in parsed ? parsed.doc : null; });
  const box = $derived(doc ? layersReelVideoBox(doc) : null);
  const imageUrl = (ref: unknown) => { const found = resolveEditorialAsset(typeof ref === "string" ? ref : undefined, assets); return found ? `/api/storage/${found.storageKey}` : undefined; };
  const htmlFor = (part: "under" | "over") => doc ? withLiveBody((part === "over" ? withPreviewTasks : (html: string) => html)(linkEmbeddedFonts(renderLayersHtml({
    doc, part, hitTargets: part === "over",
    content: { title: config.headline || "", badge: config.category || "", subtitle: config.subtitle || "", source: config.source || "", cropX: config.imageCropX, cropY: config.imageCropY, secondaryCropX: config.secondaryImageCropX, secondaryCropY: config.secondaryImageCropY },
    images: { primary: imageUrl(config.image), secondary: imageUrl(config.secondaryImage) },
    brand: brandInput.brand, logoUrl: brandInput.logoUrl, logoAltUrl: brandInput.logoAltUrl, footerUrl: brandInput.footerUrl,
  })))) : "";
  const underHtml = $derived(htmlFor("under"));
  const overHtml = $derived(htmlFor("over"));
  // The attributes keep the first documents; liveDocument brings later ones into the frames.
  const underSrc = untrack(() => underHtml);
  const overSrc = untrack(() => overHtml);

  const isVideo = $derived(asset?.type === "video" || String(asset?.mimeType || "").startsWith("video/"));
  let video: HTMLVideoElement | undefined = $state();
  let time = $state(0), playing = $state(false), measured = $state(0), mediaIssue = $state("");
  const duration = $derived(isVideo ? Math.min(measured || asset?.duration || 180, 180) : Number(config.mediaDuration) || 10);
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
      <iframe title="Lapisan bawah" class="lr-layer" sandbox="allow-scripts" srcdoc={underSrc} use:liveDocument={{ html: underHtml }} tabindex="-1"></iframe>
      <div class="lr-media" style={mediaStyle}>
        {#if asset}
          {#if isVideo}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video bind:this={video} src={playableVideoSrc(asset)} playsinline loop style={fitStyle}
              onloadedmetadata={() => { measured = video?.duration || 0; }} ontimeupdate={() => (time = video?.currentTime || 0)}
              onplay={() => (playing = true)} onpause={() => (playing = false)} onerror={() => (mediaIssue = "Media gagal dimuat.")}></video>
          {:else}
            <img src={`/api/storage/${asset.storageKey}`} alt="Media reels" style={fitStyle} onerror={() => (mediaIssue = "Media gagal dimuat.")} />
          {/if}
        {:else}
          <div class="lr-empty">Pilih video</div>
        {/if}
      </div>
      <iframe title="Lapisan atas" class="lr-layer lr-layer--top" sandbox="allow-scripts" srcdoc={overSrc} use:liveDocument={{ html: overHtml }} use:previewTasks={true} tabindex="-1"></iframe>
    {/if}
    {#if showSafeZone}<SafeZoneOverlay />{/if}
  </div>
</ScaledPreview>
{#if isVideo && doc}
  <div class="playback-bar">
    <button type="button" aria-label={playing ? "Pause" : "Putar Video"} class={buttonVariants({ variant: "outline", size: "sm", class: "reels-play-toggle" })} onclick={toggle}><Icon name={playing ? "pause" : "play"} size={14} /></button>
    <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} aria-label={$previewMuted ? "Nyalakan suara preview" : "Matikan suara preview"} aria-pressed={$previewMuted} onclick={() => previewMuted.update((m) => !m)}><Icon name={$previewMuted ? "volume-off" : "volume"} size={14} /></button>
    <label class="playback-bar__range"><span class="sr-only">Posisi playback</span><input aria-label="Posisi playback" type="range" min="0" max={duration} step={1 / 30} value={time} oninput={(e) => seek(e.currentTarget.valueAsNumber)} /></label>
    <output class="playback-bar__time">{time.toFixed(1)} / {Number(duration).toFixed(1)} dtk</output>
  </div>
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
  .lr-empty { display: grid; place-items: center; width: 100%; height: 100%; color: rgb(255 255 255 / .6); font: 700 48px Inter, sans-serif; }
</style>
