<script lang="ts">
  /**
   * A small, static example of a template for the template pages: image designs and pop-culture
   * reels through EditorialPreview; Reels Card, Music and Highlight through their own overlay HTML
   * over a sample frame; Classic White and the other flat news layouts through the renderer's own
   * overlay (generateNewsOverlayHtml) over a sample frame placed where the video goes. Uses the
   * active workspace brand (logos, handles), like the editors.
   */
  import {
    isCleanReel, renderCleanReelHtml,
    brandAssets, brandCategory, brandRenderAssets, getBuiltInTemplateDefaults, imageDesignForTemplate, isHighlight, isMusicLyrics, isPopCultureReel, isReelsCard,
    renderHighlightHtml, renderMusicLyricsHtml, renderReelsCardHtml, resolveHighlight, resolveMusicLyrics, resolveReelsCard, templateSlug,
    isMusicLayout, renderMusicLayoutHtml, resolveMusicLayout, isReelsDesign, renderReelsDesignHtml, resolveReelsDesign, templatePreviewSample, familyPage,
  } from "@ngomten/template-engine";
  import { generateNewsOverlayHtml, newsOverlayOptions, resolveNewsRender } from "@ngomten/video-renderer/src/news-overlay";
  import EditorialPreview from "./EditorialPreview.svelte";
  import ScaledPreview from "./ScaledPreview.svelte";
  import Icon from "./Icon.svelte";
  import { useWorkspaceBrand } from "$lib/workspace-brand";

  export let template: { id: string; name: string; type: string; defaultConfig?: Record<string, any> | null };
  export let baseWidth = 240;
  /** Sample texts drawn in the example; the defaults read as a generic post. */
  export let sample: { headline?: string; category?: string; source?: string; imageUrl?: string } = {};

  const workspaceBrand = useWorkspaceBrand();
  const SAMPLE_ART = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');

  // The content's own picture and words when given (editor galleries), else a neutral sample.
  $: SAMPLE = sample.imageUrl || SAMPLE_ART;
  $: H = sample.headline?.trim() || "";
  $: C = sample.category?.trim() || "";
  $: S = sample.source?.trim() || "";
  $: defaults = { ...getBuiltInTemplateDefaults(template.id), ...(template.defaultConfig || {}) };
  /** Sample texts of the reels designs (whichever the template reads). */
  const REELS_SAMPLE = {
    quoteText: "Kalau besok kota ini hilang, aku mau mengingat senjanya.", quoteOriginal: "明日この街が消えても、夕焼けだけは覚えていたい。", quoteCharacter: "Karakter", quoteSeries: "Judul seri", quoteEpisode: "1",
    headline: "Versi 1 vs Versi 2: **apa yang berubah?**", caption: "Satu baris keterangan perbandingan.",
    facts: [{ title: "Fakta pertama yang menarik", body: "Satu atau dua kalimat penjelas fakta.", source: "Sumber fakta", seconds: null }, { title: "Fakta kedua", body: "Penjelas.", source: "Sumber", seconds: null }, { title: "Fakta ketiga", body: "Penjelas.", source: "Sumber", seconds: null }],
  };
  $: design = imageDesignForTemplate(template.id);
  $: slug = templateSlug(template.id) || "";
  $: reel = isPopCultureReel(slug);
  $: assets = brandRenderAssets($workspaceBrand);
  $: overlay = (() => {
    try {
      if (isReelsCard(template.id)) return renderReelsCardHtml(resolveReelsCard({ ...defaults, headline: H || "Cerita **di balik** layar", source: S || "© Pemilik karya", ...(C ? { category: C } : {}) }, $workspaceBrand), "all", assets);
      if (isMusicLyrics(template.id)) return renderMusicLyricsHtml(resolveMusicLyrics({ ...defaults, songTitle: "Judul lagu", songArtist: "Nama artis", creditLine: "© Label", lyrics: { status: "ready", lines: [] } }, $workspaceBrand), assets);
      // Music layouts: every layer at once, with the sample frame where the clip goes.
      if (isMusicLayout(template.id)) return renderMusicLayoutHtml(resolveMusicLayout({ ...defaults, songTitle: "Judul lagu", songArtist: "Nama artis", creditLine: "© Label", seriesName: "Judul anime", lyrics: { status: "ready", lines: [] } }, template.id, $workspaceBrand), "all", assets, { sample: SAMPLE, duration: 90 });
      // Reels Quote / Compare / Facts: both layers, the sample frame in each clip, the first fact.
      if (isReelsDesign(template.id)) return renderReelsDesignHtml(resolveReelsDesign({ ...defaults, ...REELS_SAMPLE }, template.id, $workspaceBrand), "all", assets, { sample: SAMPLE, at: 0, duration: 30 });
      // Kutipan + Gambar as a reel: the whole page, the sample picture in the video box.
      if (isCleanReel(template.id)) return renderCleanReelHtml({ config: { ...defaults, headline: H || "Kalau **dekatnya gampang**, nanti **asingnya juga gampang.**", source: S || "", category: C || "" }, part: "all", posterUrl: SAMPLE, brand: $workspaceBrand, logoUrl: assets.primaryLogo, logoAltUrl: assets.secondaryLogo });
      if (isHighlight(template.id)) return renderHighlightHtml(resolveHighlight({ ...defaults, headline: H || "Momen terbaik\nminggu ini", labelLine1: "Artis", labelLine2: "Lagu" }), assets);
    } catch {
      return "";
    }
    return "";
  })();
  // Same origin (still no scripts) so the overlays can load the app's Inter font file.
  $: overlayBackground = isHighlight(template.id) || isCleanReel(template.id) ? "#FFFFFF" : "linear-gradient(160deg,#3D5C65,#BD9B74)";
  // Classic White and the flat news layouts: the overlay the renderer composites over the clip.
  // Older news templates carry no layoutStyle in their defaults; the renderer falls back to "headline-top".
  const NEWS_LAYOUT_BY_ID: Record<string, string> = { tmpl_news_headline_atas: "headline-top", tmpl_news_breaking_bar: "breaking-bottom", tmpl_news_split_card: "split", tmpl_news_cinematic: "cinematic" };
  $: news = template.type === "video" && !overlay && !reel
    ? (() => {
      try {
        const render = resolveNewsRender({ ...defaults, layoutStyle: defaults.layoutStyle || NEWS_LAYOUT_BY_ID[template.id] || "headline-top", headline: sample.headline || "Cerita **di balik** layar", category: sample.category || brandCategory($workspaceBrand, "Kategori"), source: sample.source || "© Pemilik karya", subtitle: "Ringkasan singkat cerita." }, template.name, template.id, $workspaceBrand);
        return { render, html: generateNewsOverlayHtml(newsOverlayOptions(render, "", "", brandAssets($workspaceBrand))) };
      } catch {
        return null;
      }
    })()
    : null;
  /** The sample frame: inside the video box on Classic White's white canvas, full bleed elsewhere. */
  const pct = (value: number, of: number) => `${(value / of) * 100}%`;
