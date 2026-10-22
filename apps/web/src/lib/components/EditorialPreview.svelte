<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import { RANKING_LAYOUT_MESSAGE, type EditorialInput } from "@mokusocial/template-engine";
  import { previewDocumentHtml } from "$lib/preview-document";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { liveDocument, withLiveBody } from "$lib/live-document";
  import { imageSlots, type ImageSlotController } from "$lib/image-slots";
  import ImageSlotOutline from "./ImageSlotOutline.svelte";
  import { previewTasks, withPreviewTasks } from "$lib/preview-tasks";
  export let input: EditorialInput;
  /**
   * The main editor preview's image slots (click to select, paste or drop an image); the document
   * then marks its slots and shows placeholders. Thumbnails and renders leave it null.
   */
  export let slots: ImageSlotController | null = null;
  /** The editor's main preview: a click on the title, badge, source, logo… opens that panel task. */
  export let tasks = false;
  $: clickable = tasks || Boolean(slots);
  // The active workspace's logos, handles and texts, unless the caller passes its own.
  const workspaceBrand = useWorkspaceBrand();
  // The embedded fonts load by URL (cached once) instead of about 480 KB of data URIs per document;
  // withLiveBody lets the frame take body changes without a new document.
  $: previewHtml = withLiveBody((clickable ? withPreviewTasks : (html: string) => html)(previewDocumentHtml(input, $workspaceBrand, { imageSlots: Boolean(slots) })));
  // The frame runs its own layout scripts (opaque origin): liveDocument posts body changes to it and
  // holds changes back while typing. The attribute carries the first document (server render).
  let srcdoc: string | undefined;
  $: if (srcdoc === undefined) srcdoc = previewHtml;

  // Designs that fit their texts (Ranking List) report what still does not fit: `layoutissue`
  // carries the Indonesian message, or "" once everything fits again.
  const dispatch = createEventDispatcher<{ layoutissue: string }>();
  let frame: HTMLIFrameElement;
  function onMessage(event: MessageEvent) {
    const data = event.data;
    if (!frame || event.source !== frame.contentWindow || !data || data.type !== RANKING_LAYOUT_MESSAGE) return;
    dispatch("layoutissue", typeof data.issue === "string" ? data.issue : "");
  }
</script>

<svelte:window on:message={onMessage} />
<iframe bind:this={frame} title="Preview template" sandbox="allow-scripts" {srcdoc} use:liveDocument={{ html: previewHtml }} use:imageSlots={{ controller: slots }} use:previewTasks={clickable} class="editorial-preview-frame"></iframe>
{#if slots}<ImageSlotOutline controller={slots} />{/if}

<style>
  .editorial-preview-frame { display: block; width: 100%; height: 100%; border: 0; }
</style>
