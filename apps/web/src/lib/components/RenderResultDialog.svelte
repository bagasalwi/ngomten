<script lang="ts">
  import * as Dialog from "$lib/components/ui/dialog/index.js";

  /**
   * Hasil render: the finished file, opened in the editor. A video plays (with sound and its own
   * controls), images are shown in page order. It is the stored file itself, so what is seen here
   * is what Download gives.
   */
  let { open = $bindable(false), kind, files = [], outdated = false }: {
    open?: boolean;
    kind: "video" | "images";
    /** The render's files, in page order: `src` to show, `name` as the file is called. */
    files?: Array<{ src: string; name: string }>;
    /** The design changed after this render. */
    outdated?: boolean;
  } = $props();
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[92dvh] gap-3 overflow-y-auto sm:max-w-xl" data-testid="render-result">
    <Dialog.Header>
      <Dialog.Title>Hasil render</Dialog.Title>
      <Dialog.Description>
        {#if outdated}Ini file dari sebelum desain terakhir diubah. Render ulang untuk melihat versi terbaru.
        {:else if kind === "video"}Video yang akan di-download atau dipublikasikan.
        {:else}{files.length > 1 ? `${files.length} gambar yang akan di-download atau dipublikasikan, sesuai urutan halaman.` : "Gambar yang akan di-download atau dipublikasikan."}{/if}
      </Dialog.Description>
    </Dialog.Header>
    {#if open}
      {#if kind === "video" && files[0]}
        <!-- svelte-ignore a11y_media_has_caption -->
        <video class="result-video" src={files[0].src} controls autoplay playsinline data-testid="render-result-video"></video>
      {:else}
        <div class="result-pages">
          {#each files as file, index (file.src)}
            <figure>
              <img src={file.src} alt={files.length > 1 ? `Halaman ${index + 1}` : "Hasil render"} loading={index > 1 ? "lazy" : "eager"} />
              {#if files.length > 1}<figcaption class="text-muted-foreground text-xs tabular-nums">Halaman {index + 1} dari {files.length}</figcaption>{/if}
            </figure>
          {/each}
        </div>
      {/if}
    {/if}
  </Dialog.Content>
</Dialog.Root>

<style>
  .result-video { display: block; width: auto; max-width: 100%; max-height: 70dvh; margin-inline: auto; border-radius: var(--radius-md, 8px); background: #000; }
  .result-pages { display: grid; gap: 12px; }
  .result-pages figure { margin: 0; display: grid; gap: 4px; justify-items: center; }
  .result-pages img { display: block; max-width: 100%; max-height: 70dvh; border-radius: var(--radius-md, 8px); border: 1px solid var(--border); }
</style>
