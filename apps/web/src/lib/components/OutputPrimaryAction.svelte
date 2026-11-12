<script lang="ts">
  import Icon from "./Icon.svelte";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import type { OutputRenderState } from "$lib/workflow";

  type DownloadFile = { href: string; filename: string };

  let {
    // Named renderState in here: a variable called `state` would turn `$state` into a store read.
    state: renderState = "idle",
    renderLabel = "Render",
    files = [],
    downloadHref = "",
    coverFile = null,
    coverLabel = "",
    formatLabel = "",
    progress = "",
    blocked = false,
    blockedReason = "",
    primaryAction = "download",
    onRender = () => {},
    onPublish = undefined,
    onShare = undefined,
    shareFirst = false,
    onDownload = undefined,
    onCancel = undefined,
    onPreview = undefined,
    previewLabel = "Putar hasil",
  }: {
    /** Current render state of the selected output (see getOutputRenderState). */
    state?: OutputRenderState;
    /** Label for the render action, e.g. "Render video" or "Render carousel". */
    renderLabel?: string;
    /** Files of the active render, in slide order for carousels. */
    files?: DownloadFile[];
    /**
     * One link to the active render (/api/outputs/<id>/download: the file, or a ZIP of slides),
     * recorded as a download by the server. A single file uses it as the Download button's href.
     */
    downloadHref?: string;
    /** Cover image of a rendered video (JPEG 1080 × 1920), offered next to the video download. */
    coverFile?: DownloadFile | null;
    /** A named cover download ("Cover"); empty keeps the icon-only button. */
    coverLabel?: string;
    /** Short format hint shown on the download button, e.g. "MP4" or "4 PNG". */
    formatLabel?: string;
    /** Progress text reported by the renderer while it runs. */
    progress?: string;
    /** Blocks rendering, e.g. while the source is still being prepared. */
    blocked?: boolean;
    blockedReason?: string;
    /**
     * The main button once the render is ready (workspace setting primaryActionAfterRender):
     * "download" (default) — Download leads, Publikasikan sits in the menu beside it;
     * "publish" — Publikasikan leads and Download turns outline, as before 7 Nov 2026.
     */
    primaryAction?: "download" | "publish";
    onRender?: () => void | Promise<void>;
    /** Publikasikan (the editor's dialog). */
    onPublish?: () => void;
    /** Simpan / Bagikan (ShareRenderDialog): the phone's share sheet, else the files one by one. */
    onShare?: () => void;
    /** With primaryAction "publish": sharing leads (carousels while Instagram carousels are paused). */
    shareFirst?: boolean;
    /** After a download starts (the editor refreshes "Diunduh" and offers "Tandai sudah diposting"). */
    onDownload?: (via: "link" | "files") => void;
    /** Batalkan (a render that can be stopped: a video on the server). Absent: no button. */
    onCancel?: () => void | Promise<void>;
    /** Opens the finished render in the editor (the video plays, images are shown). */
    onPreview?: () => void;
    /** "Putar hasil" for a video, "Lihat hasil" for images. */
    previewLabel?: string;
  } = $props();
  let cancelling = $state(false);
  async function cancel() {
    if (cancelling) return;
    cancelling = true;
    try { await onCancel?.(); } finally { cancelling = false; }
  }

  const hasFiles = $derived(files.length > 0);
  const shareLeads = $derived(Boolean(onShare && shareFirst && primaryAction === "publish"));
  const downloadText = $derived(formatLabel ? `Download ${formatLabel}` : "Download");
  /** One file: a plain link (agents can read its href). Several: each file on its own. */
  const singleHref = $derived(files.length === 1 ? (downloadHref || files[0].href) : "");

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

