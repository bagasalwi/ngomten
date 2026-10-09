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
    <button type="button" class="pa-button pa-button--accent" disabled aria-describedby={progress ? "primary-action-progress" : undefined}>
      <span class="pa-spinner" aria-hidden="true"></span>
      <span>Merender…</span>
    </button>
    {#if progress && variant === "toolbar"}
      <span id="primary-action-progress" class="pa-progress" aria-live="polite">{progress}</span>
    {/if}
  {:else if state === "rendered" && hasFiles}
    {#if files.length === 1}
      <a class="pa-button pa-button--success" href={files[0].href} download={files[0].filename}>
        <Icon name="download" size={17} /><span>{downloadText}</span>
      </a>
    {:else}
      <button type="button" class="pa-button pa-button--success" on:click={downloadAll}>
        <Icon name="download" size={17} /><span>{downloadText}</span>
      </button>
    {/if}
    {#if variant === "toolbar"}
      <button type="button" class="pa-button pa-button--quiet" on:click={() => onRender()} disabled={blocked} title="Render ulang dengan desain saat ini">
        <Icon name="refresh" size={15} /><span>Render ulang</span>
      </button>
    {/if}
  {:else if state === "stale"}
    <button type="button" class="pa-button pa-button--accent" on:click={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined}>
      <Icon name="refresh" size={16} /><span>Render ulang</span>
    </button>
    {#if hasFiles}
      {#if files.length === 1}
        <a class="pa-button pa-button--outline" href={files[0].href} download={files[0].filename} title="File ini dibuat sebelum desain terakhir diubah">
          <Icon name="download" size={15} /><span>{variant === "dock" ? "Versi lama" : "Unduh versi lama"}</span>
        </a>
      {:else}
        <button type="button" class="pa-button pa-button--outline" on:click={downloadAll} title="File ini dibuat sebelum desain terakhir diubah">
          <Icon name="download" size={15} /><span>{variant === "dock" ? "Versi lama" : "Unduh versi lama"}</span>
        </button>
      {/if}
    {/if}
  {:else}
    <button type="button" class="pa-button pa-button--accent" on:click={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined}>
      <Icon name={state === "failed" ? "refresh" : "film"} size={16} /><span>{state === "failed" ? "Coba render lagi" : renderLabel}</span>
    </button>
  {/if}
</div>

<style>
  .primary-action { display: flex; align-items: center; gap: .5rem; min-width: 0; }
  .primary-action--dock { flex: 1; }
  .primary-action--dock .pa-button { flex: 1; min-height: 3rem; font-size: .875rem; }
  .primary-action--dock .pa-button--outline { flex: 0 0 auto; }

  .pa-button {
    display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
    min-height: 2.75rem; padding: .55rem 1rem; border: 1px solid transparent; border-radius: .75rem;
    font-size: .8125rem; font-weight: 750; line-height: 1.1; white-space: nowrap; text-decoration: none;
    transition: background-color 160ms var(--ease-out, ease), border-color 160ms var(--ease-out, ease), transform 160ms var(--ease-out, ease);
  }
  .pa-button:active:not(:disabled) { transform: translateY(1px); }
  .pa-button:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 2px; }
  .pa-button:disabled { cursor: not-allowed; opacity: .6; }

  /* The one terracotta element in the studio: the next production step. */
  .pa-button--accent { background: var(--dashboard-accent); color: var(--dashboard-accent-ink); box-shadow: 0 6px 16px color-mix(in srgb, var(--dashboard-accent) 26%, transparent); }
  .pa-button--accent:hover:not(:disabled) { background: var(--dashboard-focus); }
  .pa-button--success { background: var(--dashboard-status-rendered); color: #fff; box-shadow: 0 6px 16px color-mix(in srgb, var(--dashboard-status-rendered) 28%, transparent); }
  :global(.dark) .pa-button--success { color: #0d1f18; }
  .pa-button--success:hover { filter: brightness(1.06); }
  .pa-button--outline { border-color: var(--dashboard-line-strong); background: var(--dashboard-surface); color: var(--dashboard-ink); }
  .pa-button--outline:hover { background: var(--dashboard-surface-alt); }
  .pa-button--quiet { padding-inline: .7rem; background: transparent; color: var(--dashboard-ink-soft); }
  .pa-button--quiet:hover:not(:disabled) { background: var(--dashboard-surface-alt); color: var(--dashboard-ink); }

  .pa-spinner { width: .95rem; height: .95rem; border: 2px solid currentColor; border-right-color: transparent; border-radius: 999px; animation: pa-spin .8s linear infinite; }
  .pa-progress { max-width: 16rem; overflow: hidden; color: var(--dashboard-muted); font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }
  @keyframes pa-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .pa-spinner { animation-duration: 2s; } .pa-button { transition: none; } }
</style>
