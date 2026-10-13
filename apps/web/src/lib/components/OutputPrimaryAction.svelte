<script lang="ts">
  import Icon from "./Icon.svelte";
  import type { OutputRenderState } from "$lib/workflow";

  type DownloadFile = { href: string; filename: string };

  /** Current render state of the selected output (see getOutputRenderState). */
  export let state: OutputRenderState = "idle";
  /** Label for the render action, e.g. "Render video" or "Render carousel". */
  export let renderLabel = "Render";
  /** Files of the active render, in slide order for carousels. */
  export let files: DownloadFile[] = [];
  /** Cover image of a rendered video (JPEG 1080 × 1920), offered next to the video download. */
  export let coverFile: DownloadFile | null = null;
  /** Easy mode names the cover download ("Cover") and offers it in the phone dock too; empty keeps the icon-only toolbar button. */
  export let coverLabel = "";
  /** Short format hint shown on the download button, e.g. "MP4" or "4 PNG". */
  export let formatLabel = "";
  /** Progress text reported by the renderer while it runs. */
  export let progress = "";
  /** Blocks rendering, e.g. while the source is still being prepared. */
  export let blocked = false;
  export let blockedReason = "";
  export let onRender: () => void | Promise<void> = () => {};
  /** "toolbar" sits in the studio toolbar; "dock" fills the mobile action bar. */
  export let variant: "toolbar" | "dock" = "toolbar";

  $: hasFiles = files.length > 0;
  $: downloadText = formatLabel ? `Download ${formatLabel}` : "Download";

  function downloadAll() {
    // Carousel renders produce one PNG per slide. Trigger them one after
    // another so browsers treat every file as its own download.
    files.forEach((file, index) => {
      window.setTimeout(() => {
        const anchor = document.createElement("a");
        anchor.href = file.href;
        anchor.download = file.filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }, index * 350);
    });
  }
</script>

<div class="primary-action primary-action--{variant}" data-state={state}>
  {#if state === "rendering"}
    <button type="button" class="btn btn-primary" disabled aria-describedby={progress ? "primary-action-progress" : undefined}>
      <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Merender…
    </button>
    {#if progress && variant === "toolbar"}
      <span id="primary-action-progress" class="pa-progress" aria-live="polite">{progress}</span>
    {/if}
  {:else if state === "rendered" && hasFiles}
    {#if files.length === 1}
      <a class="btn btn-success" href={files[0].href} download={files[0].filename}>
        <Icon name="download" size={17} class="me-2" />{downloadText}
      </a>
    {:else}
      <button type="button" class="btn btn-success" on:click={downloadAll}>
        <Icon name="download" size={17} class="me-2" />{downloadText}
      </button>
    {/if}
    {#if coverFile && coverLabel}
      <a class="btn btn-outline-secondary pa-cover pa-secondary" href={coverFile.href} download={coverFile.filename} title="Unduh cover (JPEG 1080 × 1920)">
        <Icon name="image" size={17} class="me-1" />{coverLabel}
      </a>
    {:else if coverFile && variant === "toolbar"}
      <!-- Icon-only so the studio toolbar keeps room for status and menu. -->
      <a class="btn btn-outline-secondary btn-icon pa-cover" href={coverFile.href} download={coverFile.filename} title="Unduh cover (JPEG 1080 × 1920)" aria-label="Unduh cover">
        <Icon name="image" size={17} />
      </a>
    {/if}
    {#if variant === "toolbar"}
      <button type="button" class="btn btn-ghost-secondary" on:click={() => onRender()} disabled={blocked} title="Render ulang dengan desain saat ini">
        <Icon name="refresh" size={15} class="me-2" />Render ulang
      </button>
    {/if}
  {:else if state === "stale"}
    <button type="button" class="btn btn-primary" on:click={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined}>
      <Icon name="refresh" size={16} class="me-2" />Render ulang
    </button>
    {#if hasFiles}
      {#if files.length === 1}
        <a class="btn btn-outline-secondary pa-secondary" href={files[0].href} download={files[0].filename} title="File ini dibuat sebelum desain terakhir diubah">
          <Icon name="download" size={15} class="me-2" />{variant === "dock" ? "Versi lama" : "Unduh versi lama"}
        </a>
      {:else}
        <button type="button" class="btn btn-outline-secondary pa-secondary" on:click={downloadAll} title="File ini dibuat sebelum desain terakhir diubah">
          <Icon name="download" size={15} class="me-2" />{variant === "dock" ? "Versi lama" : "Unduh versi lama"}
        </button>
      {/if}
    {/if}
  {:else}
    <button type="button" class="btn btn-primary" on:click={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined}>
      <Icon name={state === "failed" ? "refresh" : "film"} size={16} class="me-2" />{state === "failed" ? "Coba render lagi" : renderLabel}
    </button>
  {/if}
</div>

<style>
  .primary-action { display: flex; align-items: center; gap: .5rem; min-width: 0; }
  .primary-action :global(.btn) { white-space: nowrap; }
  /* The one terracotta element in the studio: the next production step. */
  .primary-action :global(.btn-primary) { box-shadow: 0 6px 16px color-mix(in srgb, var(--tblr-primary) 26%, transparent); }
  .primary-action--dock { flex: 1; }
  .primary-action--dock :global(.btn) { flex: 1; min-height: 3rem; font-size: .875rem; }
  .primary-action--dock :global(.pa-secondary) { flex: 0 0 auto; }
  .pa-cover { min-width: 2.5rem; }
  .pa-progress { max-width: 16rem; overflow: hidden; color: var(--tblr-secondary-color); font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }
</style>