</script>

{#if design}
  <ScaledPreview {baseWidth} ratio={[1440, 1920].includes(Number(defaults.height)) ? `1080 / ${defaults.height}` : "4 / 5"}><EditorialPreview input={{ design, ...templatePreviewSample(template.id, { headline: H || "Cerita di balik layar", category: C || $workspaceBrand.category || "Kategori", summary: "Ruang untuk perspektif, detail, dan cerita pilihan Anda.", source: S || "© Pemilik karya" }), facts: "Judul: Pilihan Anda\nFormat: Film / anime", imageUrl: SAMPLE, ...(familyPage(design, "cover", defaults)?.secondPhoto ? { secondaryImageUrl: SAMPLE } : {}), ...(design === "ranking-list" ? { rowImageUrls: [SAMPLE, SAMPLE, SAMPLE, SAMPLE] } : {}), style: { ...defaults, ...(defaults.editorialStyle || {}) } }} /></ScaledPreview>
{:else if reel}
  <ScaledPreview {baseWidth} ratio="9 / 16"><EditorialPreview input={{ design: slug as any, headline: H || "Cerita di balik layar", category: C || "Pop culture", summary: "Ringkasan singkat.", source: S || "© Pemilik karya", imageUrl: SAMPLE, style: { ...defaults, ...(defaults.editorialStyle || {}) } }} /></ScaledPreview>
{:else if overlay}
  <div class="template-preview-reel" style:background={overlayBackground}>
    <ScaledPreview baseWidth={1080} ratio="9 / 16">
      <div class="template-preview-news">
        {#if sample.imageUrl && !isHighlight(template.id) && !isCleanReel(template.id)}
          <!-- The content's own picture where the clip goes (full bleed under the overlay). -->
          <img src={SAMPLE} alt="" class="template-preview-media template-preview-media--bleed" />
        {/if}
        {#if isHighlight(template.id)}
          {@const highlight = resolveHighlight(defaults)}
          <!-- The clip sits in the full-width frame under the transparent overlay. -->
          <img src={SAMPLE} alt="" class="template-preview-media" style:left="0" style:width="100%" style:top={pct(Number(highlight.frameTop), 1920)} style:height={pct(Number(highlight.frameHeight), 1920)} />
        {/if}
        <iframe title={`Contoh ${template.name}`} sandbox="allow-same-origin" srcdoc={overlay} class="template-preview-frame"></iframe>
      </div>
    </ScaledPreview>
  </div>
{:else if news}
  <div class="template-preview-reel" style:background={news.render.layoutStyle === "classic-white" ? "#FFFFFF" : "#11110F"}>
    <ScaledPreview baseWidth={1080} ratio="9 / 16">
      <div class="template-preview-news">
        {#if news.render.layoutStyle === "classic-white"}
          <img src={SAMPLE} alt="" class="template-preview-media" style:left={pct(Math.round((1080 - news.render.targetW) / 2) + news.render.mediaOffsetX, 1080)} style:top={pct(news.render.videoTop, 1920)} style:width={pct(news.render.targetW, 1080)} style:height={pct(news.render.targetH, 1920)} />
        {:else}
          <img src={SAMPLE} alt="" class="template-preview-media template-preview-media--bleed" />
        {/if}
        <iframe title={`Contoh ${template.name}`} sandbox="allow-same-origin" srcdoc={news.html} class="template-preview-frame"></iframe>
      </div>
    </ScaledPreview>
  </div>
{:else}
  <div class="template-preview-placeholder text-foreground/70" style:aspect-ratio={`${defaults.width || 1080} / ${defaults.height || (template.type === "video" ? 1920 : 1350)}`}>
    <Icon name={template.type === "video" ? "film" : "image"} size={32} />
    <span>{template.type === "video" ? "Template video" : "Template gambar"}</span>
    <span class="text-sm">{defaults.width || 1080} × {defaults.height || (template.type === "video" ? 1920 : 1350)}</span>
  </div>
{/if}

<style>
  .template-preview-reel { overflow: hidden; }
  /* The overlay documents are light ("normal"); matching it keeps the frame transparent in dark mode. */
  .template-preview-frame { display: block; width: 1080px; height: 1920px; border: 0; pointer-events: none; color-scheme: normal; }
  .template-preview-news { position: relative; width: 1080px; height: 1920px; }
  .template-preview-news .template-preview-frame { position: absolute; inset: 0; background: transparent; }
  .template-preview-media { position: absolute; object-fit: cover; }
  .template-preview-media--bleed { inset: 0; width: 100%; height: 100%; }
  .template-preview-placeholder { display: flex; aspect-ratio: 9 / 16; max-height: 20rem; flex-direction: column; align-items: center; justify-content: center; gap: .5rem; margin: 0 auto; }
</style>
