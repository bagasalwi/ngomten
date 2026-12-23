<script lang="ts">
  /**
   * The picture on top of a template's card, the same height on every card of the Template pages;
   * its width follows the design (9:16, 4:5). A builder design is drawn from its `doc`.
   */
  import type { LayerDoc } from "@ngomten/template-engine";
  import { layerDocSize } from "@ngomten/template-engine";
  import LayerTemplatePreview from "$lib/components/builder/LayerTemplatePreview.svelte";
  import NearView from "$lib/components/NearView.svelte";
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import { templateSize } from "$lib/template-catalog";
  import { cn } from "$lib/utils.js";

  let { template, doc, dim = false, large = false, margin, class: className = "" }: {
    template?: { id: string; name: string; type: string; defaultConfig?: Record<string, any> | null };
    doc?: LayerDoc;
    /** Not in use (turned off in the bank). */
    dim?: boolean;
    /** One design in a dialog: a preview is drawn at its own width at most, so a big place needs a wider one. */
    large?: boolean;
    /** How far outside the view it is drawn already (`NearView`); less where many small ones stand together. */
    margin?: string;
    class?: string;
  } = $props();

  const ratio = $derived.by(() => {
    if (doc) { const { width, height } = layerDocSize(doc); return `${width} / ${height}`; }
    if (template) { const { w, h } = templateSize(template); return `${w} / ${h}`; }
    return "4 / 5";
  });
</script>

<span class={cn("template-shot bg-muted pointer-events-none grid h-40 w-full shrink-0 place-items-center border-b p-2.5 md:h-54", dim && "opacity-55", className)} aria-hidden="true">
  <NearView {margin} class="h-full max-w-full rounded-md" style={`aspect-ratio: ${ratio}`}>
    {#if doc}<LayerTemplatePreview {doc} baseWidth={large ? 380 : 180} />{:else if template}<TemplatePreview {template} baseWidth={large ? 380 : 180} />{/if}
  </NearView>
</span>

<style>
  .template-shot :global(.template-preview-placeholder) { height: 100%; max-height: none; border: 1px dashed var(--border); border-radius: .5rem; }
</style>
