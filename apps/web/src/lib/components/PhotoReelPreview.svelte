<script lang="ts">
  import { brandEditorialInput, linkEmbeddedFonts, photoReelCustomFooter, photoReelSlideInput, reelKeptRange, renderImageSlideHtml, validatePhotoReel } from "@ngomten/template-engine";
  import { playableVideoSrc } from "$lib/playable-video";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import ScaledPreview from "./ScaledPreview.svelte";

  /**
   * A photo design as a Reel (photo-reels.ts), as a still: the design's page drawn by the same code
   * the renderer uses, with one frame of the video (the start of its kept part) where the main photo
   * goes. The render plays the video there, at the template's own size.
   */
  let { config, asset = null, assets = [], onvalidation }: {
    config: Record<string, any>;
    asset?: any;
    assets?: any[];
    onvalidation?: (issue: string) => void;
  } = $props();

  const workspaceBrand = useWorkspaceBrand();
  const brandInput = $derived(brandEditorialInput($workspaceBrand));
  const width = $derived(Number(config.width) || 1080);
  const height = $derived(Number(config.height) || 1350);
  const isVideo = $derived(asset?.type === "video" || String(asset?.mimeType || "").startsWith("video/"));
  const start = $derived(reelKeptRange(config, Number(asset?.duration) || 180).start);

  const videoSrc = $derived(isVideo ? playableVideoSrc(asset) : "");
  // The video's frame as a data URL (the design's sandboxed frame cannot load blob: URLs), kept with
  // the video it came from: a new cut start keeps the last frame on screen until the new one is drawn.
  let still = $state<{ src: string; url: string } | null>(null);
  let stillIssue = $state("");
  $effect(() => {
    const src = videoSrc, at = start;
    stillIssue = "";
    if (!src) return;
    let gone = false;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.addEventListener("loadedmetadata", () => { video.currentTime = Math.max(0, Math.min(at + 0.05, (video.duration || 0) - 0.05)); }, { once: true });
    video.addEventListener("seeked", () => {
      if (gone || !video.videoWidth) return;
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      try {
        canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
        still = { src, url: canvas.toDataURL("image/jpeg", 0.85) };
      } catch {
        // A video served from another address cannot be read back: the grey stand-in stays.
        stillIssue = "Frame video tidak bisa ditampilkan di pratinjau. Hasil render tetap memakai videonya.";
      }
    }, { once: true });
    video.addEventListener("error", () => { if (!gone) stillIssue = "Video gagal dimuat untuk pratinjau."; }, { once: true });
    video.src = src;
    return () => {
      gone = true;
      video.removeAttribute("src");
      video.load();
    };
  });

  /** A grey photo of the media's shape while its frame loads (or when there is no media). */
  const placeholder = $derived.by(() => {
    const w = Number(asset?.width) || 1920, h = Number(asset?.height) || 1080;
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#D4D2CC"/></svg>`)}`;
  });
  const primary = $derived(isVideo ? (still && still.src === videoSrc ? still.url : placeholder) : asset?.storageKey ? `/api/storage/${asset.storageKey}` : placeholder);

  const image = (reference: unknown) => {
    if (typeof reference !== "string" || !reference) return undefined;
    const found = assets.find((item) => item?.type === "image" && (item.id === reference || `/api/storage/${item.storageKey}` === reference));
    return found ? `/api/storage/${found.storageKey}` : undefined;
  };

  const drawn = $derived.by(() => {
    try {
      const footerKey = photoReelCustomFooter(config.photoStyle && typeof config.photoStyle === "object" ? config.photoStyle : {});
      return { html: linkEmbeddedFonts(renderImageSlideHtml(photoReelSlideInput(config, {
        primary, image, logoUrl: brandInput.logoUrl, logoAltUrl: brandInput.logoAltUrl, footerUrl: brandInput.footerUrl,
        customFooterUrl: footerKey ? `/api/storage/${footerKey}` : undefined, brand: brandInput.brand,
      }))), issue: "" };
    } catch (error) {
      return { html: "", issue: error instanceof Error ? error.message : "Desain foto tidak bisa digambar." };
    }
  });

  // What stops the render. A frame the preview cannot show (stillIssue) does not: the render reads the file itself.
  const issue = $derived(validatePhotoReel(config) || drawn.issue || (!asset ? "Pilih media utama sebelum render." : ""));
  $effect(() => { onvalidation?.(issue); });
</script>

<ScaledPreview baseWidth={360} ratio={`${width} / ${height}`} fitPanel={true} class="canva-preview-canvas preview-host preview-host--light">
  <div class="pr-stage" style:width="{width}px" style:height="{height}px" style:transform="scale({360 / width})">
    {#if drawn.html}
      <iframe title="Desain foto dengan video" class="pr-frame" sandbox="allow-scripts" srcdoc={drawn.html} tabindex="-1" data-testid="photo-reel-preview"></iframe>
    {/if}
  </div>
</ScaledPreview>
<p class="text-muted-foreground mb-0 text-xs">
  {#if asset && !isVideo}Media utamanya foto, jadi hasilnya video diam. Pilih video di Media.{:else}Saat dirender, video diputar di tempat foto. Pratinjau ini memakai frame dari awal potongan.{/if}
</p>
{#if issue}<p role="alert" class="text-destructive mb-0 text-sm">{issue}</p>{:else if stillIssue}<p class="text-muted-foreground mb-0 text-xs">{stillIssue}</p>{/if}

<style>
  /* Export pixels (the photo template's own size), scaled to the 360 px preview shell. */
  .pr-stage { position: absolute; left: 0; top: 0; overflow: hidden; transform-origin: top left; background: #FFFFFF; }
  .pr-frame { display: block; width: 100%; height: 100%; border: 0; pointer-events: none; color-scheme: normal; }
</style>
