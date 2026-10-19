<script lang="ts">
  import { onMount } from "svelte";
  import { layerDocSize, type LayerDoc } from "@mokusocial/template-engine";
  import EditorialPreview from "../EditorialPreview.svelte";
  import ScaledPreview from "../ScaledPreview.svelte";
  import { samplePhotos } from "./sample-photos";

  /** A builder design filled with sample content, for cards and pickers. */
  let { doc, baseWidth = 240 }: { doc: LayerDoc; baseWidth?: number } = $props();
  let photos: string[] = $state([]);
  onMount(() => { photos = samplePhotos(); });
  const size = $derived(layerDocSize(doc));
</script>

<ScaledPreview {baseWidth} ratio={`${size.width} / ${size.height}`}>
  <EditorialPreview input={{ design: "layers", headline: "Judul berita **di sini**", category: "KULTUR", source: "© Pemilik karya", summary: "Ringkasan singkat konten.", imageUrl: photos[0], secondaryImageUrl: photos[1], style: { layerDoc: doc } }} />
</ScaledPreview>
