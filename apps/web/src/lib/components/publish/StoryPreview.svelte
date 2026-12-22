<script lang="ts">
  import { untrack } from "svelte";
  import { renderShareStoryHtml, resolveStoryLook, shareStoryHint } from "@ngomten/template-engine";
  import type { StorySettings } from "@ngomten/shared/src/story-settings";
  import Icon from "$lib/components/Icon.svelte";
  import { liveDocument, withLiveBody } from "$lib/live-document";
  import { postPictureDataUrl } from "$lib/story-frame";
  import { useWorkspaceBrand } from "$lib/workspace-brand";

  /**
   * The Story after the post, drawn with the same template the worker renders
   * (renderShareStoryHtml + resolveStoryLook), in a sandboxed frame. The post's picture is read
   * here and passed in as a data URL (the frame sends no session cookie); a video shows its frame
   * at one second, like the worker's card.
   */
  let { settings, file, thumbUrl = null, username, page = null, aspect = 0.8 }: {
    settings: StorySettings;
    file: { storageKey: string; mimeType: string } | null;
    thumbUrl?: string | null;
    username: string | null;
    /** The Facebook Page's name when this is its Story (the automatic line names the Page). */
    page?: string | null;
    /** width / height of the post. */
    aspect?: number;
  } = $props();

  const brand = useWorkspaceBrand();
  let picture = $state<string | null>(null);
  let loading = $state(true);
  let loadedKey = "";
  $effect(() => {
    const key = file?.storageKey || thumbUrl || "";
    if (key === loadedKey) return;
    loadedKey = key;
    loading = true;
    void postPictureDataUrl(untrack(() => file), untrack(() => thumbUrl)).then((url) => {
      if (loadedKey !== key) return;
      picture = url; loading = false;
    });
  });

  const look = $derived(resolveStoryLook(settings.background, { ink: $brand.ink, accent: $brand.accent, highlight: $brand.highlight, hasDarkLogo: Boolean($brand.primaryLogoDarkUrl) }));
  const logoUrl = $derived(settings.showLogo ? (look.logo === "dark" ? $brand.primaryLogoDarkUrl : $brand.primaryLogoUrl) || undefined : undefined);
  const hint = $derived(settings.hint ?? shareStoryHint({ tappable: settings.content === "sticker", username, page }));
  const html = $derived(picture ? withLiveBody(renderShareStoryHtml({
    imageUrl: picture, aspect, logoUrl, label: settings.label, hint,
    accent: look.labelColor, accentText: look.labelTextColor, backgroundColor: look.backgroundColor, textColor: look.textColor,
    fontOrigin: typeof location === "undefined" ? "" : location.origin,
  })) : "");
  // The attribute keeps the first document; liveDocument brings later ones into the frame.
  let first = $state("");
  // The frame is laid out at the worker's 1080 × 1920 and scaled to the column: text shaped at
  // ~10 px (the column's own size) spreads its letters and loses its spaces in some browsers.
  let boxWidth = $state(300);
  $effect(() => { if (html && !first) first = html; });
</script>

<figure class="grid w-full max-w-[300px] gap-2 justify-self-center" data-testid="story-preview">
  <div class="bg-muted relative aspect-[9/16] w-full overflow-hidden rounded-xl border shadow-sm" bind:clientWidth={boxWidth}>
    {#if settings.content === "video" && picture}
      <img src={picture} alt="" class="absolute inset-0 h-full w-full object-contain bg-black" />
    {:else if first}
      <iframe title="Contoh Story" class="absolute start-0 top-0 h-[1920px] w-[1080px] origin-top-left border-0" style:transform={`scale(${boxWidth / 1080})`} sandbox="allow-scripts" srcdoc={first} use:liveDocument={{ html, delay: 120 }} tabindex="-1"></iframe>
    {:else}
      <span class="text-muted-foreground absolute inset-0 grid place-items-center text-xs">
        {#if loading}<Icon name="loader" size={16} class="animate-spin" />{:else}Gambar post belum bisa dibuka.{/if}
      </span>
    {/if}
  </div>
  <figcaption class="text-muted-foreground text-center text-xs">
    {settings.content === "video" ? "Video ini tayang di Story apa adanya." : "Contoh Story, digambar seperti hasil akhirnya."}
  </figcaption>
</figure>
