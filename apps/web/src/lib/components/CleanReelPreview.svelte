<script lang="ts">
  import { untrack } from "svelte";
  import { brandEditorialInput, cleanReelFrame, cleanReelVideoBox, linkEmbeddedFonts, renderCleanReelHtml, resolveCleanReel, validateCleanReel } from "@mokusocial/template-engine";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { liveDocument, withLiveBody } from "$lib/live-document";
  import { previewTasks, withPreviewTasks } from "$lib/preview-tasks";
  import { playableVideoSrc } from "$lib/playable-video";
  import { previewMuted } from "$lib/preview-sound";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import ScaledPreview from "./ScaledPreview.svelte";
  import SafeZoneOverlay from "./editor/SafeZoneOverlay.svelte";
  import Icon from "./Icon.svelte";

  /**
   * Kutipan + Gambar as a reel (clean-reels.ts), as the renderer composes it: the page colour, the
   * video in its box, then the logo, quote, frame, caption and credit (the same HTML the render captures).
   * 9:16 or 4:5 (cleanReelFrame). Clicking the quote, badge, logo, caption, credit, video or page
   * opens its panel (preview-tasks; the render HTML has no click targets).
   */
  let { config, asset = null, showSafeZone = false, onvalidation }: {
    config: Record<string, any>;
    asset?: any;
    showSafeZone?: boolean;
    onvalidation?: (issue: string) => void;
  } = $props();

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
  const duration = $derived(isVideo ? Math.min(measured || asset?.duration || 180, 180) : Number(config.mediaDuration) || 10);
  const issue = $derived(validateCleanReel(config) || mediaIssue || (!asset ? "Pilih media utama sebelum render." : ""));
  $effect(() => { onvalidation?.(issue); });
  $effect(() => { if (video) video.muted = $previewMuted; });
  const mediaStyle = $derived(`left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;border-radius:${box.radius}px`);
  const fitStyle = $derived(`object-fit:${box.fit};object-position:${box.fx}% ${box.fy}%`);
  function toggle() { if (!video) return; if (video.paused) void video.play(); else video.pause(); }
  function seek(value: number) { if (video) video.currentTime = value; time = value; }
</script>

<ScaledPreview baseWidth={360} ratio={`${frame.width} / ${frame.height}`} fitPanel={true} class="canva-preview-canvas preview-host preview-host--light">
  <div class="cr-stage" style:height="{frame.height}px" style:background={resolved.backgroundColor}>
    <div class="cr-media" style={mediaStyle}>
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
        <div class="cr-empty">Pilih video</div>
      {/if}
    </div>
    <iframe title="Teks dan logo" class="cr-layer" style:height="{frame.height}px" sandbox="allow-scripts" srcdoc={overSrc} use:liveDocument={{ html: overHtml }} use:previewTasks={true} tabindex="-1"></iframe>
    {#if showSafeZone && frame.height === 1920}<SafeZoneOverlay />{/if}
  </div>
</ScaledPreview>
{#if isVideo}
  <div class="playback-bar">
    <button type="button" aria-label={playing ? "Pause" : "Putar Video"} class={buttonVariants({ variant: "outline", size: "sm", class: "reels-play-toggle" })} onclick={toggle}><Icon name={playing ? "pause" : "play"} size={14} /></button>
    <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} aria-label={$previewMuted ? "Nyalakan suara preview" : "Matikan suara preview"} aria-pressed={$previewMuted} onclick={() => previewMuted.update((m) => !m)}><Icon name={$previewMuted ? "volume-off" : "volume"} size={14} /></button>
    <label class="playback-bar__range"><span class="sr-only">Posisi playback</span><input aria-label="Posisi playback" type="range" min="0" max={duration} step={1 / 30} value={time} oninput={(e) => seek(e.currentTarget.valueAsNumber)} /></label>
    <output class="playback-bar__time">{time.toFixed(1)} / {Number(duration).toFixed(1)} dtk</output>
  </div>
{/if}
{#if issue}<p role="alert" class="text-destructive mb-0 text-sm">{issue}</p>{/if}

<style>
  /* Export pixels (1080 × 1920 or 1080 × 1350; the height is set inline), scaled to the 360 px preview shell. */
  .cr-stage { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; overflow: hidden; transform: scale(.3333333333); transform-origin: top left; }
  /* The frame takes clicks: each part opens its panel (preview-tasks). */
  .cr-layer { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; border: 0; color-scheme: normal; background: transparent; }
  .cr-media { position: absolute; overflow: hidden; background: #E9E7E1; }
  .cr-media video, .cr-media img { display: block; width: 100%; height: 100%; }
  .cr-empty { display: grid; place-items: center; width: 100%; height: 100%; color: #8A887F; font: 700 48px "Plus Jakarta Sans", Inter, sans-serif; }
</style>
