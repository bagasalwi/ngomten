<script lang="ts">
  import { onMount } from "svelte";
  import type { FoundImage } from "@mokusocial/shared";
  // By path: the shared index also holds server-only modules.
  import { isHdImage, worthOffering } from "@mokusocial/shared/src/image-size";
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { cn } from "$lib/utils.js";
  import type { ImagePickerSearch } from "./ImagePicker.svelte";

  /**
   * "Cari gambar dengan AI" inside the image picker: the AI writes the search words from the page
   * being edited (they can be changed and searched again), the results show each picture's real
   * size (HD from 1080 px wide) and the site it comes from, and a click takes one into the
   * content. Thumbnails, banners and pictures that do not load are not offered. A site that refuses the download is said so, with the picture's page to open and
   * paste from. Lives only while the search is open, so every opening starts from the page.
   */
  let { search, onBack, onTaken }: { search: ImagePickerSearch; onBack: () => void; onTaken: () => void } = $props();

  let query = $state("");
  let byAI = $state(false);
  let results = $state<FoundImage[]>([]);
  let busy = $state(false);
  let note = $state("");
  let error = $state("");
  /** The picture that could not be taken (its page opens from the error, to copy and paste it). */
  let refused = $state<FoundImage | null>(null);
  let takingId = $state("");
  /** Each picture's real size, known once the browser loaded it. */
  let sizes = $state<Record<string, { width: number; height: number }>>({});
  /** Pictures the browser could not load: not offered. */
  let broken = $state<string[]>([]);
  let alive = true;
  let run = 0;

  // A picture is offered until it turns out broken, or too small or banner-shaped once loaded.
  const shown = $derived(results.filter((image) => !broken.includes(image.id) && (!sizes[image.id] || worthOffering(sizes[image.id]))));
  const status = $derived(
    busy ? (query.trim() ? "Mencari gambar…" : "AI menyusun kata kunci dari halaman ini, lalu mencari gambar…")
      : shown.length ? `${shown.length} gambar${byAI ? " · kata kunci disusun AI, boleh diubah" : ""}. Klik gambar untuk memakainya; sumbernya ikut ditulis di caption.`
        : results.length ? "Gambar yang ditemukan terlalu kecil atau tidak bisa dimuat. Coba kata kunci lain."
          : note,
  );

  /** A guessed original that does not load is shown as the copy the search engine gave. */
  function failed(image: FoundImage) {
    if (image.fallbackUrl && image.fallbackUrl !== image.url) {
      results = results.map((item) => (item.id === image.id ? { ...item, url: image.fallbackUrl!, fallbackUrl: undefined } : item));
    } else if (!broken.includes(image.id)) {
      broken = [...broken, image.id];
    }
  }

  async function find(words: string | null) {
    if (busy) return;
    const current = ++run;
    busy = true;
    error = "";
    note = "";
    refused = null;
    try {
      const answer = await search.find(words?.trim() || null);
      if (!alive || current !== run) return;
      query = answer.query;
      byAI = answer.byAI && !words?.trim();
      results = answer.images;
      sizes = {};
      broken = [];
      note = answer.message || (answer.images.length ? "" : "Tidak ada gambar untuk kata kunci ini. Coba kata lain.");
    } catch (cause) {
      if (!alive || current !== run) return;
      error = cause instanceof Error && cause.message ? cause.message : "Pencarian gambar gagal. Coba lagi.";
    } finally {
      if (current === run) busy = false;
    }
  }

  async function take(image: FoundImage) {
    if (takingId) return;
    takingId = image.id;
    error = "";
    refused = null;
    try {
      await search.use(image);
      if (alive) onTaken();
    } catch (cause) {
      error = cause instanceof Error && cause.message ? cause.message : "Gambar ini tidak bisa diambil. Coba gambar lain.";
      refused = image;
    } finally {
      takingId = "";
    }
  }

  // The first search needs no typing: the AI reads the page.
  onMount(() => {
    void find(null);
    return () => { alive = false; };
  });
</script>

<section class="grid gap-3" aria-label="Cari gambar di web" data-testid="image-search">
  <div class="flex items-center gap-2">
    <Button variant="ghost" size="sm" class="max-sm:h-11" onclick={onBack}><Icon name="arrow-left" />Kembali</Button>
    <h3 class="flex-1 text-sm font-medium">Cari gambar di web</h3>
  </div>
  <form class="flex gap-2" onsubmit={(event) => { event.preventDefault(); void find(query); }}>
    <Input bind:value={query} type="text" class="h-10 min-w-0 flex-1 max-sm:h-11" placeholder="Mis. Batman #134 comic panel" aria-label="Kata kunci gambar" maxlength={200} disabled={busy} data-testid="image-search-query" />
    <Button type="submit" class="h-10 shrink-0 max-sm:h-11" disabled={busy || !query.trim()}>
      {#if busy}<Icon name="loader" class="is-spinning" />Mencari…{:else}<Icon name="search" />Cari{/if}
    </Button>
  </form>
  <p class="text-muted-foreground text-xs empty:hidden" role="status" aria-live="polite" data-testid="image-search-status">{status}</p>
  {#if error}
    <p class="text-destructive text-sm" role="alert" data-testid="image-search-error">
      {error}
      {#if refused}<a class="underline underline-offset-2" href={refused.pageUrl || refused.url} target="_blank" rel="noopener noreferrer">Buka gambar</a>{/if}
    </p>
  {/if}
  {#if shown.length}
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="image-search-results">
      {#each shown as image (image.id)}
        {@const size = sizes[image.id]}
        <button
          type="button"
          class="group bg-muted relative aspect-[4/5] overflow-hidden rounded-lg ring-offset-2 ring-offset-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-progress"
          disabled={!!takingId}
          title={image.description || image.pageTitle || image.site}
          aria-label={`Pakai gambar dari ${image.site}${image.description ? `: ${image.description}` : ""}`}
          onclick={() => take(image)}
        >
          <img
            src={image.url} alt="" loading="lazy" referrerpolicy="no-referrer"
            class={cn("size-full object-cover transition-opacity", takingId && takingId !== image.id && "opacity-50")}
            onload={(event) => { const element = event.currentTarget as HTMLImageElement; sizes[image.id] = { width: element.naturalWidth, height: element.naturalHeight }; }}
            onerror={() => failed(image)}
          />
          {#if size}
            <span class="absolute top-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums" data-testid="image-search-size">{size.width} × {size.height}{isHdImage(size) ? " · HD" : ""}</span>
          {/if}
          <span class="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 to-transparent px-1.5 pt-5 pb-1 text-left text-[11px] font-medium text-white">{image.site}</span>
          {#if takingId === image.id}<span class="absolute inset-0 grid place-items-center bg-black/55 text-white"><Icon name="loader" class="is-spinning" /></span>{/if}
        </button>
      {/each}
    </div>
  {/if}
</section>
