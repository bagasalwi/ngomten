<script lang="ts">
  import { renderImageSlideHtml, renderEditorialHtml, isPopCultureReel, type EditorialInput, type ImageDesign } from "@mokusocial/template-engine";
  export let input: EditorialInput;
  $: previewHtml = isPopCultureReel(input.design) ? renderEditorialHtml(input) : renderImageSlideHtml({
    design: input.design as ImageDesign, slideType: input.slideType,
    content: { title: input.headline, heading: input.headline, headline: input.headline, quote: input.headline, cta: input.headline, subtitle: input.summary, body: input.summary, note: input.summary, handle: input.summary, badge: input.category, facts: input.facts, source: input.source, author: input.author, bylinePrefix: input.bylinePrefix, overlay: input.overlay, cropX: input.cropX, cropY: input.cropY, secondaryCropX: input.secondaryCropX, secondaryCropY: input.secondaryCropY, tertiaryCropX: input.tertiaryCropX, tertiaryCropY: input.tertiaryCropY },
    images: { primary: input.imageUrl, secondary: input.secondaryImageUrl, tertiary: input.tertiaryImageUrl },
    logoUrl: input.logoUrl, footerUrl: input.footerUrl, style: input.style || {},
  });
</script>

<iframe title="Preview template Mokultur" sandbox="allow-scripts" srcdoc={previewHtml} class="editorial-preview-frame"></iframe>

<style>
  .editorial-preview-frame { display: block; width: 100%; height: 100%; border: 0; }
</style>
