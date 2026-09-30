<script lang="ts">
  import { renderEditorialHtml, renderFullImageHtml, renderMokulturNewsNewHtml, renderMokulturFactCardHtml, type EditorialInput } from "@mokusocial/template-engine";
  export let input: EditorialInput;
  $: previewHtml = input.slideType === "fullImage"
    ? renderFullImageHtml({ imageUrl: input.imageUrl, cropX: input.cropX, cropY: input.cropY, headline: input.headline, source: input.source, overlay: input.overlay })
    : input.design === "fact-card"
    ? renderMokulturFactCardHtml({ highlight: input.category, headline: input.headline, facts: input.facts, source: input.source, imageUrl: input.imageUrl, cropX: input.cropX, cropY: input.cropY, logoUrl: input.logoUrl, footerUrl: input.footerUrl, style: input.style })
    : input.design === "news-new"
    ? renderMokulturNewsNewHtml({
        highlight: input.category,
        headline: input.headline,
        summary: input.summary,
        source: input.source,
        images: [
          { url: input.imageUrl || "", cropX: input.cropX, cropY: input.cropY },
          { url: input.secondaryImageUrl || "", cropX: input.secondaryCropX, cropY: input.secondaryCropY },
          { url: input.tertiaryImageUrl || "", cropX: input.tertiaryCropX, cropY: input.tertiaryCropY },
        ],
        logoUrl: input.logoUrl,
        footerUrl: input.footerUrl,
        style: input.style,
      })
    : renderEditorialHtml(input);
</script>

<iframe title="Preview template Mokultur" sandbox="allow-scripts" srcdoc={previewHtml} class="h-full w-full border-0"></iframe>
