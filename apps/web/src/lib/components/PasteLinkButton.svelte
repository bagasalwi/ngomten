<script lang="ts">
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import { Button, type ButtonProps } from "$lib/components/ui/button/index.js";
  import { firstLink } from "$lib/share-link";

  /**
   * "Tempel link": reads the clipboard (the browser asks or shows its Paste bubble) and hands over
   * the first link in it. The way in on iPhone, where web apps get no share target. Hidden where
   * the browser cannot read the clipboard.
   */
  let { onlink, label = "Tempel", variant = "outline", size = "default", class: className = "" }: {
    onlink: (link: string) => void; label?: string; variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; class?: string;
  } = $props();

  let supported = $state(false);
  onMount(() => { supported = typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function"; });

  async function paste() {
    try {
      const link = firstLink(await navigator.clipboard.readText());
      if (link) onlink(link);
      else toast.error("Tidak ada link di clipboard. Salin link post atau artikel dulu.");
    } catch {
      toast.error("Clipboard tidak bisa dibaca. Tempel link-nya dengan tahan lalu Tempel.");
    }
  }
</script>

{#if supported}
  <Button type="button" {variant} {size} class={className} onclick={paste}><Icon name="clipboard-paste" />{label}</Button>
{/if}
