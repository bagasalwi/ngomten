<script lang="ts">
  import Icon from "./Icon.svelte";
  import { cn } from "$lib/utils.js";

  /** Small 4:5 thumbnail for content lists; an icon for the source type until media exists. */
  let { assetId = null, sourceType = "", size = "md" }: { assetId?: string | null; sourceType?: string; size?: "sm" | "md" } = $props();

  let failedFor = $state<string | null>(null);
  const icon = $derived(/upload|image|carousel/.test(sourceType) ? "image" : /text|manual/.test(sourceType) ? "edit" : "video");
</script>

<span class={cn("bg-muted text-muted-foreground inline-grid shrink-0 place-items-center overflow-hidden border", size === "sm" ? "h-11 w-9 rounded-md" : "h-15 w-12 rounded-lg")} aria-hidden="true">
  {#if assetId && failedFor !== assetId}
    <img class="size-full object-cover" src="/api/assets/{assetId}/thumbnail" alt="" loading="lazy" decoding="async" onerror={() => (failedFor = assetId)} />
  {:else}
    <Icon name={icon} size={size === "sm" ? 16 : 18} />
  {/if}
</span>
