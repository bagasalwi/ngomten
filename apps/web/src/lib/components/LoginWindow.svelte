<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";

  /**
   * The server browser's login window (Steel, through /social-view/) shown inside the dialog, so
   * the dialog stays open and keeps the login alive. The same link opens in a tab as a fallback.
   */
  let { url, platform }: { url: string; platform: string } = $props();
</script>

<div class="grid gap-2">
  <div class="bg-muted relative aspect-[16/10] max-h-[60vh] w-full overflow-hidden rounded-lg border">
    <iframe src={url} title={`Jendela login ${platform}`} class="absolute inset-0 size-full" allow="clipboard-read; clipboard-write" referrerpolicy="no-referrer"></iframe>
  </div>
  <p class="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
    <span>Klik di dalam jendela dulu sebelum mengetik. Gambar membeku? Buka di tab baru.</span>
    <a href={url} target="_blank" rel="noopener" class="text-foreground inline-flex items-center gap-1 font-medium underline underline-offset-4"><Icon name="external-link" size={13} />Buka di tab baru</a>
  </p>
</div>
