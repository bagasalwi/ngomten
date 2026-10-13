<script lang="ts">
  /**
   * A small, static example of a template for the template pages: image designs and pop-culture
   * reels through EditorialPreview; Reels Card, Music and Highlight through their own overlay HTML
   * over a sample frame; the other video layouts as a labelled placeholder. Uses the active
   * workspace brand (logos, handles), like the editors.
   */
  import {
    brandRenderAssets, getBuiltInTemplateDefaults, imageDesignForTemplate, isHighlight, isMusicLyrics, isPopCultureReel, isReelsCard,
    renderHighlightHtml, renderMusicLyricsHtml, renderReelsCardHtml, resolveHighlight, resolveMusicLyrics, resolveReelsCard, templateSlug,
  } from "@mokusocial/template-engine";
  import EditorialPreview from "./EditorialPreview.svelte";
  import ScaledPreview from "./ScaledPreview.svelte";
  import Icon from "./Icon.svelte";
  import { useWorkspaceBrand } from "$lib/workspace-brand";

  export let template: { id: string; name: string; type: string; defaultConfig?: Record<string, any> | null };
  export let baseWidth = 240;

  const workspaceBrand = useWorkspaceBrand();
  const SAMPLE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');

  $: defaults = { ...getBuiltInTemplateDefaults(template.id), ...(template.defaultConfig || {}) };
  $: design = imageDesignForTemplate(template.id);
  $: slug = templateSlug(template.id) || "";
  $: reel = isPopCultureReel(slug);
  $: assets = brandRenderAssets($workspaceBrand);
  $: overlay = (() => {
    try {
      if (isReelsCard(template.id)) return renderReelsCardHtml(resolveReelsCard({ ...defaults, headline: "Cerita **di balik** layar", source: "© Pemilik karya" }, $workspaceBrand), "all", assets);
      if (isMusicLyrics(template.id)) return renderMusicLyricsHtml(resolveMusicLyrics({ ...defaults, songTitle: "Judul lagu", songArtist: "Nama artis", creditLine: "© Label", lyrics: { status: "ready", lines: [] } }, $workspaceBrand), assets);
      if (isHighlight(template.id)) return renderHighlightHtml(resolveHighlight({ ...defaults, headline: "Momen terbaik\nminggu ini", labelLine1: "Artis", labelLine2: "Lagu" }), assets);
    } catch {
      return "";
    }
    return "";
  })();
  $: overlayBackground = isHighlight(template.id) ? "#FFFFFF" : "linear-gradient(160deg,#3D5C65,#BD9B74)";
</script>

{#if design}
  <ScaledPreview {baseWidth} ratio="4 / 5"><EditorialPreview input={{ design, headline: "Cerita di balik layar", category: $workspaceBrand.category || "Kategori", summary: "Ruang untuk perspektif, detail, dan cerita pilihan Anda.", facts: "Judul: Pilihan Anda\nFormat: Film / anime", source: "© Pemilik karya", imageUrl: SAMPLE, style: { ...defaults, ...(defaults.editorialStyle || {}) } }} /></ScaledPreview>
{:else if reel}
  <ScaledPreview {baseWidth} ratio="9 / 16"><EditorialPreview input={{ design: slug as any, headline: "Cerita di balik layar", category: "Pop culture", summary: "Ringkasan singkat.", source: "© Pemilik karya", imageUrl: SAMPLE, style: { ...defaults, ...(defaults.editorialStyle || {}) } }} /></ScaledPreview>
{:else if overlay}
  <div class="template-preview-reel" style:background={overlayBackground}>
    <ScaledPreview baseWidth={1080} ratio="9 / 16"><iframe title={`Contoh ${template.name}`} sandbox="" srcdoc={overlay} class="template-preview-frame"></iframe></ScaledPreview>
  </div>
{:else}
  <div class="template-preview-placeholder text-secondary">
    <Icon name={template.type === "video" ? "film" : "image"} size={32} />
    <span>{template.type === "video" ? "Template video" : "Template gambar"}</span>
    <span class="small">{defaults.width || 1080} × {defaults.height || (template.type === "video" ? 1920 : 1350)}</span>
  </div>
{/if}

<style>
  .template-preview-reel { overflow: hidden; }
  .template-preview-frame { display: block; width: 1080px; height: 1920px; border: 0; pointer-events: none; }
  .template-preview-placeholder { display: flex; aspect-ratio: 9 / 16; max-height: 20rem; flex-direction: column; align-items: center; justify-content: center; gap: .5rem; margin: 0 auto; }
</style>
