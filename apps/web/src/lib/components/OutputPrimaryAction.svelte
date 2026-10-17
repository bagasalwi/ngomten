<script lang="ts">
  import Icon from "./Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { cn } from "$lib/utils.js";
  import type { OutputRenderState } from "$lib/workflow";

  type DownloadFile = { href: string; filename: string };

  let {
    state = "idle",
    renderLabel = "Render",
    files = [],
    coverFile = null,
    coverLabel = "",
    formatLabel = "",
    progress = "",
    blocked = false,
    blockedReason = "",
    onRender = () => {},
    variant = "toolbar",
  }: {
    /** Current render state of the selected output (see getOutputRenderState). */
    state?: OutputRenderState;
    /** Label for the render action, e.g. "Render video" or "Render carousel". */
    renderLabel?: string;
    /** Files of the active render, in slide order for carousels. */
    files?: DownloadFile[];
    /** Cover image of a rendered video (JPEG 1080 × 1920), offered next to the video download. */
    coverFile?: DownloadFile | null;
    /** Easy mode names the cover download ("Cover") and offers it in the phone dock too; empty keeps the icon-only toolbar button. */
    coverLabel?: string;
    /** Short format hint shown on the download button, e.g. "MP4" or "4 PNG". */
    formatLabel?: string;
    /** Progress text reported by the renderer while it runs. */
    progress?: string;
    /** Blocks rendering, e.g. while the source is still being prepared. */
    blocked?: boolean;
    blockedReason?: string;
    onRender?: () => void | Promise<void>;
    /** "toolbar" sits in the studio toolbar; "dock" fills the mobile action bar. */
    variant?: "toolbar" | "dock";
  } = $props();

  const hasFiles = $derived(files.length > 0);
  const downloadText = $derived(formatLabel ? `Download ${formatLabel}` : "Download");
  // The dock fills the phone action bar: the main button takes the width, secondary ones their content.
  const main = $derived(variant === "dock" ? "h-12 flex-1 text-sm" : "");
  const secondary = $derived(variant === "dock" ? "h-12 flex-none" : "");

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

<div class={cn("flex min-w-0 items-center gap-2 *:whitespace-nowrap", variant === "dock" && "flex-1")} data-state={state}>
  {#if state === "rendering"}
    <Button class={main} disabled aria-describedby={progress ? "primary-action-progress" : undefined}>
      <Icon name="loader" class="animate-spin" />Merender…
    </Button>
    {#if progress && variant === "toolbar"}
      <span id="primary-action-progress" class="text-muted-foreground max-w-64 truncate text-xs" aria-live="polite">{progress}</span>
    {/if}
  {:else if state === "rendered" && hasFiles}
    {#if files.length === 1}
      <Button class={main} href={files[0].href} download={files[0].filename}><Icon name="download" size={17} />{downloadText}</Button>
    {:else}
      <Button class={main} onclick={downloadAll}><Icon name="download" size={17} />{downloadText}</Button>
    {/if}
    {#if coverFile && coverLabel}
      <Button variant="outline" class={secondary} href={coverFile.href} download={coverFile.filename} title="Unduh cover (JPEG 1080 × 1920)"><Icon name="image" size={17} />{coverLabel}</Button>
    {:else if coverFile && variant === "toolbar"}
      <!-- Icon-only so the studio toolbar keeps room for status and menu. -->
      <Button variant="outline" size="icon" href={coverFile.href} download={coverFile.filename} title="Unduh cover (JPEG 1080 × 1920)" aria-label="Unduh cover"><Icon name="image" size={17} /></Button>
    {/if}
    {#if variant === "toolbar"}
      <Button variant="ghost" onclick={() => onRender()} disabled={blocked} title="Render ulang dengan desain saat ini"><Icon name="refresh" size={15} />Render ulang</Button>
    {/if}
  {:else if state === "stale"}
    <Button class={main} onclick={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined}><Icon name="refresh" />Render ulang</Button>
    {#if hasFiles}
      {#if files.length === 1}
        <Button variant="outline" class={secondary} href={files[0].href} download={files[0].filename} title="File ini dibuat sebelum desain terakhir diubah">
          <Icon name="download" size={15} />{variant === "dock" ? "Versi lama" : "Unduh versi lama"}
        </Button>
      {:else}
        <Button variant="outline" class={secondary} onclick={downloadAll} title="File ini dibuat sebelum desain terakhir diubah">
          <Icon name="download" size={15} />{variant === "dock" ? "Versi lama" : "Unduh versi lama"}
        </Button>
      {/if}
    {/if}
  {:else}
    <Button class={main} onclick={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined}>
      <Icon name={state === "failed" ? "refresh" : "film"} />{state === "failed" ? "Coba render lagi" : renderLabel}
    </Button>
  {/if}
</div>
