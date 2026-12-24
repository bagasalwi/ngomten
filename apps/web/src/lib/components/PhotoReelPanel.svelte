<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button";
  import Icon from "./Icon.svelte";

  /**
   * A photo design as a Reel (photo-reels.ts): where its page comes from, and the way to take the
   * photo design's texts and style again after they changed there.
   */
  let { config, busy = false, onopen, onrefresh }: {
    config: Record<string, any>;
    busy?: boolean;
    /** Opens the photo design this reel was made from (in the same content). */
    onopen?: (outputId: string) => void;
    onrefresh: () => void;
  } = $props();

  const name = $derived(String(config.photoTemplateName || "Desain foto"));
  const title = $derived(String(config.photoContent?.title || config.photoContent?.headline || "").replace(/\*\*/g, "").trim());
  const sourceId = $derived(typeof config.photoOutputId === "string" ? config.photoOutputId : "");
</script>

<section class="ins-section" data-task="judul" data-testid="photo-reel-panel">
  <div class="ins-heading"><h3>Desain foto</h3></div>
  <p class="text-muted-foreground text-xs">Video ini memakai halaman pertama “{name}”, dengan video di tempat fotonya. Ukurannya ikut template foto: {config.width || 1080} × {config.height || 1350}.</p>
  {#if title}
    <p class="mb-0 text-sm"><span class="text-muted-foreground">Judul:</span> {title}</p>
  {/if}
  <p class="text-muted-foreground text-xs">Judul, teks, dan gaya diubah di desain fotonya, lalu diambil ulang di sini.</p>
  <div class="flex flex-wrap gap-2">
    {#if sourceId && onopen}
      <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="photo-reel-open" onclick={() => onopen?.(sourceId)}><Icon name="image" size={14} />Buka desain foto</button>
    {/if}
    <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="photo-reel-refresh" disabled={busy || !sourceId} onclick={onrefresh}>
      <Icon name={busy ? "loader" : "refresh"} size={14} class={busy ? "is-spinning" : ""} />Ambil ulang dari desain foto
    </button>
  </div>
</section>