{#snippet downloadButton(variant: "default" | "outline", extraClass = "")}
  {#if singleHref}
    <Button {variant} class={extraClass} href={singleHref} download={files[0].filename} data-testid="download-mp4" aria-label={downloadText} onclick={() => onDownload?.("link")}><Icon name="download" size={17} />Download{#if formatLabel}<span class="max-sm:hidden">{formatLabel}</span>{/if}</Button>
  {:else}
    <Button {variant} class={extraClass} data-testid="download-mp4" aria-label={downloadText} onclick={() => { downloadAll(); onDownload?.("files"); }}><Icon name="download" size={17} />Download{#if formatLabel}<span class="max-sm:hidden">{formatLabel}</span>{/if}</Button>
  {/if}
{/snippet}

{#snippet previewButton()}
  {#if onPreview}
    <Button variant="outline" data-testid="render-preview" onclick={() => onPreview?.()} title="{previewLabel} render di sini, tanpa mengunduh"><Icon name={previewLabel.startsWith("Putar") ? "play" : "eye"} size={16} /><span class="max-sm:hidden">{previewLabel}</span></Button>
  {/if}
{/snippet}

{#snippet disabledDownload()}
  <!-- Present (disabled) before the render is ready, so it is clear where the file will be. -->
  <Button variant="outline" disabled aria-disabled="true" data-testid="download-mp4" title="Bisa diunduh setelah render selesai"><Icon name="download" size={15} />Download</Button>
{/snippet}

<div class="flex min-w-0 items-center gap-2 *:whitespace-nowrap" data-state={renderState} data-primary-action={primaryAction}>
  {#if renderState === "rendering"}
    <Button disabled aria-describedby={progress ? "primary-action-progress" : undefined}>
      <Icon name="loader" class="animate-spin" />Merender…
    </Button>
    {#if progress}
      <span id="primary-action-progress" class="text-muted-foreground max-w-64 truncate text-xs" aria-live="polite">{progress}</span>
    {/if}
    {#if onCancel}
      <Button variant="outline" data-testid="render-cancel" disabled={cancelling} onclick={cancel} title="Hentikan render ini. Desain tidak berubah."><Icon name="close" size={15} />{cancelling ? "Membatalkan…" : "Batalkan"}</Button>
    {:else}
      {@render disabledDownload()}
    {/if}
  {:else if renderState === "rendered" && hasFiles && primaryAction === "download"}
    <!-- Download leads; Publikasikan, Simpan / Bagikan and the cover are in the menu beside it (also on phones). -->
    <div class="flex min-w-0 items-center" role="group" aria-label="Unduh hasil render">
      {@render downloadButton("default", onPublish || onShare || coverFile ? "rounded-r-none" : "")}
      {#if onPublish || onShare || coverFile}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger data-testid="download-more" data-size="icon" class={buttonVariants({ variant: "default", size: "icon", class: "rounded-l-none border-l border-l-primary-foreground/20" })} aria-label="Opsi lain: Publikasikan, Simpan / Bagikan" title="Publikasikan, Simpan / Bagikan">
            <Icon name="chevron-down" size={16} />
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end" class="min-w-56">
            {#if onPublish}
              <DropdownMenu.Item data-testid="publish" onSelect={() => onPublish?.()}><Icon name="send" />Publikasikan</DropdownMenu.Item>
            {/if}
            {#if onShare}
              <DropdownMenu.Item data-testid="share" onSelect={() => onShare?.()}><Icon name="share" />Simpan / Bagikan</DropdownMenu.Item>
            {/if}
            {#if onPreview}
              <DropdownMenu.Item data-testid="render-preview-item" onSelect={() => onPreview?.()}><Icon name={previewLabel.startsWith("Putar") ? "play" : "eye"} />{previewLabel} render</DropdownMenu.Item>
            {/if}
            {#if coverFile}
              <DropdownMenu.Item data-testid="download-cover">
                {#snippet child({ props })}<a {...props} href={coverFile.href} download={coverFile.filename} onclick={() => onDownload?.("link")}><Icon name="image" />Unduh cover<span class="text-muted-foreground ms-auto text-xs">JPEG</span></a>{/snippet}
              </DropdownMenu.Item>
            {/if}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      {/if}
    </div>
    {@render previewButton()}
    {#if coverFile && coverLabel}
      <Button variant="outline" href={coverFile.href} download={coverFile.filename} title="Unduh cover (JPEG 1080 × 1920)" onclick={() => onDownload?.("link")}><Icon name="image" size={17} />{coverLabel}</Button>
    {/if}
    <Button variant="ghost" onclick={() => onRender()} disabled={blocked} title="Render ulang dengan desain saat ini"><Icon name="refresh" size={15} />Render ulang</Button>
  {:else if renderState === "rendered" && hasFiles}
    <!-- primaryAction "publish": Publikasikan leads (phones show only the first button here: sharing when it leads). -->
    {#if shareLeads}
      <Button onclick={() => onShare?.()} title="Simpan ke galeri, atau bagikan ke Instagram, WhatsApp, dan aplikasi lain"><Icon name="share" size={17} /><span class="max-sm:hidden">Simpan /</span> Bagikan</Button>
    {/if}
    {#if onPublish}
      <Button variant={shareLeads ? "outline" : "default"} data-testid="publish" onclick={() => onPublish?.()}><Icon name="send" size={17} />Publikasikan</Button>
    {/if}
    {@render downloadButton(onPublish || shareLeads ? "outline" : "default")}
    {@render previewButton()}
    {#if onShare && !shareLeads}
      <Button variant="outline" size="icon" onclick={() => onShare?.()} title="Simpan / Bagikan: simpan ke galeri, atau bagikan ke Instagram, WhatsApp, dan aplikasi lain" aria-label="Simpan / Bagikan"><Icon name="share" size={17} /></Button>
    {/if}
    {#if coverFile && coverLabel}
      <Button variant="outline" href={coverFile.href} download={coverFile.filename} title="Unduh cover (JPEG 1080 × 1920)" onclick={() => onDownload?.("link")}><Icon name="image" size={17} />{coverLabel}</Button>
    {:else if coverFile}
      <!-- Icon-only so the studio toolbar keeps room for status and menu. -->
      <Button variant="outline" size="icon" href={coverFile.href} download={coverFile.filename} title="Unduh cover (JPEG 1080 × 1920)" aria-label="Unduh cover" onclick={() => onDownload?.("link")}><Icon name="image" size={17} /></Button>
    {/if}
    <Button variant="ghost" onclick={() => onRender()} disabled={blocked} title="Render ulang dengan desain saat ini"><Icon name="refresh" size={15} />Render ulang</Button>
  {:else if renderState === "stale"}
    <Button onclick={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined}><Icon name="refresh" />Render ulang</Button>
    {#if hasFiles}
      {#if singleHref}
        <Button variant="outline" href={singleHref} download={files[0].filename} title="File ini dibuat sebelum desain terakhir diubah" onclick={() => onDownload?.("link")}>
          <Icon name="download" size={15} />Unduh versi lama
        </Button>
      {:else}
        <Button variant="outline" onclick={() => { downloadAll(); onDownload?.("files"); }} title="File ini dibuat sebelum desain terakhir diubah">
          <Icon name="download" size={15} />Unduh versi lama
        </Button>
      {/if}
    {/if}
  {:else}
    <Button onclick={() => onRender()} disabled={blocked} title={blocked ? blockedReason : undefined}>
      <Icon name={renderState === "failed" ? "refresh" : "film"} />{renderState === "failed" ? "Coba render lagi" : renderLabel}
    </Button>
    {@render disabledDownload()}
  {/if}
</div>
